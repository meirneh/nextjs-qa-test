import { ApplicationError } from "@/server/http/application-error.ts";
import { parseJsonBody, JSON_BODY_LIMITS } from "@/server/http/json-body.ts";
import { getRequestContext } from "@/server/http/request-context.ts";
import type { RequestContext } from "@/server/http/request-context.ts";
import { errorResponse, jsonResponse } from "@/server/http/responses.ts";
import { assertRequestSecurity } from "@/server/http/request-security.ts";
import { logEvent } from "@/server/logging/logger.ts";
import { getRuntimeConfig } from "@/server/config/index.ts";
import { getDatabase } from "@/server/database/index.ts";
import { createRepositoryReadContext } from "@/server/database/repository-context.ts";
import { Argon2CapacityExceededError } from "@/server/security/argon2-concurrency.ts";
import {
  authenticationRateLimiter,
  readSecurityCookie,
  resolveTrustedClientIp,
} from "@/server/security/index.ts";
import { register } from "@/server/modules/identity/identity.service.ts";
import type { RegisterRequest } from "@/server/modules/identity/identity.dto.ts";
import { resolveSession, SessionInfrastructureError } from "@/server/modules/identity/session.service.ts";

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

function alreadyAuthenticated(): ApplicationError {
  return new ApplicationError({
    status: 409,
    code: "ALREADY_AUTHENTICATED",
    publicDetail: "The request cannot be completed with an active session.",
  });
}

function sessionInfrastructureUnavailable(): ApplicationError {
  return new ApplicationError({
    status: 503,
    code: "SERVICE_UNAVAILABLE",
    publicDetail: "Session security infrastructure is unavailable.",
  });
}

function argon2CapacityUnavailable(): ApplicationError {
  return new ApplicationError({
    status: 503,
    code: "SERVICE_UNAVAILABLE",
    publicDetail: "Password processing capacity is temporarily unavailable.",
  });
}

function rejectExistingSession(request: Request): void {
  const runtimeConfig = getRuntimeConfig();
  const cookie = readSecurityCookie(request, runtimeConfig.general, "session");
  if (cookie.status === "missing") return;
  if (cookie.status === "invalid") throw authenticationRequired();

  let resolution: ReturnType<typeof resolveSession>;
  try {
    resolution = resolveSession(
      createRepositoryReadContext(getDatabase()),
      cookie.value,
    );
  } catch (error) {
    if (error instanceof SessionInfrastructureError) {
      throw sessionInfrastructureUnavailable();
    }
    throw error;
  }

  if (resolution.status === "VALID") throw alreadyAuthenticated();
  if (resolution.status === "INVALID") throw authenticationRequired();
}

function failure(context: RequestContext, error: unknown, operationId: string): Response {
  logEvent({ level: error instanceof ApplicationError ? "warn" : "error", event: "identity.requestFailed", requestId: context.requestId, operationId, code: error instanceof ApplicationError ? error.options.code : "INTERNAL_ERROR" });
  return errorResponse(context, error);
}

export async function POST(request: Request): Promise<Response> {
  const context = getRequestContext(request);
  try {
    await assertRequestSecurity(request);
    rejectExistingSession(request);
    const input = await parseJsonBody(request, JSON_BODY_LIMITS.authentication);
    authenticationRateLimiter.admitRegistration(resolveTrustedClientIp(request));
    const user = await register(input as RegisterRequest);
    return jsonResponse(context, user, {
      status: 201,
      location: `/api/v1/users/${encodeURIComponent(user.id)}`,
    });
  } catch (error) {
    if (error instanceof Argon2CapacityExceededError) {
      return failure(context, argon2CapacityUnavailable(), "register");
    }
    return failure(context, error, "register");
  }
}

function methodNotAllowed(request: Request): Response {
  const context = getRequestContext(request);
  return failure(context, new ApplicationError({ status: 405, code: "METHOD_NOT_ALLOWED", publicDetail: "Method not allowed.", allow: "POST" }), "registerMethodNotAllowed");
}

export { methodNotAllowed as GET, methodNotAllowed as PUT, methodNotAllowed as PATCH, methodNotAllowed as DELETE, methodNotAllowed as HEAD, methodNotAllowed as OPTIONS };
