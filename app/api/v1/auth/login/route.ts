import { ApplicationError } from "@/server/http/application-error.ts";
import { JSON_BODY_LIMITS, parseJsonBody } from "@/server/http/json-body.ts";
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
  readSecurityCookie,
  resolveTrustedClientIp,
  serializeSecurityCookie,
  deleteSecurityCookie,
} from "@/server/security/index.ts";
import {
  GuestCredentialInfrastructureError,
  PendingMergeCredentialInfrastructureError,
} from "@/server/security/index.ts";
import { login } from "@/server/modules/identity/identity.service.ts";
import { resolveSession, SessionInfrastructureError } from "@/server/modules/identity/session.service.ts";

export const runtime = "nodejs";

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

function guestCredentialUnavailable(): ApplicationError {
  return new ApplicationError({
    status: 503,
    code: "SERVICE_UNAVAILABLE",
    publicDetail: "Guest cart merge is unavailable for this login request.",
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
  if (cookie.status !== "present") return;

  let resolution: ReturnType<typeof resolveSession>;
  try {
    resolution = resolveSession(
      // The session service performs the authoritative credential lookup.
      // Invalid, expired and revoked credentials remain eligible for Login.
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
    const runtimeConfig = getRuntimeConfig();
    const guestCartCookie = readSecurityCookie(request, runtimeConfig.general, "cart");
    const pendingMergeCookie = readSecurityCookie(request, runtimeConfig.general, "merge");
    const input = await parseJsonBody(request, JSON_BODY_LIMITS.authentication);
    const authenticated = await login(
      input,
      resolveTrustedClientIp(request),
      guestCartCookie.status === "present" ? guestCartCookie.value : undefined,
    );
    const headers = new Headers();
    headers.append("Set-Cookie", serializeSecurityCookie(
      runtimeConfig.general,
      "session",
      authenticated.token,
      authenticated.expiresAt,
    ));
    if (guestCartCookie.status !== "missing") {
      headers.append("Set-Cookie", deleteSecurityCookie(runtimeConfig.general, "cart"));
    }
    if (authenticated.pendingMergeCredential !== undefined) {
      headers.append("Set-Cookie", serializeSecurityCookie(
        runtimeConfig.general,
        "merge",
        authenticated.pendingMergeCredential.credential,
        authenticated.pendingMergeCredential.expiresAt,
      ));
    } else if (pendingMergeCookie.status !== "missing") {
      headers.append("Set-Cookie", deleteSecurityCookie(runtimeConfig.general, "merge"));
    }
    return jsonResponse(context, authenticated.result, {
      headers,
    });
  } catch (error) {
    if (error instanceof Argon2CapacityExceededError) {
      return failure(context, argon2CapacityUnavailable(), "login");
    }
    if (error instanceof GuestCredentialInfrastructureError || error instanceof PendingMergeCredentialInfrastructureError) {
      return failure(context, guestCredentialUnavailable(), "login");
    }
    return failure(context, error, "login");
  }
}

function methodNotAllowed(request: Request): Response {
  const context = getRequestContext(request);
  return failure(context, new ApplicationError({ status: 405, code: "METHOD_NOT_ALLOWED", publicDetail: "Method not allowed.", allow: "POST" }), "loginMethodNotAllowed");
}

export { methodNotAllowed as GET, methodNotAllowed as PUT, methodNotAllowed as PATCH, methodNotAllowed as DELETE, methodNotAllowed as HEAD, methodNotAllowed as OPTIONS };
