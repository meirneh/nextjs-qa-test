import { ApplicationError } from "@/server/http/application-error.ts";
import { getRuntimeConfig } from "@/server/config/index.ts";
import { getDatabase } from "@/server/database/index.ts";
import { createRepositoryReadContext } from "@/server/database/repository-context.ts";
import { getRequestContext } from "@/server/http/request-context.ts";
import type { RequestContext } from "@/server/http/request-context.ts";
import { errorResponse, jsonResponse } from "@/server/http/responses.ts";
import { assertRequestSecurity } from "@/server/http/request-security.ts";
import { requireAuthenticatedActor } from "@/server/http/authorization.ts";
import { parseJsonBody } from "@/server/http/json-body.ts";
import { logEvent } from "@/server/logging/logger.ts";
import { readSecurityCookie } from "@/server/security/index.ts";
import { resolveSession, SessionInfrastructureError } from "@/server/modules/identity/session.service.ts";
import { toUserSelf } from "@/server/modules/users/user.dto.ts";
import { findUser } from "@/server/modules/users/user.repository.ts";
import { updateCurrentUser } from "@/server/modules/users/user.service.ts";

export const runtime = "nodejs";

const SESSION_CHALLENGE = 'ShopHubSession realm="ShopHub"';

function authenticationRequired(): ApplicationError {
  return new ApplicationError({
    status: 401,
    code: "AUTHENTICATION_REQUIRED",
    publicDetail: "Authentication is required.",
    headers: { "WWW-Authenticate": SESSION_CHALLENGE },
  });
}

function sessionInfrastructureUnavailable(): ApplicationError {
  return new ApplicationError({
    status: 503,
    code: "SERVICE_UNAVAILABLE",
    publicDetail: "Session security infrastructure is unavailable.",
  });
}

function failure(context: RequestContext, error: unknown, operationId: string): Response {
  logEvent({ level: error instanceof ApplicationError ? "warn" : "error", event: "users.requestFailed", requestId: context.requestId, operationId, code: error instanceof ApplicationError ? error.options.code : "INTERNAL_ERROR" });
  return errorResponse(context, error);
}

export async function GET(request: Request): Promise<Response> {
  const context = getRequestContext(request);
  try {
    await assertRequestSecurity(request, { body: "forbidden" });
    const runtimeConfig = getRuntimeConfig();
    const cookie = readSecurityCookie(request, runtimeConfig.general, "session");
    if (cookie.status !== "present") throw authenticationRequired();

    const repositoryContext = createRepositoryReadContext(getDatabase());
    let resolution: ReturnType<typeof resolveSession>;
    try {
      resolution = resolveSession(repositoryContext, cookie.value);
    } catch (error) {
      if (error instanceof SessionInfrastructureError) {
        throw sessionInfrastructureUnavailable();
      }
      throw error;
    }
    if (resolution.status !== "VALID") throw authenticationRequired();

    const user = findUser(repositoryContext, { id: resolution.user.id });
    if (user === undefined || user.deactivatedAt !== null) {
      throw authenticationRequired();
    }
    return jsonResponse(context, toUserSelf(user));
  } catch (error) {
    return failure(context, error, "getCurrentUser");
  }
}

export async function PATCH(request: Request): Promise<Response> {
  const context = getRequestContext(request);
  try {
    await assertRequestSecurity(request);
    const actor = requireAuthenticatedActor(
      createRepositoryReadContext(getDatabase()),
      request,
    );
    const input = await parseJsonBody(request);
    return jsonResponse(context, await updateCurrentUser(actor, input));
  } catch (error) {
    return failure(context, error, "updateCurrentUser");
  }
}

function methodNotAllowed(request: Request): Response {
  const context = getRequestContext(request);
  return failure(context, new ApplicationError({ status: 405, code: "METHOD_NOT_ALLOWED", publicDetail: "Method not allowed.", allow: "GET, PATCH" }), "userProfileMethodNotAllowed");
}

export { methodNotAllowed as POST, methodNotAllowed as PUT, methodNotAllowed as DELETE, methodNotAllowed as HEAD, methodNotAllowed as OPTIONS };
