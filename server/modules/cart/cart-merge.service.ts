import "server-only";

import { getDatabase } from "../../database/index.ts";
import type { ReadContext, TransactionContext } from "../../database/repository-context.ts";
import { ApplicationError } from "../../http/application-error.ts";
import { generateSecurityIdentifier } from "../../security/index.ts";
import {
  executeRetryableServiceTransaction,
  executeServiceTransaction,
} from "../../services/service-transaction.ts";
import type { SafeTransactionRetryPolicy } from "../../services/service-transaction.ts";
import { findSession } from "../identity/session.repository.ts";
import { toCart } from "./cart.dto.ts";
import type { Cart, ExpectedCartVersion } from "./cart.dto.ts";
import type {
  CartMergeConflict,
  MergeResult,
  PendingMerge,
  ReduceMergeItem,
  RetryMerge,
} from "./cart-merge.dto.ts";
import {
  validateMergeProductId,
  validateReduceMergeItem,
  validateRetryMerge,
} from "./cart-merge.validation.ts";
import { validateExpectedCartVersion } from "./cart.validation.ts";
import {
  applyCartItems,
  deleteConsumedGuestCart,
  findCart,
  insertCart,
  listCartItems,
} from "./cart.repository.ts";
import type { CartRecord, CurrentCartLine } from "./cart.repository.ts";

export type PendingCartMergeContext = Readonly<{
  sourceCartId: string;
  userId: string;
  sessionId: string;
  guestTokenHash: string;
  expiresAt: number;
}>;

export type CartMergeActor = Readonly<{
  userId: string;
  sessionId: string;
  pending: PendingCartMergeContext | null;
}>;

export type CartMergeAttempt =
  | Readonly<{ kind: "NO_PENDING_SOURCE"; cart: Cart }>
  | Readonly<{ kind: "PENDING"; pending: Extract<PendingMerge, { status: "PENDING" }> }>
  | Readonly<{ kind: "MERGED"; cart: Cart }>;

export type MergeExpectedVersions = Readonly<{
  source: number;
  target: number;
}>;

export type MergeInTransaction = Readonly<{
  actor: CartMergeActor;
  expectedVersions: MergeExpectedVersions | null;
  candidateTargetCartId: string;
  at: number;
}>;

const retryPolicy: SafeTransactionRetryPolicy = {
  safeToRepeat: true,
  delaysMilliseconds: [25, 75],
  retryAfterSeconds: 1,
};

type AuthorizedMerge = Readonly<{
  target: CartRecord | undefined;
  source: CartRecord | undefined;
  sourceHash: string | undefined;
}>;

function authenticationRequired(): ApplicationError {
  return new ApplicationError({
    status: 401,
    code: "AUTHENTICATION_REQUIRED",
    publicDetail: "Authentication is required.",
  });
}

function resourceNotFound(detail: string): ApplicationError {
  return new ApplicationError({
    status: 404,
    code: "RESOURCE_NOT_FOUND",
    publicDetail: detail,
  });
}

function revisionConflict(
  cart: "SOURCE" | "TARGET",
  expectedVersion: number,
  currentVersion: number,
): ApplicationError {
  return new ApplicationError({
    status: 409,
    code: "REVISION_CONFLICT",
    publicDetail: "Cart version does not match the expected version.",
    extensions: { versions: { cart, expectedVersion, currentVersion } },
  });
}

function mergeReductionRequired(
  productId: string,
  currentQuantity: number,
  requestedQuantity: number,
): ApplicationError {
  return new ApplicationError({
    status: 409,
    code: "MERGE_REDUCTION_REQUIRED",
    publicDetail: "A pending merge item can only be reduced or removed.",
    extensions: { conflicts: { productId, currentQuantity, requestedQuantity } },
  });
}

function cartMergeLimitExceeded(conflicts: readonly CartMergeConflict[]): ApplicationError {
  return new ApplicationError({
    status: 409,
    code: "CART_MERGE_LIMIT_EXCEEDED",
    publicDetail: "The cart merge exceeds the per-product quantity limit.",
    extensions: { conflicts },
  });
}

function assertIdentifier(value: unknown): asserts value is string {
  if (
    typeof value !== "string" || value.length < 1 || value.length > 128 ||
    /[^A-Za-z0-9_-]/.test(value)
  ) {
    throw new TypeError("A schema-compatible internal merge identifier is required.");
  }
}

function assertGuestTokenHash(value: unknown): asserts value is string {
  if (typeof value !== "string" || !/^[a-f0-9]{64}$/.test(value)) {
    throw new TypeError("A valid internal pending cart capability hash is required.");
  }
}

function assertTimestamp(value: unknown): asserts value is number {
  if (
    typeof value !== "number" || !Number.isSafeInteger(value) ||
    value < 0 || value > 8_640_000_000_000_000
  ) {
    throw new TypeError("A schema-compatible internal merge timestamp is required.");
  }
}

function assertCartMergeActor(actor: CartMergeActor): void {
  if (
    actor === null || typeof actor !== "object" || Array.isArray(actor) ||
    Reflect.ownKeys(actor).length !== 3
  ) {
    throw new TypeError("A trusted internal cart merge actor is required.");
  }
  assertIdentifier(actor.userId);
  assertIdentifier(actor.sessionId);
  if (actor.pending === null) return;
  if (
    typeof actor.pending !== "object" || Array.isArray(actor.pending) ||
    Reflect.ownKeys(actor.pending).length !== 5
  ) {
    throw new TypeError("A trusted internal pending merge context is required.");
  }
  assertIdentifier(actor.pending.sourceCartId);
  assertIdentifier(actor.pending.userId);
  assertIdentifier(actor.pending.sessionId);
  assertGuestTokenHash(actor.pending.guestTokenHash);
  assertTimestamp(actor.pending.expiresAt);
}

function authorizeCartMerge(
  context: ReadContext,
  actor: CartMergeActor,
  now: number,
): AuthorizedMerge {
  assertCartMergeActor(actor);
  assertTimestamp(now);
  const session = findSession(context, { id: actor.sessionId });
  if (
    session === undefined || session.session.userId !== actor.userId ||
    session.user.id !== actor.userId || session.user.deactivatedAt !== null ||
    session.session.revokedAt !== null || session.session.expiresAt <= now
  ) {
    throw authenticationRequired();
  }

  const target = findCart(context, { userId: actor.userId });
  const pending = actor.pending;
  if (pending === null) return { target, source: undefined, sourceHash: undefined };
  if (
    pending.userId !== actor.userId || pending.sessionId !== actor.sessionId ||
    pending.expiresAt <= now
  ) {
    throw authenticationRequired();
  }

  const source = findCart(context, { id: pending.sourceCartId });
  if (source === undefined) {
    return { target, source: undefined, sourceHash: pending.guestTokenHash };
  }
  if (source.userId !== null || source.guestExpiresAt === null) {
    throw resourceNotFound("Pending cart source not found.");
  }
  const capabilityCart = findCart(context, { guestTokenHash: pending.guestTokenHash });
  if (
    capabilityCart === undefined || capabilityCart.id !== source.id ||
    source.guestExpiresAt <= now || source.guestExpiresAt !== pending.expiresAt
  ) {
    throw authenticationRequired();
  }
  return { target, source, sourceHash: pending.guestTokenHash };
}

function currentVersion(cart: CartRecord | undefined): number {
  return cart?.version ?? 0;
}

function requireExpectedVersion(
  cart: CartRecord | undefined,
  expectedVersion: number,
  side: "SOURCE" | "TARGET",
): void {
  const observed = currentVersion(cart);
  if (observed !== expectedVersion) {
    throw revisionConflict(side, expectedVersion, observed);
  }
}

function lines(context: ReadContext, cart: CartRecord | undefined): readonly CurrentCartLine[] {
  return cart === undefined ? [] : listCartItems(context, cart.id);
}

function mergeConflicts(
  sourceLines: readonly CurrentCartLine[],
  targetLines: readonly CurrentCartLine[],
): readonly CartMergeConflict[] {
  const targetQuantities = new Map(
    targetLines.map((line) => [line.product.id, line.item.quantity]),
  );
  const conflicts: CartMergeConflict[] = [];
  for (const sourceLine of sourceLines) {
    const sourceQuantity = sourceLine.item.quantity;
    const targetQuantity = targetQuantities.get(sourceLine.product.id) ?? 0;
    const combinedQuantity = sourceQuantity + targetQuantity;
    if (combinedQuantity > 100) {
      conflicts.push({
        productId: sourceLine.product.id,
        sourceQuantity,
        targetQuantity,
        combinedQuantity,
        maximumQuantity: 100,
      });
    }
  }
  return conflicts.sort((left, right) => left.productId < right.productId
    ? -1
    : left.productId > right.productId ? 1 : 0);
}

function toPendingMerge(
  context: ReadContext,
  target: CartRecord | undefined,
  source: CartRecord,
): Extract<PendingMerge, { status: "PENDING" }> {
  const sourceLines = lines(context, source);
  const targetLines = lines(context, target);
  return {
    status: "PENDING",
    source: toCart(source, sourceLines),
    target: toCart(target, targetLines),
    conflicts: mergeConflicts(sourceLines, targetLines),
  };
}

function noPendingMerge(
  context: ReadContext,
  target: CartRecord | undefined,
): Extract<PendingMerge, { status: "NONE" }> {
  return {
    status: "NONE",
    source: null,
    target: toCart(target, lines(context, target)),
    conflicts: [],
  };
}

function requirePendingSource(authorized: AuthorizedMerge): CartRecord {
  if (authorized.source === undefined) {
    throw resourceNotFound("Pending cart source not found.");
  }
  return authorized.source;
}

function requireApplied(
  result: ReturnType<typeof applyCartItems>,
  operation: string,
): CartRecord {
  if (result.kind !== "APPLIED") {
    throw new Error(`The ${operation} was not applied after its transactional preconditions passed.`);
  }
  return result.value;
}

export function mergePendingCartInTransaction(
  context: TransactionContext,
  input: MergeInTransaction,
): CartMergeAttempt {
  assertTimestamp(input.at);
  assertIdentifier(input.candidateTargetCartId);
  const authorized = authorizeCartMerge(context, input.actor, input.at);
  const source = authorized.source;
  if (source === undefined || authorized.sourceHash === undefined) {
    return {
      kind: "NO_PENDING_SOURCE",
      cart: toCart(authorized.target, lines(context, authorized.target)),
    };
  }

  if (input.expectedVersions !== null) {
    requireExpectedVersion(source, input.expectedVersions.source, "SOURCE");
    requireExpectedVersion(authorized.target, input.expectedVersions.target, "TARGET");
  }

  const sourceLines = listCartItems(context, source.id);
  const targetLines = lines(context, authorized.target);
  const conflicts = mergeConflicts(sourceLines, targetLines);
  if (conflicts.length > 0) {
    return {
      kind: "PENDING",
      pending: {
        status: "PENDING",
        source: toCart(source, sourceLines),
        target: toCart(authorized.target, targetLines),
        conflicts,
      },
    };
  }

  let target = authorized.target;
  if (sourceLines.length > 0) {
    if (target === undefined) {
      target = insertCart(context, {
        id: input.candidateTargetCartId,
        userId: input.actor.userId,
        at: input.at,
      });
    }
    const targetQuantities = new Map(
      targetLines.map((line) => [line.product.id, line.item.quantity]),
    );
    const updated = requireApplied(applyCartItems(context, {
      id: target.id,
      expectedVersion: target.version,
      content: {
        kind: "EDIT",
        edits: sourceLines.map((line) => ({
          kind: "SET" as const,
          productId: line.product.id,
          quantity: line.item.quantity + (targetQuantities.get(line.product.id) ?? 0),
        })),
      },
      at: Math.max(input.at, target.updatedAt),
    }), "cart merge destination update");
    target = updated;
  }

  const consumed = deleteConsumedGuestCart(context, {
    id: source.id,
    expectedVersion: source.version,
    expectedHash: authorized.sourceHash,
    at: input.at,
  });
  if (consumed.kind !== "DELETED") {
    throw new Error("The pending cart source was not consumed after its transactional preconditions passed.");
  }
  return {
    kind: "MERGED",
    cart: toCart(target, lines(context, target)),
  };
}

export function getPendingCartMerge(actor: CartMergeActor): PendingMerge {
  return executeServiceTransaction(
    getDatabase(),
    { behavior: "deferred" },
    (context) => {
      const authorized = authorizeCartMerge(context, actor, Date.now());
      return authorized.source === undefined
        ? noPendingMerge(context, authorized.target)
        : toPendingMerge(context, authorized.target, authorized.source);
    },
  );
}

export async function reducePendingMergeItem(
  actor: CartMergeActor,
  productId: string,
  input: ReduceMergeItem,
): Promise<PendingMerge> {
  const id = validateMergeProductId(productId);
  const values = validateReduceMergeItem(input);
  return executeRetryableServiceTransaction(
    getDatabase(),
    { behavior: "immediate" },
    retryPolicy,
    (context) => {
      const now = Date.now();
      const authorized = authorizeCartMerge(context, actor, now);
      const source = requirePendingSource(authorized);
      requireExpectedVersion(source, values.expectedVersion, "SOURCE");
      const sourceLines = listCartItems(context, source.id);
      const line = sourceLines.find((entry) => entry.product.id === id);
      if (line === undefined) throw resourceNotFound("Pending cart item not found.");
      if (values.quantity >= line.item.quantity) {
        throw mergeReductionRequired(id, line.item.quantity, values.quantity);
      }
      const content = values.quantity === 0
        ? { kind: "EDIT", edits: [{ kind: "REMOVE", productId: id }] } as const
        : {
            kind: "EDIT",
            edits: [{ kind: "SET", productId: id, quantity: values.quantity }],
          } as const;
      const updated = requireApplied(applyCartItems(context, {
        id: source.id,
        expectedVersion: source.version,
        content,
        at: Math.max(now, source.updatedAt),
      }), "pending cart item reduction");
      return toPendingMerge(context, authorized.target, updated);
    },
  );
}

export async function removePendingMergeItem(
  actor: CartMergeActor,
  productId: string,
  input: ExpectedCartVersion,
): Promise<PendingMerge> {
  const id = validateMergeProductId(productId);
  const values = validateExpectedCartVersion(input);
  return executeRetryableServiceTransaction(
    getDatabase(),
    { behavior: "immediate" },
    retryPolicy,
    (context) => {
      const now = Date.now();
      const authorized = authorizeCartMerge(context, actor, now);
      const source = requirePendingSource(authorized);
      requireExpectedVersion(source, values.expectedVersion, "SOURCE");
      const sourceLines = listCartItems(context, source.id);
      if (!sourceLines.some((line) => line.product.id === id)) {
        throw resourceNotFound("Pending cart item not found.");
      }
      const updated = requireApplied(applyCartItems(context, {
        id: source.id,
        expectedVersion: source.version,
        content: { kind: "EDIT", edits: [{ kind: "REMOVE", productId: id }] },
        at: Math.max(now, source.updatedAt),
      }), "pending cart item removal");
      return toPendingMerge(context, authorized.target, updated);
    },
  );
}

export async function clearPendingMergeItems(
  actor: CartMergeActor,
  input: ExpectedCartVersion,
): Promise<PendingMerge> {
  const values = validateExpectedCartVersion(input);
  return executeRetryableServiceTransaction(
    getDatabase(),
    { behavior: "immediate" },
    retryPolicy,
    (context) => {
      const now = Date.now();
      const authorized = authorizeCartMerge(context, actor, now);
      const source = requirePendingSource(authorized);
      requireExpectedVersion(source, values.expectedVersion, "SOURCE");
      const result = applyCartItems(context, {
        id: source.id,
        expectedVersion: source.version,
        content: { kind: "CLEAR" },
        at: Math.max(now, source.updatedAt),
      });
      if (result.kind === "NOT_APPLIED") {
        throw new Error("The pending cart clear preconditions changed inside the transaction.");
      }
      return toPendingMerge(context, authorized.target, result.value);
    },
  );
}

export async function retryCartMerge(
  actor: CartMergeActor,
  input: RetryMerge,
): Promise<MergeResult> {
  const values = validateRetryMerge(input);
  const candidateTargetCartId = generateSecurityIdentifier();
  return executeRetryableServiceTransaction(
    getDatabase(),
    { behavior: "immediate" },
    retryPolicy,
    (context) => {
      const attempt = mergePendingCartInTransaction(context, {
        actor,
        expectedVersions: {
          source: values.expectedSourceVersion,
          target: values.expectedTargetVersion,
        },
        candidateTargetCartId,
        at: Date.now(),
      });
      if (attempt.kind === "PENDING") {
        throw cartMergeLimitExceeded(attempt.pending.conflicts);
      }
      return attempt.kind === "NO_PENDING_SOURCE"
        ? { status: "NO_PENDING_SOURCE", cart: attempt.cart }
        : { status: "MERGED", cart: attempt.cart };
    },
  );
}
