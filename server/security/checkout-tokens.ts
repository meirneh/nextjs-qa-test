import "server-only";

import { Buffer } from "node:buffer";
import { createHash } from "node:crypto";
import { SignJWT, errors, jwtVerify } from "jose";

import { getRuntimeConfig } from "../config/index.ts";
import type { SecurityProfile } from "../config/index.ts";
import { getDatabase, readSystemState } from "../database/index.ts";
import type { CartActor } from "../modules/cart/cart.service.ts";
import {
  constantTimeEqual,
  deriveGenerationKey,
  hmacSha256,
  verifyDatabaseSecurityGeneration,
} from "./index.ts";

const SUMMARY_PURPOSE = "shophub/cart-summary/v1";
const CONFIRMATION_PURPOSE = "shophub/checkout-confirmation/v1";
const AUDIENCE = "shophub:checkout";
const TOKEN_VERSION = 1;
const DIGEST_PATTERN = /^[0-9a-f]{64}$/;
const IDENTIFIER_PATTERN = /^[A-Za-z0-9_-]{1,128}$/;

export type CheckoutTokenLine = Readonly<{
  productId: string;
  quantity: number;
  priceMinor: number;
  currency: "USD";
}>;

export type CheckoutTokenTotals = Readonly<{
  subtotalMinor: number;
  taxRateBps: 1000;
  taxMinor: number;
  shippingMinor: 0;
  totalMinor: number;
  currency: "USD";
}>;

export type CheckoutTokenSnapshot = Readonly<{
  cartId: string;
  cartVersion: number;
  lines: readonly CheckoutTokenLine[];
  totals: CheckoutTokenTotals;
}>;

export type VerifiedSummaryToken = Readonly<{
  cartId: string;
  cartVersion: number;
  contentDigest: string;
  priceDigest: string;
  totals: CheckoutTokenTotals;
  issuedAt: number;
  expiresAt: number;
}>;

export type CheckoutTokenContext = Readonly<{
  issuer: string;
  audience: typeof AUDIENCE;
  generationId: string;
  securityProfile: SecurityProfile;
  masterKey: string;
}>;

type TokenPurpose = typeof SUMMARY_PURPOSE | typeof CONFIRMATION_PURPOSE;

export class CheckoutTokenInfrastructureError extends Error {
  constructor() {
    super("Checkout token security infrastructure is unavailable.");
    this.name = "CheckoutTokenInfrastructureError";
  }
}

export class CheckoutTokenInvalidError extends Error {
  constructor() {
    super("Checkout token is invalid.");
    this.name = "CheckoutTokenInvalidError";
  }
}

export class CheckoutTokenExpiredError extends Error {
  constructor() {
    super("Checkout token has expired.");
    this.name = "CheckoutTokenExpiredError";
  }
}

function numericDate(nowMilliseconds: number): number {
  if (!Number.isSafeInteger(nowMilliseconds) || nowMilliseconds < 0) {
    throw new TypeError("A non-negative safe integer timestamp is required.");
  }
  return Math.floor(nowMilliseconds / 1000);
}

function ttlSeconds(profile: SecurityProfile, purpose: TokenPurpose): number {
  if (profile === "standard") return purpose === SUMMARY_PURPOSE ? 600 : 300;
  if (profile === "qa-short-lived") return purpose === SUMMARY_PURPOSE ? 60 : 30;
  throw new TypeError("An allowed checkout token security profile is required.");
}

export function loadCheckoutTokenContext(): CheckoutTokenContext {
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
    const context: CheckoutTokenContext = {
      issuer: `urn:shophub:${runtime.general.environment}:${runtime.general.instanceId}`,
      audience: AUDIENCE,
      generationId: generation.generationId,
      securityProfile: runtime.securityProfile,
      masterKey: runtime.authMasterKey,
    };
    Object.defineProperty(context, "masterKey", { enumerable: false });
    return Object.freeze(context);
  } catch {
    throw new CheckoutTokenInfrastructureError();
  }
}

function signingKey(context: CheckoutTokenContext, purpose: TokenPurpose): Buffer {
  return deriveGenerationKey(context.masterKey, purpose, context.generationId);
}

function actorIdentifier(actor: CartActor): string {
  return actor.kind === "ACCOUNT" ? actor.userId : actor.guestTokenHash;
}

function actorBinding(
  context: CheckoutTokenContext,
  actor: CartActor,
  purpose: TokenPurpose,
): string {
  const message = Buffer.from(JSON.stringify([
    "shophub/cart-actor-binding/v1",
    actor.kind,
    actorIdentifier(actor),
  ]), "utf8");
  return hmacSha256(signingKey(context, purpose), message).toString("hex");
}

function canonicalLines(lines: readonly CheckoutTokenLine[]): readonly CheckoutTokenLine[] {
  return [...lines].sort((left, right) => left.productId < right.productId
    ? -1
    : left.productId > right.productId ? 1 : 0);
}

function sha256(value: unknown): string {
  return createHash("sha256").update(JSON.stringify(value)).digest("hex");
}

export function createCartContentDigest(lines: readonly CheckoutTokenLine[]): string {
  return sha256(canonicalLines(lines).map((line) => [line.productId, line.quantity]));
}

export function createPriceDigest(lines: readonly CheckoutTokenLine[]): string {
  return sha256(canonicalLines(lines).map(
    (line) => [line.productId, line.priceMinor, line.currency],
  ));
}

function totalsClaim(totals: CheckoutTokenTotals): CheckoutTokenTotals {
  return {
    subtotalMinor: totals.subtotalMinor,
    taxRateBps: totals.taxRateBps,
    taxMinor: totals.taxMinor,
    shippingMinor: totals.shippingMinor,
    totalMinor: totals.totalMinor,
    currency: totals.currency,
  };
}

function commonClaims(
  context: CheckoutTokenContext,
  actor: CartActor,
  snapshot: CheckoutTokenSnapshot,
  purpose: TokenPurpose,
): Readonly<Record<string, unknown>> {
  return {
    v: TOKEN_VERSION,
    purpose,
    generation: context.generationId,
    actor: actorBinding(context, actor, purpose),
    cartId: snapshot.cartId,
    cartVersion: snapshot.cartVersion,
    contentDigest: createCartContentDigest(snapshot.lines),
    priceDigest: createPriceDigest(snapshot.lines),
    totals: totalsClaim(snapshot.totals),
    eligible: true,
  };
}

async function signToken(
  context: CheckoutTokenContext,
  purpose: TokenPurpose,
  claims: Readonly<Record<string, unknown>>,
  issuedAt: number,
  expiresAt: number,
): Promise<string> {
  try {
    return await new SignJWT(claims)
      .setProtectedHeader({ alg: "HS256", typ: "JWT" })
      .setIssuer(context.issuer)
      .setAudience(context.audience)
      .setIssuedAt(issuedAt)
      .setExpirationTime(expiresAt)
      .sign(signingKey(context, purpose));
  } catch {
    throw new CheckoutTokenInfrastructureError();
  }
}

export async function signCartSummaryToken(
  context: CheckoutTokenContext,
  actor: CartActor,
  snapshot: CheckoutTokenSnapshot,
  nowMilliseconds: number,
): Promise<Readonly<{ token: string; expiresAt: number }>> {
  const issuedAt = numericDate(nowMilliseconds);
  const expiresAt = issuedAt + ttlSeconds(context.securityProfile, SUMMARY_PURPOSE);
  const token = await signToken(
    context,
    SUMMARY_PURPOSE,
    commonClaims(context, actor, snapshot, SUMMARY_PURPOSE),
    issuedAt,
    expiresAt,
  );
  return { token, expiresAt };
}

function plainRecord(value: unknown): value is Record<string, unknown> {
  return value !== null && typeof value === "object" && !Array.isArray(value);
}

function exactKeys(value: Record<string, unknown>, expected: readonly string[]): boolean {
  const keys = Object.keys(value).sort();
  const expectedKeys = [...expected].sort();
  return keys.length === expected.length &&
    keys.every((key, index) => key === expectedKeys[index]);
}

function validMoney(value: unknown): value is number {
  return typeof value === "number" && Number.isSafeInteger(value) && value >= 0;
}

function readTotals(value: unknown): CheckoutTokenTotals | undefined {
  if (!plainRecord(value) || !exactKeys(value, [
    "subtotalMinor", "taxRateBps", "taxMinor", "shippingMinor", "totalMinor", "currency",
  ])) return undefined;
  if (
    !validMoney(value.subtotalMinor) || value.taxRateBps !== 1000 ||
    !validMoney(value.taxMinor) || value.shippingMinor !== 0 ||
    !validMoney(value.totalMinor) || value.currency !== "USD"
  ) return undefined;
  const subtotal = BigInt(value.subtotalMinor);
  const tax = BigInt(value.taxMinor);
  const total = BigInt(value.totalMinor);
  if (tax !== (subtotal + BigInt(5)) / BigInt(10) || total !== subtotal + tax) return undefined;
  return {
    subtotalMinor: value.subtotalMinor,
    taxRateBps: 1000,
    taxMinor: value.taxMinor,
    shippingMinor: 0,
    totalMinor: value.totalMinor,
    currency: "USD",
  };
}

function readSummaryClaims(
  payload: Record<string, unknown>,
  context: CheckoutTokenContext,
  actor: CartActor,
  now: number,
  purpose: TokenPurpose = SUMMARY_PURPOSE,
): VerifiedSummaryToken {
  if (!exactKeys(payload, [
    "v", "purpose", "generation", "actor", "cartId", "cartVersion",
    "contentDigest", "priceDigest", "totals", "eligible", "iss", "aud", "iat", "exp",
    ...(purpose === CONFIRMATION_PURPOSE ? ["idempotencyKey"] : []),
  ])) throw new CheckoutTokenInvalidError();
  const totals = readTotals(payload.totals);
  if (
    payload.v !== TOKEN_VERSION || payload.purpose !== purpose ||
    payload.generation !== context.generationId || payload.eligible !== true ||
    payload.iss !== context.issuer || payload.aud !== context.audience ||
    typeof payload.actor !== "string" || !DIGEST_PATTERN.test(payload.actor) ||
    typeof payload.cartId !== "string" || !IDENTIFIER_PATTERN.test(payload.cartId) ||
    typeof payload.cartVersion !== "number" || !Number.isSafeInteger(payload.cartVersion) ||
    payload.cartVersion < 0 || typeof payload.contentDigest !== "string" ||
    !DIGEST_PATTERN.test(payload.contentDigest) || typeof payload.priceDigest !== "string" ||
    !DIGEST_PATTERN.test(payload.priceDigest) || typeof payload.iat !== "number" ||
    !Number.isSafeInteger(payload.iat) || payload.iat < 0 || payload.iat > now ||
    typeof payload.exp !== "number" ||
    !Number.isSafeInteger(payload.exp) || payload.exp <= payload.iat || totals === undefined
  ) throw new CheckoutTokenInvalidError();
  if (payload.exp <= now) throw new CheckoutTokenExpiredError();

  const expectedActor = actorBinding(context, actor, purpose);
  if (!constantTimeEqual(Buffer.from(payload.actor, "hex"), Buffer.from(expectedActor, "hex"))) {
    throw new CheckoutTokenInvalidError();
  }
  return {
    cartId: payload.cartId,
    cartVersion: payload.cartVersion,
    contentDigest: payload.contentDigest,
    priceDigest: payload.priceDigest,
    totals,
    issuedAt: payload.iat,
    expiresAt: payload.exp,
  };
}

export async function verifyCheckoutConfirmationToken(
  context: CheckoutTokenContext,
  actor: CartActor,
  token: string,
  nowMilliseconds: number,
): Promise<VerifiedSummaryToken & Readonly<{ idempotencyKey: string }>> {
  const now = numericDate(nowMilliseconds);
  try {
    const verified = await jwtVerify(token, signingKey(context, CONFIRMATION_PURPOSE), {
      algorithms: ["HS256"], issuer: context.issuer, audience: context.audience,
      requiredClaims: ["iss", "aud", "iat", "exp"],
      currentDate: new Date(now * 1000), clockTolerance: 0,
    });
    if (verified.protectedHeader.alg !== "HS256" || verified.protectedHeader.typ !== "JWT" ||
        !exactKeys(verified.protectedHeader as Record<string, unknown>, ["alg", "typ"])) {
      throw new CheckoutTokenInvalidError();
    }
    const payload = verified.payload as Record<string, unknown>;
    if (typeof payload.idempotencyKey !== "string" ||
        !/^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/.test(payload.idempotencyKey)) {
      throw new CheckoutTokenInvalidError();
    }
    return { ...readSummaryClaims(payload, context, actor, now, CONFIRMATION_PURPOSE),
      idempotencyKey: payload.idempotencyKey };
  } catch (error) {
    if (error instanceof CheckoutTokenInvalidError || error instanceof CheckoutTokenExpiredError) throw error;
    if (error instanceof errors.JWTExpired) throw new CheckoutTokenExpiredError();
    if (error instanceof errors.JOSEError) throw new CheckoutTokenInvalidError();
    throw new CheckoutTokenInfrastructureError();
  }
}

export async function verifyCartSummaryToken(
  context: CheckoutTokenContext,
  actor: CartActor,
  token: string,
  nowMilliseconds: number,
): Promise<VerifiedSummaryToken> {
  const now = numericDate(nowMilliseconds);
  try {
    const verified = await jwtVerify(token, signingKey(context, SUMMARY_PURPOSE), {
      algorithms: ["HS256"],
      issuer: context.issuer,
      audience: context.audience,
      requiredClaims: ["iss", "aud", "iat", "exp"],
      currentDate: new Date(now * 1000),
      clockTolerance: 0,
    });
    if (
      verified.protectedHeader.alg !== "HS256" || verified.protectedHeader.typ !== "JWT" ||
      !exactKeys(verified.protectedHeader as Record<string, unknown>, ["alg", "typ"])
    ) throw new CheckoutTokenInvalidError();
    return readSummaryClaims(
      verified.payload as Record<string, unknown>,
      context,
      actor,
      now,
    );
  } catch (error) {
    if (error instanceof CheckoutTokenInvalidError || error instanceof CheckoutTokenExpiredError) {
      throw error;
    }
    if (error instanceof errors.JWTExpired) throw new CheckoutTokenExpiredError();
    if (error instanceof errors.JOSEError) throw new CheckoutTokenInvalidError();
    throw new CheckoutTokenInfrastructureError();
  }
}

export async function signCheckoutConfirmationToken(
  context: CheckoutTokenContext,
  actor: CartActor,
  snapshot: CheckoutTokenSnapshot,
  idempotencyKey: string,
  summaryExpiresAt: number,
  nowMilliseconds: number,
): Promise<Readonly<{ token: string; expiresAt: number }>> {
  const issuedAt = numericDate(nowMilliseconds);
  const expiresAt = Math.min(
    issuedAt + ttlSeconds(context.securityProfile, CONFIRMATION_PURPOSE),
    summaryExpiresAt,
  );
  if (expiresAt <= issuedAt) throw new CheckoutTokenExpiredError();
  const claims = {
    ...commonClaims(context, actor, snapshot, CONFIRMATION_PURPOSE),
    idempotencyKey,
  };
  const token = await signToken(
    context,
    CONFIRMATION_PURPOSE,
    claims,
    issuedAt,
    expiresAt,
  );
  return { token, expiresAt };
}

export function tokenExpirationIso(expiresAt: number): string {
  if (!Number.isSafeInteger(expiresAt) || expiresAt < 0) {
    throw new TypeError("A non-negative NumericDate expiration is required.");
  }
  return new Date(expiresAt * 1000).toISOString();
}
