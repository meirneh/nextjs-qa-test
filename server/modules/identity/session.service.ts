import "server-only";

import { getRuntimeConfig } from "../../config/index.ts";
import { getDatabase, readSystemState } from "../../database/index.ts";
import type {
  ReadContext,
  TransactionContext,
} from "../../database/repository-context.ts";
import type { ConditionalWrite } from "../../database/repository-types.ts";
import { ApplicationError } from "../../http/application-error.ts";
import {
  getSecurityTtlMilliseconds,
  generateOpaqueCredential,
  generateSecurityIdentifier,
  hashOpaqueCredential,
  isOpaqueCredential,
  readSecurityTime,
  systemSecurityClock,
  verifyDatabaseSecurityGeneration,
} from "../../security/index.ts";
import type { SecurityClock } from "../../security/index.ts";
import {
  findSession,
  insertSession,
  revokeSession as revokeSessionRecord,
} from "./session.repository.ts";
import type {
  SessionRecord,
  SessionWithUser,
} from "./session.repository.ts";

const SESSION_CREDENTIAL_PURPOSE = "shophub/session/v1";

export type CreateSessionInput = Readonly<{
  userId: string;
}>;

export type SessionActorContext = Readonly<{
  userId: string;
  sessionId: string;
  sessionToken: string;
  role: "CUSTOMER" | "ADMIN";
}>;

export type CreatedSession = Readonly<{
  session: SessionRecord;
  token: string;
}>;

export type SessionResolution =
  | Readonly<{ status: "MISSING" }>
  | Readonly<{ status: "INVALID" }>
  | Readonly<{
    status: "VALID";
    session: SessionRecord;
    user: SessionWithUser["user"];
  }>;

type SessionSecurityContext = Readonly<{
  generationId: string;
  masterKey: string;
  securityProfile: ReturnType<typeof getRuntimeConfig>["securityProfile"];
}>;

export class SessionInfrastructureError extends Error {
  constructor() {
    super("Session security infrastructure is unavailable.");
    this.name = "SessionInfrastructureError";
  }
}

function loadSessionSecurityContext(): SessionSecurityContext {
  try {
    const runtime = getRuntimeConfig();
    const state = readSystemState(getDatabase());
    if (state === undefined) throw new Error("System state is unavailable.");
    const generation = verifyDatabaseSecurityGeneration(
      runtime.general,
      state,
      runtime.authMasterKey,
    );
    if (generation === undefined) throw new Error("Security generation is unavailable.");
    return Object.freeze({
      generationId: generation.generationId,
      masterKey: runtime.authMasterKey,
      securityProfile: runtime.securityProfile,
    });
  } catch {
    throw new SessionInfrastructureError();
  }
}

export function createSession(
  context: TransactionContext,
  input: CreateSessionInput,
  clock: SecurityClock = systemSecurityClock,
): CreatedSession {
  const security = loadSessionSecurityContext();
  const now = readSecurityTime(clock);
  const expiresAt = now + getSecurityTtlMilliseconds(security.securityProfile, "session");
  if (!Number.isSafeInteger(expiresAt) || expiresAt <= now) {
    throw new RangeError("The session expiration timestamp is invalid.");
  }

  const token = generateOpaqueCredential();
  const session = insertSession(context, {
    id: generateSecurityIdentifier(),
    userId: input.userId,
    tokenHash: hashOpaqueCredential(
      security.masterKey,
      SESSION_CREDENTIAL_PURPOSE,
      security.generationId,
      token,
    ),
    createdAt: now,
    expiresAt,
  });
  return Object.freeze({ session, token });
}

export function resolveSession(
  context: ReadContext,
  token: unknown,
  clock: SecurityClock = systemSecurityClock,
): SessionResolution {
  if (token === undefined) return { status: "MISSING" };
  if (!isOpaqueCredential(token)) return { status: "INVALID" };

  const security = loadSessionSecurityContext();
  const tokenHash = hashOpaqueCredential(
    security.masterKey,
    SESSION_CREDENTIAL_PURPOSE,
    security.generationId,
    token,
  );
  const found = findSession(context, { tokenHash });
  if (found === undefined) return { status: "INVALID" };

  const now = readSecurityTime(clock);
  if (
    found.session.revokedAt !== null ||
    found.session.expiresAt <= now ||
    found.user.deactivatedAt !== null
  ) {
    return { status: "INVALID" };
  }
  return { status: "VALID", session: found.session, user: found.user };
}

export function revalidateSessionActor(
  context: ReadContext,
  actor: SessionActorContext,
): SessionResolution {
  const resolution = resolveSession(context, actor.sessionToken);
  if (
    resolution.status !== "VALID" ||
    resolution.session.id !== actor.sessionId ||
    resolution.user.id !== actor.userId
  ) {
    return { status: "INVALID" };
  }
  return resolution;
}

const SESSION_CHALLENGE = 'ShopHubSession realm="ShopHub"';

export function requireAdministratorSession(
  context: ReadContext,
  actor: SessionActorContext,
): SessionResolution {
  let resolution: SessionResolution;
  try {
    resolution = revalidateSessionActor(context, actor);
  } catch (error) {
    if (error instanceof SessionInfrastructureError) {
      throw new ApplicationError({
        status: 503,
        code: "SERVICE_UNAVAILABLE",
        publicDetail: "Session security infrastructure is unavailable.",
      });
    }
    throw error;
  }

  if (resolution.status !== "VALID") {
    throw new ApplicationError({
      status: 401,
      code: "AUTHENTICATION_REQUIRED",
      publicDetail: "Authentication is required.",
      headers: { "WWW-Authenticate": SESSION_CHALLENGE },
    });
  }
  if (resolution.user.role !== "ADMIN") {
    throw new ApplicationError({
      status: 403,
      code: "FORBIDDEN",
      publicDetail: "Administrator access is required.",
    });
  }
  return resolution;
}

export function revokeSession(
  context: TransactionContext,
  sessionId: string,
  clock: SecurityClock = systemSecurityClock,
): ConditionalWrite<SessionRecord> {
  return revokeSessionRecord(context, sessionId, readSecurityTime(clock));
}
