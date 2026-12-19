import { ApplicationError } from "@/server/http/application-error.ts";
import { getRuntimeConfig } from "@/server/config/index.ts";
import { getRequestContext } from "@/server/http/request-context.ts";
import type { RequestContext } from "@/server/http/request-context.ts";
import { errorResponse, noContentResponse } from "@/server/http/responses.ts";
import { assertRequestSecurity } from "@/server/http/request-security.ts";
import { logEvent } from "@/server/logging/logger.ts";
import { deleteSecurityCookie, readSecurityCookie, securityCookieName } from "@/server/security/index.ts";
import { logout } from "@/server/modules/identity/identity.service.ts";
import { SessionInfrastructureError } from "@/server/modules/identity/session.service.ts";

export const runtime = "nodejs";

function sessionInfrastructureUnavailable(): ApplicationError {
  return new ApplicationError({
    status: 503,
    code: "SERVICE_UNAVAILABLE",
    publicDetail: "Session security infrastructure is unavailable.",
  });
}

function receivedCookieNames(request: Request, config: ReturnType<typeof getRuntimeConfig>["general"]): ReadonlySet<string> {
  const names = new Set<string>([securityCookieName(config, "session")]);
  const header = request.headers.get("Cookie");
  if (header === null) return names;

  const fixedNames = new Set([
    securityCookieName(config, "guest"),
    securityCookieName(config, "cart"),
    securityCookieName(config, "merge"),
  ]);
  const orderPrefix = securityCookieName(config, "order", "a").slice(0, -1);
  for (const part of header.split(";")) {
    const separator = part.indexOf("=");
    const name = (separator < 0 ? part : part.slice(0, separator)).trim();
    if (fixedNames.has(name)) {
      names.add(name);
      continue;
    }
    if (!name.startsWith(orderPrefix)) continue;
    const orderId = name.slice(orderPrefix.length);
    if (/^[A-Za-z0-9_-]{1,128}$/.test(orderId) && securityCookieName(config, "order", orderId) === name) {
      names.add(name);
    }
  }
  return names;
}

function deletionHeaders(
  request: Request,
  config: ReturnType<typeof getRuntimeConfig>["general"],
): Headers {
  const headers = new Headers();
  for (const name of receivedCookieNames(request, config)) {
    if (name === securityCookieName(config, "session")) {
      headers.append("Set-Cookie", deleteSecurityCookie(config, "session"));
    } else if (name === securityCookieName(config, "guest")) {
      headers.append("Set-Cookie", deleteSecurityCookie(config, "guest"));
    } else if (name === securityCookieName(config, "cart")) {
      headers.append("Set-Cookie", deleteSecurityCookie(config, "cart"));
    } else if (name === securityCookieName(config, "merge")) {
      headers.append("Set-Cookie", deleteSecurityCookie(config, "merge"));
    } else {
      const orderPrefix = securityCookieName(config, "order", "a").slice(0, -1);
      const orderId = name.slice(orderPrefix.length);
      headers.append("Set-Cookie", deleteSecurityCookie(config, "order", orderId));
    }
  }
  return headers;
}

function failure(context: RequestContext, error: unknown, operationId: string): Response {
  logEvent({ level: error instanceof ApplicationError ? "warn" : "error", event: "identity.requestFailed", requestId: context.requestId, operationId, code: error instanceof ApplicationError ? error.options.code : "INTERNAL_ERROR" });
  return errorResponse(context, error);
}

export async function POST(request: Request): Promise<Response> {
  const context = getRequestContext(request);
  try {
    await assertRequestSecurity(request, { body: "forbidden" });
    const runtimeConfig = getRuntimeConfig();
    const sessionCookie = readSecurityCookie(request, runtimeConfig.general, "session");
    if (sessionCookie.status === "present") {
      await logout(sessionCookie.value);
    }
    return noContentResponse(context, deletionHeaders(request, runtimeConfig.general));
  } catch (error) {
    if (error instanceof SessionInfrastructureError) {
      return failure(context, sessionInfrastructureUnavailable(), "logout");
    }
    return failure(context, error, "logout");
  }
}

function methodNotAllowed(request: Request): Response {
  const context = getRequestContext(request);
  return failure(context, new ApplicationError({ status: 405, code: "METHOD_NOT_ALLOWED", publicDetail: "Method not allowed.", allow: "POST" }), "logoutMethodNotAllowed");
}

export { methodNotAllowed as GET, methodNotAllowed as PUT, methodNotAllowed as PATCH, methodNotAllowed as DELETE, methodNotAllowed as HEAD, methodNotAllowed as OPTIONS };
