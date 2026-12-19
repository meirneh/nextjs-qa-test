import "server-only";

import { SignJWT, errors, jwtVerify } from "jose";

import { getRuntimeConfig } from "../config/index.ts";
import { getDatabase, readSystemState } from "../database/index.ts";
import { deriveGenerationKey } from "./cryptography.ts";
import { getSecurityTtlMilliseconds } from "./security-policy.ts";
import { verifyDatabaseSecurityGeneration } from "./security-generation.ts";

const PURPOSE = "shophub/pending-merge/v1";
const AUDIENCE = "shophub:pending-merge";
const VERSION = 1;
const IDENTIFIER = /^[A-Za-z0-9_-]{1,128}$/;

export type PendingMergeCredentialContext = Readonly<{
  issuer: string;
  audience: typeof AUDIENCE;
  generationId: string;
  securityProfile: ReturnType<typeof getRuntimeConfig>["securityProfile"];
  masterKey: string;
}>;

export type PendingMergeCredentialResolution =
  | Readonly<{ status: "INVALID" }>
  | Readonly<{
    status: "VALID";
    sourceCartId: string;
    userId: string;
    sessionId: string;
    guestTokenHash: string;
    expiresAt: number;
    generationId: string;
  }>;

export class PendingMergeCredentialInfrastructureError extends Error {
  constructor() {
    super("Pending merge credential security infrastructure is unavailable.");
    this.name = "PendingMergeCredentialInfrastructureError";
  }
}

function numericDate(milliseconds: number): number {
  if (!Number.isSafeInteger(milliseconds) || milliseconds < 0) {
    throw new TypeError("A non-negative safe integer timestamp is required.");
  }
  return Math.floor(milliseconds / 1000);
}

function exactKeys(value: Record<string, unknown>, expected: readonly string[]): boolean {
  const keys = Object.keys(value).sort();
  const required = [...expected].sort();
  return keys.length === required.length && keys.every((key, index) => key === required[index]);
}

function signingKey(context: PendingMergeCredentialContext): Uint8Array {
  return deriveGenerationKey(context.masterKey, PURPOSE, context.generationId);
}

function assertIdentifier(value: unknown): asserts value is string {
  if (typeof value !== "string" || !IDENTIFIER.test(value)) {
    throw new TypeError("A valid pending merge identifier is required.");
  }
}

function assertHash(value: unknown): asserts value is string {
  if (typeof value !== "string" || !/^[a-f0-9]{64}$/.test(value)) {
    throw new TypeError("A valid pending merge capability hash is required.");
  }
}

export function loadPendingMergeCredentialContext(): PendingMergeCredentialContext {
  try {
    const runtime = getRuntimeConfig();
    const state = readSystemState(getDatabase());
    if (state === undefined) throw new Error("System state is unavailable.");
    const generation = verifyDatabaseSecurityGeneration(runtime.general, state, runtime.authMasterKey);
    if (generation === undefined) throw new Error("Security generation is unavailable.");
    const context: PendingMergeCredentialContext = {
      issuer: `urn:shophub:${runtime.general.environment}:${runtime.general.instanceId}`,
      audience: AUDIENCE,
      generationId: generation.generationId,
      securityProfile: runtime.securityProfile,
      masterKey: runtime.authMasterKey,
    };
    Object.defineProperty(context, "masterKey", { enumerable: false });
    return Object.freeze(context);
  } catch {
    throw new PendingMergeCredentialInfrastructureError();
  }
}

export async function issuePendingMergeCredential(
  context: PendingMergeCredentialContext,
  input: Readonly<{
    sourceCartId: string;
    userId: string;
    sessionId: string;
    guestTokenHash: string;
    sessionExpiresAt: number;
    guestCartExpiresAt: number;
    expiresAt: number;
  }>,
  nowMilliseconds: number,
): Promise<Readonly<{ credential: string; expiresAt: number }>> {
  const now = numericDate(nowMilliseconds);
  assertIdentifier(input.sourceCartId);
  assertIdentifier(input.userId);
  assertIdentifier(input.sessionId);
  assertHash(input.guestTokenHash);
  if (!Number.isSafeInteger(input.sessionExpiresAt) || !Number.isSafeInteger(input.guestCartExpiresAt)) {
    throw new TypeError("Valid pending merge source expirations are required.");
  }
  const maximumExpiresAt = Math.min(
    input.sessionExpiresAt,
    input.guestCartExpiresAt,
    nowMilliseconds + getSecurityTtlMilliseconds(context.securityProfile, "pending-merge"),
  );
  const expiresAt = Math.floor(input.expiresAt / 1000) * 1000;
  if (
    !Number.isSafeInteger(expiresAt) ||
    expiresAt <= nowMilliseconds ||
    expiresAt > maximumExpiresAt
  ) {
    throw new TypeError("A future pending merge expiration is required.");
  }
  try {
    const credential = await new SignJWT({
      v: VERSION,
      purpose: PURPOSE,
      sourceCartId: input.sourceCartId,
      userId: input.userId,
      sessionId: input.sessionId,
      guestTokenHash: input.guestTokenHash,
      generation: context.generationId,
    })
      .setProtectedHeader({ alg: "HS256", typ: "JWT" })
      .setIssuer(context.issuer)
      .setAudience(context.audience)
      .setIssuedAt(now)
      .setExpirationTime(Math.floor(expiresAt / 1000))
      .sign(signingKey(context));
    return { credential, expiresAt };
  } catch {
    throw new PendingMergeCredentialInfrastructureError();
  }
}

export async function resolvePendingMergeCredential(
  context: PendingMergeCredentialContext,
  credential: unknown,
  nowMilliseconds: number,
): Promise<PendingMergeCredentialResolution> {
  if (typeof credential !== "string" || credential.length === 0) return { status: "INVALID" };
  const now = numericDate(nowMilliseconds);
  try {
    const verified = await jwtVerify(credential, signingKey(context), {
      algorithms: ["HS256"], issuer: context.issuer, audience: context.audience,
      requiredClaims: ["iss", "aud", "iat", "exp"], currentDate: new Date(now * 1000), clockTolerance: 0,
    });
    if (
      verified.protectedHeader.alg !== "HS256" || verified.protectedHeader.typ !== "JWT" ||
      !exactKeys(verified.protectedHeader as Record<string, unknown>, ["alg", "typ"])
    ) return { status: "INVALID" };
    const payload = verified.payload as Record<string, unknown>;
    if (!exactKeys(payload, ["v", "purpose", "sourceCartId", "userId", "sessionId", "guestTokenHash", "generation", "iss", "aud", "iat", "exp"])) return { status: "INVALID" };
    if (payload.v !== VERSION || payload.purpose !== PURPOSE || payload.generation !== context.generationId || payload.iss !== context.issuer || payload.aud !== context.audience) return { status: "INVALID" };
    assertIdentifier(payload.sourceCartId);
    assertIdentifier(payload.userId);
    assertIdentifier(payload.sessionId);
    assertHash(payload.guestTokenHash);
    if (
      typeof payload.iat !== "number" || !Number.isSafeInteger(payload.iat) || payload.iat < 0 || payload.iat > now ||
      typeof payload.exp !== "number" || !Number.isSafeInteger(payload.exp) || payload.exp <= payload.iat || payload.exp <= now
    ) return { status: "INVALID" };
    return {
      status: "VALID", sourceCartId: payload.sourceCartId, userId: payload.userId,
      sessionId: payload.sessionId, guestTokenHash: payload.guestTokenHash,
      expiresAt: payload.exp * 1000, generationId: payload.generation,
    };
  } catch (error) {
    if (error instanceof errors.JWTExpired || error instanceof errors.JOSEError || error instanceof TypeError) return { status: "INVALID" };
    throw new PendingMergeCredentialInfrastructureError();
  }
}
