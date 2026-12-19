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
import { findProductById } from "../catalog/product.repository.ts";
import { findUser } from "../users/user.repository.ts";
import { toCart } from "./cart.dto.ts";
import type {
  AddCartItem,
  Cart,
  ExpectedCartVersion,
  SetCartItemQuantity,
} from "./cart.dto.ts";
import {
  applyCartItems,
  findCart,
  insertCart,
  listCartItems,
} from "./cart.repository.ts";
import type { CartRecord, CurrentCartLine } from "./cart.repository.ts";
import {
  validateAddCartItem,
  validateCartProductId,
  validateExpectedCartVersion,
  validateSetCartItemQuantity,
} from "./cart.validation.ts";
import { findSession } from "../identity/session.repository.ts";

export type CartActor =
  | Readonly<{ kind: "ACCOUNT"; userId: string; sessionId: string }>
  | Readonly<{
    kind: "GUEST";
    guestTokenHash: string;
    // Expiration of this cart capability, not the general guest identity.
    expiresAt: number;
  }>;

const retryPolicy: SafeTransactionRetryPolicy = {
  safeToRepeat: true,
  delaysMilliseconds: [25, 75],
  retryAfterSeconds: 1,
};

function authenticationRequired(actorKind: CartActor["kind"]): ApplicationError {
  return new ApplicationError({
    status: 401,
    code: "AUTHENTICATION_REQUIRED",
    publicDetail: "Authentication is required.",
    headers: {
      "WWW-Authenticate": actorKind === "ACCOUNT"
        ? 'ShopHubSession realm="ShopHub"'
        : 'ShopHubGuest realm="ShopHub"',
    },
  });
}

function resourceNotFound(detail: string): ApplicationError {
  return new ApplicationError({
    status: 404,
    code: "RESOURCE_NOT_FOUND",
    publicDetail: detail,
  });
}

function revisionConflict(expectedVersion: number, currentVersion: number): ApplicationError {
  return new ApplicationError({
    status: 409,
    code: "REVISION_CONFLICT",
    publicDetail: "Cart version does not match the expected version.",
    extensions: { versions: { expectedVersion, currentVersion } },
  });
}

function productArchived(): ApplicationError {
  return new ApplicationError({
    status: 409,
    code: "PRODUCT_ARCHIVED",
    publicDetail: "Archived products cannot be added to the cart.",
  });
}

function categoryArchived(): ApplicationError {
  return new ApplicationError({
    status: 409,
    code: "CATEGORY_ARCHIVED",
    publicDetail: "Products in an archived category cannot be added to the cart.",
  });
}

function quantityLimitExceeded(productId: string, requestedQuantity: number): ApplicationError {
  return new ApplicationError({
    status: 409,
    code: "CART_QUANTITY_LIMIT_EXCEEDED",
    publicDetail: "Requested cart quantity exceeds the per-product limit.",
    extensions: {
      conflicts: { productId, requestedQuantity, maximumQuantity: 100 },
    },
  });
}

function stockInsufficient(
  productId: string,
  requestedQuantity: number,
  availableQuantity: number,
): ApplicationError {
  return new ApplicationError({
    status: 409,
    code: "STOCK_INSUFFICIENT",
    publicDetail: "Requested cart quantity exceeds current stock.",
    extensions: {
      conflicts: { productId, requestedQuantity, availableQuantity },
    },
  });
}

function assertIdentifier(value: unknown): asserts value is string {
  if (
    typeof value !== "string" || value.length < 1 || value.length > 128 ||
    /[^A-Za-z0-9_-]/.test(value)
  ) {
    throw new TypeError("A schema-compatible internal actor identifier is required.");
  }
}

function assertGuestTokenHash(value: unknown): asserts value is string {
  if (typeof value !== "string" || !/^[a-f0-9]{64}$/.test(value)) {
    throw new TypeError("A valid internal guest cart capability hash is required.");
  }
}

function assertTimestamp(value: unknown): asserts value is number {
  if (
    typeof value !== "number" || !Number.isSafeInteger(value) ||
    value < 0 || value > 8_640_000_000_000_000
  ) {
    throw new TypeError("A schema-compatible internal actor timestamp is required.");
  }
}

function assertCartActor(actor: CartActor): void {
  if (actor === null || typeof actor !== "object" || Array.isArray(actor)) {
    throw new TypeError("A trusted internal cart actor is required.");
  }
  if (actor.kind === "ACCOUNT") {
    if (Reflect.ownKeys(actor).length !== 3) {
      throw new TypeError("An account cart actor requires exactly kind, userId and sessionId.");
    }
    assertIdentifier(actor.userId);
    assertIdentifier(actor.sessionId);
    return;
  }
  if (actor.kind === "GUEST") {
    if (Reflect.ownKeys(actor).length !== 3) {
      throw new TypeError("A guest cart actor requires exactly kind, guestTokenHash and expiresAt.");
    }
    assertGuestTokenHash(actor.guestTokenHash);
    assertTimestamp(actor.expiresAt);
    return;
  }
  throw new TypeError("An allowed trusted internal cart actor kind is required.");
}

export function authorizeCartActor(
  context: ReadContext,
  actor: CartActor,
  now: number,
): CartRecord | undefined {
  assertCartActor(actor);
  assertTimestamp(now);
  if (actor.kind === "ACCOUNT") {
    const session = findSession(context, { id: actor.sessionId });
    if (
      session === undefined || session.user.id !== actor.userId ||
      session.user.deactivatedAt !== null || session.session.revokedAt !== null ||
      session.session.expiresAt <= now
    ) throw authenticationRequired(actor.kind);
    const user = findUser(context, { id: actor.userId });
    if (user === undefined || user.deactivatedAt !== null) throw authenticationRequired(actor.kind);
    return findCart(context, { userId: actor.userId });
  }

  if (actor.expiresAt <= now) throw authenticationRequired(actor.kind);
  const cart = findCart(context, { guestTokenHash: actor.guestTokenHash });
  if (cart === undefined) throw authenticationRequired(actor.kind);
  if (cart !== undefined && (
    cart.userId !== null || cart.guestExpiresAt === null ||
    cart.guestExpiresAt <= now || cart.guestExpiresAt !== actor.expiresAt
  )) {
    throw authenticationRequired(actor.kind);
  }
  return cart;
}

function requireExpectedVersion(
  cart: CartRecord | undefined,
  expectedVersion: number,
): void {
  const currentVersion = cart?.version ?? 0;
  if (currentVersion !== expectedVersion) {
    throw revisionConflict(expectedVersion, currentVersion);
  }
}

function cartTimestamp(cart: CartRecord | undefined): number {
  const now = Date.now();
  return cart === undefined ? now : Math.max(now, cart.updatedAt);
}

function currentCartLines(
  context: ReadContext,
  cart: CartRecord | undefined,
): readonly CurrentCartLine[] {
  return cart === undefined ? [] : listCartItems(context, cart.id);
}

function createCart(
  context: TransactionContext,
  actor: CartActor,
  id: string,
  at: number,
): CartRecord {
  if (actor.kind !== "ACCOUNT") throw authenticationRequired(actor.kind);
  return insertCart(context, { id, userId: actor.userId, at });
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

export function getCart(actor: CartActor): Cart {
  return executeServiceTransaction(
    getDatabase(),
    { behavior: "deferred" },
    (context) => {
      const cart = authorizeCartActor(context, actor, Date.now());
      return toCart(cart, currentCartLines(context, cart));
    },
  );
}

export async function addCartItem(
  actor: CartActor,
  input: AddCartItem,
): Promise<Cart> {
  const values = validateAddCartItem(input);
  const candidateCartId = generateSecurityIdentifier();
  return executeRetryableServiceTransaction(
    getDatabase(),
    { behavior: "immediate" },
    retryPolicy,
    (context) => {
      const now = Date.now();
      let cart = authorizeCartActor(context, actor, now);
      requireExpectedVersion(cart, values.expectedVersion);
      const product = findProductById(context, values.productId);
      if (product === undefined) throw resourceNotFound("Product not found.");
      if (product.archivedAt !== null) throw productArchived();
      if (product.category.archivedAt !== null) throw categoryArchived();

      const lines = currentCartLines(context, cart);
      const currentQuantity = lines.find(
        (line) => line.product.id === values.productId,
      )?.item.quantity ?? 0;
      const requestedQuantity = currentQuantity + values.quantity;
      if (requestedQuantity > 100) {
        throw quantityLimitExceeded(values.productId, requestedQuantity);
      }
      if (requestedQuantity > product.stockQuantity) {
        throw stockInsufficient(values.productId, requestedQuantity, product.stockQuantity);
      }

      const at = cart === undefined ? now : Math.max(now, cart.updatedAt);
      if (cart === undefined) cart = createCart(context, actor, candidateCartId, at);
      const updated = requireApplied(applyCartItems(context, {
        id: cart.id,
        expectedVersion: values.expectedVersion,
        content: {
          kind: "EDIT",
          edits: [{ kind: "SET", productId: values.productId, quantity: requestedQuantity }],
        },
        at,
      }), "cart item addition");
      return toCart(updated, listCartItems(context, updated.id));
    },
  );
}

export async function setCartItemQuantity(
  actor: CartActor,
  productId: string,
  input: SetCartItemQuantity,
): Promise<Cart> {
  const id = validateCartProductId(productId);
  const values = validateSetCartItemQuantity(input);
  return executeRetryableServiceTransaction(
    getDatabase(),
    { behavior: "immediate" },
    retryPolicy,
    (context) => {
      const cart = authorizeCartActor(context, actor, Date.now());
      requireExpectedVersion(cart, values.expectedVersion);
      if (cart === undefined) throw resourceNotFound("Cart item not found.");
      const lines = listCartItems(context, cart.id);
      const line = lines.find((entry) => entry.product.id === id);
      if (line === undefined) throw resourceNotFound("Cart item not found.");
      if (values.quantity === line.item.quantity) return toCart(cart, lines);

      if (values.quantity > line.item.quantity) {
        if (line.product.archivedAt !== null) throw productArchived();
        if (line.category.archivedAt !== null) throw categoryArchived();
        if (values.quantity > line.product.stockQuantity) {
          throw stockInsufficient(id, values.quantity, line.product.stockQuantity);
        }
      }

      const content = values.quantity === 0
        ? { kind: "EDIT", edits: [{ kind: "REMOVE", productId: id }] } as const
        : {
          kind: "EDIT",
          edits: [{ kind: "SET", productId: id, quantity: values.quantity }],
        } as const;
      const updated = requireApplied(applyCartItems(context, {
        id: cart.id,
        expectedVersion: values.expectedVersion,
        content,
        at: cartTimestamp(cart),
      }), "cart item quantity change");
      return toCart(updated, listCartItems(context, updated.id));
    },
  );
}

export async function removeCartItem(
  actor: CartActor,
  productId: string,
  input: ExpectedCartVersion,
): Promise<Cart> {
  const id = validateCartProductId(productId);
  const values = validateExpectedCartVersion(input);
  return executeRetryableServiceTransaction(
    getDatabase(),
    { behavior: "immediate" },
    retryPolicy,
    (context) => {
      const cart = authorizeCartActor(context, actor, Date.now());
      requireExpectedVersion(cart, values.expectedVersion);
      if (cart === undefined) throw resourceNotFound("Cart item not found.");
      const lines = listCartItems(context, cart.id);
      if (!lines.some((line) => line.product.id === id)) {
        throw resourceNotFound("Cart item not found.");
      }
      const updated = requireApplied(applyCartItems(context, {
        id: cart.id,
        expectedVersion: values.expectedVersion,
        content: { kind: "EDIT", edits: [{ kind: "REMOVE", productId: id }] },
        at: cartTimestamp(cart),
      }), "cart item removal");
      return toCart(updated, listCartItems(context, updated.id));
    },
  );
}

export async function clearCart(
  actor: CartActor,
  input: ExpectedCartVersion,
): Promise<Cart> {
  const values = validateExpectedCartVersion(input);
  return executeRetryableServiceTransaction(
    getDatabase(),
    { behavior: "immediate" },
    retryPolicy,
    (context) => {
      const cart = authorizeCartActor(context, actor, Date.now());
      requireExpectedVersion(cart, values.expectedVersion);
      if (cart === undefined) return toCart(undefined);
      const result = applyCartItems(context, {
        id: cart.id,
        expectedVersion: values.expectedVersion,
        content: { kind: "CLEAR" },
        at: cartTimestamp(cart),
      });
      if (result.kind === "NOT_APPLIED") {
        throw new Error("The cart clear preconditions changed inside the transaction.");
      }
      return toCart(result.value, listCartItems(context, result.value.id));
    },
  );
}
