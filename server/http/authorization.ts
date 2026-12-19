import "server-only";

import { getRuntimeConfig } from "../config/index.ts";
import type {
  ReadContext,
  TransactionContext,
} from "../database/repository-context.ts";
import { ApplicationError } from "./application-error.ts";
import {
  readSecurityCookie,
} from "../security/cookies.ts";
import {
  resolveSession,
  SessionInfrastructureError,
} from "../modules/identity/session.service.ts";
import type { SessionActorContext } from "../modules/identity/session.service.ts";

export type AuthorizationRole = "CUSTOMER" | "ADMIN";

export type AuthorizationActor = SessionActorContext;

export type AuthorizationContext = ReadContext | TransactionContext;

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

export function administratorAccessRequired(): ApplicationError {
  return new ApplicationError({
    status: 403,
    code: "FORBIDDEN",
    publicDetail: "Administrator access is required.",
  });
}

function sessionToken(request: Request): string | undefined {
  const runtime = getRuntimeConfig();
  const cookie = readSecurityCookie(request, runtime.general, "session");
  return cookie.status === "present" ? cookie.value : undefined;
}

export function resolveOptionalAuthorizationActor(
  context: AuthorizationContext,
  request: Request,
): AuthorizationActor | undefined {
  const token = sessionToken(request);
  if (token === undefined) return undefined;

  let resolution: ReturnType<typeof resolveSession>;
  try {
    resolution = resolveSession(context, token);
  } catch (error) {
    if (error instanceof SessionInfrastructureError) {
      throw sessionInfrastructureUnavailable();
    }
    throw error;
  }
  if (resolution.status !== "VALID") return undefined;

  return Object.freeze({
    userId: resolution.user.id,
    sessionId: resolution.session.id,
    sessionToken: token,
    role: resolution.user.role,
  });
}

export function requireAuthenticatedActor(
  context: AuthorizationContext,
  request: Request,
): AuthorizationActor {
  const actor = resolveOptionalAuthorizationActor(context, request);
  if (actor === undefined) throw authenticationRequired();
  return actor;
}

export function requireAdministratorActor(
  context: AuthorizationContext,
  request: Request,
): AuthorizationActor {
  const actor = requireAuthenticatedActor(context, request);
  if (actor.role !== "ADMIN") throw administratorAccessRequired();
  return actor;
}
