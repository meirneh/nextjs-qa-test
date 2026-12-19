import "server-only";

import { Buffer } from "node:buffer";
import { createHash } from "node:crypto";
import { getRuntimeConfig } from "../../config/index.ts";
import { getDatabase } from "../../database/index.ts";
import { createRepositoryReadContext } from "../../database/repository-context.ts";
import type { ReadContext } from "../../database/repository-context.ts";
import { ApplicationError } from "../../http/application-error.ts";
import {
  constantTimeEqual,
  deriveStableKey,
  generateSecurityIdentifier,
  getSecurityTtlMilliseconds,
  hmacSha256,
  systemSecurityClock,
} from "../../security/index.ts";
import { CheckoutTokenExpiredError, CheckoutTokenInfrastructureError, CheckoutTokenInvalidError, createCartContentDigest, createPriceDigest, loadCheckoutTokenContext, verifyCheckoutConfirmationToken } from "../../security/checkout-tokens.ts";
import { classifyPersistenceError } from "../../services/persistence-errors.ts";
import { executeRetryableServiceTransaction } from "../../services/service-transaction.ts";
import { calculateCartTotals } from "../cart/cart-totals.ts";
import { applyCartItems, listCartItems } from "../cart/cart.repository.ts";
import { authorizeCartActor } from "../cart/cart.service.ts";
import type { CartActor } from "../cart/cart.service.ts";
import { adjustProductStock, findProductById } from "../catalog/product.repository.ts";
import { findSession } from "../identity/session.repository.ts";
import { findCheckoutByKey, getReturnableQuantities, insertOrder, insertOrderItems, insertPayment } from "./order.repository.ts";
import type { CheckoutRecord } from "./order.repository.ts";
import type { CheckoutRequest, CheckoutResult } from "./checkout.dto.ts";
import { validateCheckoutKey, validateCheckoutRequest } from "./checkout.validation.ts";

// Credentials are resolved by the future security boundary, never from request data.
export type CheckoutActorContext = Readonly<{
  session: Readonly<{ kind: "ABSENT" }> | Readonly<{ kind: "INVALID" }> |
    Readonly<{ kind: "VALID"; sessionId: string; userId: string }>;
  guest: Readonly<{ kind: "ABSENT" | "INVALID" }> |
    Readonly<{ kind: "VALID"; guestId: string; expiresAt: number; cartActor?: Extract<CartActor, { kind: "GUEST" }> }>;
}>;

const retryPolicy = { safeToRepeat: true, delaysMilliseconds: [25, 75], retryAfterSeconds: 1 } as const;

function failure(status: 401 | 404 | 409 | 503, code: string, publicDetail: string): ApplicationError {
  return new ApplicationError({ status, code, publicDetail });
}
function unauthenticated(): ApplicationError { return failure(401, "AUTHENTICATION_REQUIRED", "Authentication is required."); }
function notFound(): ApplicationError { return failure(404, "RESOURCE_NOT_FOUND", "Checkout not found."); }
function conflict(code: string, detail: string): ApplicationError { return failure(409, code, detail); }

function checkSession(context: ReadContext, actor: CheckoutActorContext, now: number): void {
  if (actor.session.kind === "INVALID") throw unauthenticated();
  if (actor.session.kind === "VALID") {
    const found = findSession(context, { id: actor.session.sessionId });
    if (found === undefined || found.user.id !== actor.session.userId || found.user.deactivatedAt !== null ||
        found.session.revokedAt !== null || found.session.expiresAt <= now) throw unauthenticated();
  }
}

function subjectHash(subject: string): string {
  const key = deriveStableKey(getRuntimeConfig().authMasterKey, "shophub/checkout-subject/v1");
  return hmacSha256(key, Buffer.from(subject, "utf8")).toString("hex");
}
function sameHash(left: string, right: string): boolean {
  return /^[a-f0-9]{64}$/.test(left) && /^[a-f0-9]{64}$/.test(right) &&
    constantTimeEqual(Buffer.from(left, "hex"), Buffer.from(right, "hex"));
}
function fingerprint(values: CheckoutRequest): string {
  return createHash("sha256").update(JSON.stringify([
    values.confirmationToken, values.customer.firstName, values.customer.lastName,
    values.customer.email, values.customer.phone, values.shipping.address, values.shipping.city,
    values.shipping.state, values.shipping.zipCode, values.payment.scenario,
  ])).digest("hex");
}

function result(record: CheckoutRecord): CheckoutResult {
  const payment = record.originalPayment;
  if (payment === undefined || payment.currency !== "USD" ||
      (payment.result !== "APPROVED" && payment.result !== "REJECTED") || record.currency !== "USD" ||
      record.taxRateBps !== 1000 || record.shippingMinor !== 0) throw new Error("Inconsistent persisted checkout outcome.");
  return {
    orderId: record.id, orderNumber: record.orderNumber,
    status: payment.result === "APPROVED" ? "CONFIRMED" : "PAYMENT_FAILED",
    createdAt: new Date(record.createdAt).toISOString(),
    totals: { subtotalMinor: record.subtotalMinor, taxRateBps: 1000, taxMinor: record.taxMinor,
      shippingMinor: 0, totalMinor: record.totalMinor, currency: "USD" },
    payment: { reference: payment.simulationReference, result: payment.result, amountMinor: payment.amountMinor,
      currency: "USD", rejectionCode: payment.rejectionCode, processedAt: new Date(payment.processedAt).toISOString() },
  };
}

type SubjectHashes = Readonly<{ account: string | undefined; guest: string | undefined }>;

export type CheckoutGuestOrderAccess = Readonly<{
  orderId: string;
  guestId: string;
  guestAccessExpiresAt: number;
  guestIdentityExpiresAt: number;
}>;

function replayGuestOrderAccess(
  record: CheckoutRecord,
  actor: CheckoutActorContext,
  now: number,
): CheckoutGuestOrderAccess | undefined {
  if (
    record.userId !== null ||
    record.guestAccessExpiresAt === null ||
    record.guestAccessExpiresAt <= now ||
    actor.guest.kind !== "VALID" ||
    actor.guest.expiresAt <= now
  ) return undefined;
  return {
    orderId: record.id,
    guestId: actor.guest.guestId,
    guestAccessExpiresAt: record.guestAccessExpiresAt,
    guestIdentityExpiresAt: actor.guest.expiresAt,
  };
}

function replay(context: ReadContext, record: CheckoutRecord, actor: CheckoutActorContext, hashes: SubjectHashes, hash: string, now: number): CheckoutResult {
  checkSession(context, actor, now);
  let subject: string | undefined;
  if (record.userId !== null) {
    if (actor.session.kind !== "VALID") throw unauthenticated();
    subject = hashes.account;
  } else {
    if (actor.guest.kind !== "VALID" || actor.guest.expiresAt <= now) {
      if (actor.session.kind === "VALID") throw notFound();
      throw unauthenticated();
    }
    subject = hashes.guest;
  }
  if (subject === undefined || !sameHash(record.checkoutSubjectHash, subject)) throw notFound();
  if (!sameHash(record.checkoutRequestHash, hash)) throw conflict("IDEMPOTENCY_KEY_REUSED", "The idempotency key was used for a different request.");
  return result(record);
}

function newActor(context: ReadContext, actor: CheckoutActorContext, now: number): Readonly<{ cartActor: CartActor; subject: string; userId: string | null }> {
  checkSession(context, actor, now);
  if (actor.session.kind === "VALID") return { cartActor: { kind: "ACCOUNT", userId: actor.session.userId, sessionId: actor.session.sessionId }, subject: `v1:account:${actor.session.userId}`, userId: actor.session.userId };
  if (actor.guest.kind !== "VALID" || actor.guest.expiresAt <= now || actor.guest.cartActor === undefined) throw unauthenticated();
  if (!/^[A-Za-z0-9_-]{1,128}$/.test(actor.guest.guestId)) throw unauthenticated();
  return { cartActor: actor.guest.cartActor, subject: `v1:guest:${actor.guest.guestId}`, userId: null };
}

export async function checkout(actor: CheckoutActorContext, input: unknown, keyInput: unknown): Promise<Readonly<{
  result: CheckoutResult;
  replayed: boolean;
  guestOrderAccess?: CheckoutGuestOrderAccess;
}>> {
  const values = validateCheckoutRequest(input);
  const key = validateCheckoutKey(keyInput);
  const hash = fingerprint(values);
  const hashes: SubjectHashes = {
    account: actor.session.kind === "VALID" ? subjectHash(`v1:account:${actor.session.userId}`) : undefined,
    guest: actor.guest.kind === "VALID" ? subjectHash(`v1:guest:${actor.guest.guestId}`) : undefined,
  };
  const database = getDatabase();
  const read = () => createRepositoryReadContext(database);
  const existing = findCheckoutByKey(read(), key);
  if (existing !== undefined) {
    const now = systemSecurityClock.now();
    return { result: replay(read(), existing, actor, hashes, hash, now), replayed: true, guestOrderAccess: replayGuestOrderAccess(existing, actor, now) };
  }
  const selected = newActor(read(), actor, systemSecurityClock.now());
  let security: ReturnType<typeof loadCheckoutTokenContext>;
  let verified: Awaited<ReturnType<typeof verifyCheckoutConfirmationToken>>;
  try {
    security = loadCheckoutTokenContext();
    verified = await verifyCheckoutConfirmationToken(security, selected.cartActor, values.confirmationToken, systemSecurityClock.now());
  } catch (error) {
    const raced = findCheckoutByKey(read(), key);
    if (raced !== undefined) {
      const now = systemSecurityClock.now();
      return { result: replay(read(), raced, actor, hashes, hash, now), replayed: true, guestOrderAccess: replayGuestOrderAccess(raced, actor, now) };
    }
    if (error instanceof CheckoutTokenExpiredError) throw conflict("CONFIRMATION_EXPIRED", "The checkout confirmation has expired.");
    if (error instanceof CheckoutTokenInvalidError) throw conflict("CONFIRMATION_STALE", "The checkout confirmation is invalid or stale.");
    if (error instanceof CheckoutTokenInfrastructureError) throw failure(503, "SERVICE_UNAVAILABLE", "Checkout security is temporarily unavailable.");
    throw error;
  }
  const subject = subjectHash(selected.subject);
  const id = generateSecurityIdentifier();
  const orderNumber = generateSecurityIdentifier();
  const reference = generateSecurityIdentifier();
  let insertingOrder = false;
  try {
    return await executeRetryableServiceTransaction(database, { behavior: "immediate" }, retryPolicy, (context) => {
      insertingOrder = false;
      const now = systemSecurityClock.now();
      const previous = findCheckoutByKey(context, key);
      if (previous !== undefined) return { result: replay(context, previous, actor, hashes, hash, now), replayed: true, guestOrderAccess: replayGuestOrderAccess(previous, actor, now) };
      const currentActor = newActor(context, actor, now);
      if (currentActor.subject !== selected.subject) throw unauthenticated();
      if (verified.expiresAt * 1000 <= now) throw conflict("CONFIRMATION_EXPIRED", "The checkout confirmation has expired.");
      if (verified.idempotencyKey !== key) throw conflict("CONFIRMATION_KEY_MISMATCH", "The confirmation is bound to a different idempotency key.");
      const cart = authorizeCartActor(context, currentActor.cartActor, now);
      const lines = cart === undefined ? [] : listCartItems(context, cart.id);
      if (cart === undefined || lines.length === 0) throw conflict("CART_EMPTY", "The cart is empty.");
      const totals = calculateCartTotals(lines.map((line) => ({ priceMinor: line.product.priceMinor, quantity: line.item.quantity, currency: line.product.currency })));
      if (totals === null) throw conflict("MONEY_LIMIT_EXCEEDED", "The cart monetary total exceeds the supported limit.");
      const tokenLines = lines.map((line) => ({ productId: line.product.id, quantity: line.item.quantity, priceMinor: line.product.priceMinor, currency: line.product.currency }));
      if (cart.id !== verified.cartId || cart.version !== verified.cartVersion || createCartContentDigest(tokenLines) !== verified.contentDigest) throw conflict("CONFIRMATION_STALE", "The cart no longer matches the confirmation.");
      if (createPriceDigest(tokenLines) !== verified.priceDigest) throw conflict("PRICE_CHANGED", "A cart item price has changed.");
      if (JSON.stringify(totals) !== JSON.stringify(verified.totals)) throw conflict("CONFIRMATION_STALE", "The cart totals no longer match the confirmation.");
      const returnables = getReturnableQuantities(context, lines.map((line) => line.product.id));
      for (const line of lines) {
        if (line.product.archivedAt !== null) throw conflict("PRODUCT_ARCHIVED", "The cart contains an archived product.");
        if (line.category.archivedAt !== null) throw conflict("CATEGORY_ARCHIVED", "The cart contains a product in an archived category.");
        if (line.item.quantity > line.product.stockQuantity) throw conflict("STOCK_INSUFFICIENT", "The cart contains a quantity that exceeds current stock.");
        if (line.product.stockQuantity + (returnables.get(line.product.id) ?? 0) > 10000) throw new Error("Inventory capacity is inconsistent.");
      }
      const approved = values.payment.scenario === "APPROVED";
      const guestAccessExpiresAt = currentActor.userId === null
        ? now + getSecurityTtlMilliseconds(security.securityProfile, "guest-order-read")
        : null;
      insertingOrder = true;
      insertOrder(context, { id, orderNumber, userId: currentActor.userId, guestAccessExpiresAt, status: approved ? "CONFIRMED" : "PAYMENT_FAILED", checkoutKey: key, checkoutSubjectHash: subject, checkoutRequestHash: hash, checkoutCartIdSnapshot: cart.id, checkoutCartVersion: cart.version,
        customerFirstName: values.customer.firstName, customerLastName: values.customer.lastName, customerEmail: values.customer.email, customerPhone: values.customer.phone,
        shippingAddressLine: values.shipping.address, shippingCity: values.shipping.city, shippingState: values.shipping.state, shippingPostalCode: values.shipping.zipCode,
        currency: "USD", subtotalMinor: totals.subtotalMinor, taxRateBps: 1000, taxMinor: totals.taxMinor, shippingMinor: 0, totalMinor: totals.totalMinor, createdAt: now } as Parameters<typeof insertOrder>[1]);
      insertingOrder = false;
      insertOrderItems(context, id, lines.map((line) => ({ productId: line.product.id, productNameSnapshot: line.product.name, categoryNameSnapshot: line.category.name, quantity: line.item.quantity, unitPriceMinor: line.product.priceMinor, lineTotalMinor: line.product.priceMinor * line.item.quantity })));
      insertPayment(context, { orderId: id, simulationReference: reference, result: approved ? "APPROVED" : "REJECTED", rejectionCode: approved ? null : "SIMULATED_REJECTION", amountMinor: totals.totalMinor, currency: "USD", processedAt: now } as Parameters<typeof insertPayment>[1]);
      if (approved) {
        for (const line of lines) {
          const product = findProductById(context, line.product.id);
          if (product === undefined) throw new Error("Cart product disappeared during checkout.");
          const changed = adjustProductStock(context, { id: product.id, expectedVersion: product.version, delta: -line.item.quantity, at: Math.max(now, product.updatedAt) });
          if (changed.kind !== "APPLIED") throw new Error("Checkout stock update was not applied.");
        }
        const cleared = applyCartItems(context, { id: cart.id, expectedVersion: cart.version, content: { kind: "CLEAR" }, at: Math.max(now, cart.updatedAt) });
        if (cleared.kind !== "APPLIED") throw new Error("Checkout cart clear was not applied.");
      }
      const persisted = findCheckoutByKey(context, key);
      if (persisted === undefined) throw new Error("Checkout record is missing after insertion.");
      return {
        result: result(persisted),
        replayed: false,
        guestOrderAccess: currentActor.userId === null && actor.guest.kind === "VALID" && persisted.guestAccessExpiresAt !== null
          ? {
              orderId: persisted.id,
              guestId: actor.guest.guestId,
              guestAccessExpiresAt: persisted.guestAccessExpiresAt,
              guestIdentityExpiresAt: actor.guest.expiresAt,
            }
          : undefined,
      };
    });
  } catch (error) {
    const classification = classifyPersistenceError(error);
    if (insertingOrder && classification.kind === "SQLITE_CONSTRAINT" && classification.code === "SQLITE_CONSTRAINT_UNIQUE") {
      const raced = findCheckoutByKey(read(), key);
      if (raced !== undefined) {
        const now = systemSecurityClock.now();
        return { result: replay(read(), raced, actor, hashes, hash, now), replayed: true, guestOrderAccess: replayGuestOrderAccess(raced, actor, now) };
      }
    }
    throw error;
  }
}
