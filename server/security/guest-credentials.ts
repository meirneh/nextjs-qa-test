import "server-only";

import { SignJWT, errors, jwtVerify } from "jose";

import { getRuntimeConfig } from "../config/index.ts";
import type { SecurityProfile } from "../config/index.ts";
import { getDatabase, readSystemState } from "../database/index.ts";
import { Buffer } from "node:buffer";

import { deriveGenerationKey, deriveStableKey, generateSecurityIdentifier, hmacSha256 } from "./cryptography.ts";
import {
  generateOpaqueCredential,
  hashOpaqueCredential,
  isOpaqueCredential,
  verifyOpaqueCredentialHash,
} from "./opaque-credentials.ts";
import { getSecurityTtlMilliseconds } from "./security-policy.ts";
import { verifyDatabaseSecurityGeneration } from "./security-generation.ts";

const GUEST_IDENTITY_PURPOSE = "shophub/guest-identity/v1";
const GUEST_CART_PURPOSE = "shophub/guest-cart/v1";
const GUEST_ORDER_READ_PURPOSE = "shophub/guest-order-read/v1";
const GUEST_AUDIENCE = "shophub:guest";
const GUEST_ORDER_READ_SCOPE = "order:read";
const TOKEN_VERSION = 1;
const IDENTIFIER_PATTERN = /^[A-Za-z0-9_-]{1,128}$/;

export type GuestCredentialContext = Readonly<{
  issuer: string;
  audience: typeof GUEST_AUDIENCE;
  generationId: string;
  securityProfile: SecurityProfile;
  masterKey: string;
}>;

export type GuestIdentityCredential = Readonly<{
  credential: string;
  guestId: string;
  expiresAt: number;
}>;

export type GuestIdentityResolution =
  | Readonly<{ status: "MISSING" }>
  | Readonly<{ status: "INVALID" }>
  | Readonly<{
      status: "VALID";
      guestId: string;
      issuedAt: number;
      expiresAt: number;
      generationId: string;
    }>;

export type GuestCartCredential = Readonly<{
  credential: string;
  hash: string;
  expiresAt: number;
}>;

export type GuestOrderCredential = Readonly<{
  credential: string;
  orderId: string;
  guestId: string;
  issuedAt: number;
  expiresAt: number;
}>;

export type GuestOrderCredentialResolution =
  | Readonly<{ status: "INVALID" }>
  | Readonly<{
      status: "VALID";
      orderId: string;
      guestId: string;
      issuedAt: number;
      expiresAt: number;
      generationId: string;
    }>;

export class GuestCredentialInfrastructureError extends Error {
  constructor() {
    super("Guest credential security infrastructure is unavailable.");
    this.name = "GuestCredentialInfrastructureError";
  }
}

function numericDate(nowMilliseconds: number): number {
  if (!Number.isSafeInteger(nowMilliseconds) || nowMilliseconds < 0) {
    throw new TypeError("A non-negative safe integer timestamp is required.");
  }
  return Math.floor(nowMilliseconds / 1000);
}

function exactKeys(value: Record<string, unknown>, expected: readonly string[]): boolean {
  const keys = Object.keys(value).sort();
  const expectedKeys = [...expected].sort();
  return keys.length === expectedKeys.length &&
    keys.every((key, index) => key === expectedKeys[index]);
}

function validIdentifier(value: unknown): value is string {
  return typeof value === "string" && IDENTIFIER_PATTERN.test(value);
}

function validOpaqueCredential(value: unknown): value is string {
  return isOpaqueCredential(value);
}

function ttlSeconds(context: GuestCredentialContext): number {
  return getSecurityTtlMilliseconds(context.securityProfile, "guest-identity") / 1000;
}

function signingKey(context: GuestCredentialContext): Uint8Array {
  return deriveGenerationKey(context.masterKey, GUEST_IDENTITY_PURPOSE, context.generationId);
}

function cartHash(context: GuestCredentialContext, credential: string): string {
  return hashOpaqueCredential(
    context.masterKey,
    GUEST_CART_PURPOSE,
    context.generationId,
    credential,
  );
}

function orderSigningKey(context: GuestCredentialContext): Uint8Array {
  return deriveGenerationKey(context.masterKey, GUEST_ORDER_READ_PURPOSE, context.generationId);
}

function validOrderId(value: unknown): value is string {
  return validIdentifier(value);
}

export function hashGuestOrderSubject(masterKey: string, guestId: string): string {
  if (!validIdentifier(guestId)) throw new TypeError("A valid Guest ID is required.");
  return hmacSha256(
    deriveStableKey(masterKey, "shophub/checkout-subject/v1"),
    Buffer.from(`v1:guest:${guestId}`, "utf8"),
  ).toString("hex");
}

export function loadGuestCredentialContext(): GuestCredentialContext {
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
    const context: GuestCredentialContext = {
      issuer: `urn:shophub:${runtime.general.environment}:${runtime.general.instanceId}`,
      audience: GUEST_AUDIENCE,
      generationId: generation.generationId,
      securityProfile: runtime.securityProfile,
      masterKey: runtime.authMasterKey,
    };
    Object.defineProperty(context, "masterKey", { enumerable: false });
    return Object.freeze(context);
  } catch {
    throw new GuestCredentialInfrastructureError();
  }
}

export async function issueGuestIdentityCredential(
  context: GuestCredentialContext,
  nowMilliseconds: number,
): Promise<GuestIdentityCredential> {
  const issuedAt = numericDate(nowMilliseconds);
  const expiresAt = issuedAt + ttlSeconds(context);
  const guestId = generateSecurityIdentifier();
  const nonce = generateOpaqueCredential();
  try {
    const credential = await new SignJWT({
      v: TOKEN_VERSION,
      purpose: GUEST_IDENTITY_PURPOSE,
      nonce,
      guestId,
      generation: context.generationId,
    })
      .setProtectedHeader({ alg: "HS256", typ: "JWT" })
      .setIssuer(context.issuer)
      .setAudience(context.audience)
      .setIssuedAt(issuedAt)
      .setExpirationTime(expiresAt)
      .sign(signingKey(context));
    return { credential, guestId, expiresAt: expiresAt * 1000 };
  } catch {
    throw new GuestCredentialInfrastructureError();
  }
}

export async function resolveGuestIdentityCredential(
  context: GuestCredentialContext,
  credential: unknown,
  nowMilliseconds: number,
): Promise<GuestIdentityResolution> {
  if (credential === undefined) return { status: "MISSING" };
  if (typeof credential !== "string" || credential.length === 0) return { status: "INVALID" };
  const now = numericDate(nowMilliseconds);
  try {
    const verified = await jwtVerify(credential, signingKey(context), {
      algorithms: ["HS256"],
      issuer: context.issuer,
      audience: context.audience,
      requiredClaims: ["iss", "aud", "iat", "exp"],
      currentDate: new Date(now * 1000),
      clockTolerance: 0,
    });
    if (
      verified.protectedHeader.alg !== "HS256" ||
      verified.protectedHeader.typ !== "JWT" ||
      !exactKeys(verified.protectedHeader as Record<string, unknown>, ["alg", "typ"])
    ) return { status: "INVALID" };

    const payload = verified.payload as Record<string, unknown>;
    if (!exactKeys(payload, [
      "v", "purpose", "nonce", "guestId", "generation", "iss", "aud", "iat", "exp",
    ])) return { status: "INVALID" };
    if (
      payload.v !== TOKEN_VERSION ||
      payload.purpose !== GUEST_IDENTITY_PURPOSE ||
      payload.generation !== context.generationId ||
      payload.iss !== context.issuer ||
      payload.aud !== context.audience ||
      !validOpaqueCredential(payload.nonce) ||
      !validIdentifier(payload.guestId) ||
      typeof payload.iat !== "number" || !Number.isSafeInteger(payload.iat) ||
      payload.iat < 0 || payload.iat > now ||
      typeof payload.exp !== "number" || !Number.isSafeInteger(payload.exp) ||
      payload.exp <= payload.iat || payload.exp <= now
    ) return { status: "INVALID" };
    return {
      status: "VALID",
      guestId: payload.guestId,
      issuedAt: payload.iat * 1000,
      expiresAt: payload.exp * 1000,
      generationId: payload.generation,
    };
  } catch (error) {
    if (error instanceof errors.JWTExpired || error instanceof errors.JOSEError) {
      return { status: "INVALID" };
    }
    throw new GuestCredentialInfrastructureError();
  }
}

export function issueGuestCartCredential(
  context: GuestCredentialContext,
  guestIdentityExpiresAt: number,
  nowMilliseconds: number,
): GuestCartCredential {
  numericDate(nowMilliseconds);
  if (
    !Number.isSafeInteger(guestIdentityExpiresAt) || guestIdentityExpiresAt <= nowMilliseconds
  ) throw new TypeError("A future guest identity expiration is required.");
  const effectiveExpiresAt = Math.min(
    guestIdentityExpiresAt,
    nowMilliseconds + getSecurityTtlMilliseconds(context.securityProfile, "guest-cart"),
  );
  if (!Number.isSafeInteger(effectiveExpiresAt) || effectiveExpiresAt <= nowMilliseconds) {
    throw new TypeError("A valid guest cart expiration is required.");
  }
  const credential = generateOpaqueCredential();
  return {
    credential,
    hash: cartHash(context, credential),
    expiresAt: effectiveExpiresAt,
  };
}

export async function issueGuestOrderCredential(
  context: GuestCredentialContext,
  orderId: string,
  guestId: string,
  guestAccessExpiresAt: number,
  guestIdentityExpiresAt: number,
  nowMilliseconds: number,
): Promise<GuestOrderCredential> {
  const issuedAt = numericDate(nowMilliseconds);
  if (!validOrderId(orderId) || !validIdentifier(guestId)) {
    throw new TypeError("Valid order and Guest IDs are required.");
  }
  if (
    !Number.isSafeInteger(guestAccessExpiresAt) ||
    !Number.isSafeInteger(guestIdentityExpiresAt) ||
    guestAccessExpiresAt <= nowMilliseconds ||
    guestIdentityExpiresAt <= nowMilliseconds
  ) {
    throw new TypeError("Future Guest Order Credential deadlines are required.");
  }
  const expirationMilliseconds = Math.min(guestAccessExpiresAt, guestIdentityExpiresAt);
  const expiration = Math.floor(expirationMilliseconds / 1000);
  if (expiration <= issuedAt) throw new TypeError("A positive Guest Order Credential lifetime is required.");
  const nonce = generateOpaqueCredential();
  try {
    const credential = await new SignJWT({
      v: TOKEN_VERSION,
      purpose: GUEST_ORDER_READ_PURPOSE,
      scope: GUEST_ORDER_READ_SCOPE,
      nonce,
      orderId,
      guestId,
      generation: context.generationId,
    })
      .setProtectedHeader({ alg: "HS256", typ: "JWT" })
      .setIssuer(context.issuer)
      .setAudience(context.audience)
      .setIssuedAt(issuedAt)
      .setExpirationTime(expiration)
      .sign(orderSigningKey(context));
    return {
      credential,
      orderId,
      guestId,
      issuedAt: issuedAt * 1000,
      expiresAt: expiration * 1000,
    };
  } catch {
    throw new GuestCredentialInfrastructureError();
  }
}

export async function resolveGuestOrderCredential(
  context: GuestCredentialContext,
  credential: unknown,
  orderId: string,
  nowMilliseconds: number,
): Promise<GuestOrderCredentialResolution> {
  if (!validOrderId(orderId) || typeof credential !== "string" || credential.length === 0) {
    return { status: "INVALID" };
  }
  const now = numericDate(nowMilliseconds);
  try {
    const verified = await jwtVerify(credential, orderSigningKey(context), {
      algorithms: ["HS256"],
      issuer: context.issuer,
      audience: context.audience,
      requiredClaims: ["iss", "aud", "iat", "exp"],
      currentDate: new Date(now * 1000),
      clockTolerance: 0,
    });
    if (
      verified.protectedHeader.alg !== "HS256" ||
      verified.protectedHeader.typ !== "JWT" ||
      !exactKeys(verified.protectedHeader as Record<string, unknown>, ["alg", "typ"])
    ) return { status: "INVALID" };
    const payload = verified.payload as Record<string, unknown>;
    if (!exactKeys(payload, [
      "v", "purpose", "scope", "nonce", "orderId", "guestId", "generation", "iss", "aud", "iat", "exp",
    ])) return { status: "INVALID" };
    if (
      payload.v !== TOKEN_VERSION ||
      payload.purpose !== GUEST_ORDER_READ_PURPOSE ||
      payload.scope !== GUEST_ORDER_READ_SCOPE ||
      payload.orderId !== orderId ||
      payload.generation !== context.generationId ||
      payload.iss !== context.issuer ||
      payload.aud !== context.audience ||
      !validOpaqueCredential(payload.nonce) ||
      !validIdentifier(payload.guestId) ||
      typeof payload.iat !== "number" || !Number.isSafeInteger(payload.iat) ||
      payload.iat < 0 || payload.iat > now ||
      typeof payload.exp !== "number" || !Number.isSafeInteger(payload.exp) ||
      payload.exp <= payload.iat || payload.exp <= now
    ) return { status: "INVALID" };
    return {
      status: "VALID",
      orderId,
      guestId: payload.guestId,
      issuedAt: payload.iat * 1000,
      expiresAt: payload.exp * 1000,
      generationId: payload.generation,
    };
  } catch (error) {
    if (error instanceof errors.JWTExpired || error instanceof errors.JOSEError) {
      return { status: "INVALID" };
    }
    throw new GuestCredentialInfrastructureError();
  }
}

export function hashGuestCartCredential(
  context: GuestCredentialContext,
  credential: unknown,
): string | undefined {
  return validOpaqueCredential(credential) ? cartHash(context, credential) : undefined;
}

export function verifyGuestCartCredentialHash(
  context: GuestCredentialContext,
  credential: unknown,
  expectedHash: unknown,
): boolean {
  return typeof credential === "string" &&
    typeof expectedHash === "string" &&
    verifyOpaqueCredentialHash(
      context.masterKey,
      GUEST_CART_PURPOSE,
      context.generationId,
      credential,
      expectedHash,
    );
}

export function isGuestCartCredential(value: unknown): value is string {
  return validOpaqueCredential(value);
}
