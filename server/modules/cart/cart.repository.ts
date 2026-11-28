import "server-only";

import { and, eq, gt, gte, isNull } from "drizzle-orm";
import type { SQL } from "drizzle-orm";

import { withReadExecutor, withWriteExecutor } from "../../database/repository-context.ts";
import type { ReadContext, TransactionContext } from "../../database/repository-context.ts";
import type { ConditionalDelete, ConditionalWrite, VersionedTarget } from "../../database/repository-types.ts";
import { cartItems } from "../../database/schema/cart-items.ts";
import { carts } from "../../database/schema/carts.ts";
import { categories } from "../../database/schema/categories.ts";
import { products } from "../../database/schema/products.ts";

type Cart = typeof carts.$inferSelect;
type CI = typeof cartItems.$inferSelect;
type P = typeof products.$inferSelect;
type C = typeof categories.$inferSelect;

type CategoryReference = Readonly<Pick<C, "id" | "name" | "archivedAt">>;

export type CartRecord = Readonly<Omit<Cart, "guestTokenHash">>;

export type CurrentCartLine = Readonly<{
  item: CI;
  product: Pick<
    P,
    "id" | "name" | "imageUrl" | "priceMinor" | "currency" |
    "stockQuantity" | "version" | "archivedAt"
  >;
  category: CategoryReference;
}>;

export type CartKey =
  | Readonly<{ id: string }>
  | Readonly<{ userId: string }>
  | Readonly<{ guestTokenHash: string }>;

export type NewCart = Readonly<{ id: string; at: number } & (
  | { userId: string }
  | { guestTokenHash: string; guestExpiresAt: number }
)>;

export type CartLineEdit =
  | Readonly<{ kind: "SET"; productId: string; quantity: number }>
  | Readonly<{ kind: "REMOVE"; productId: string }>;

export type CartContentChange =
  | Readonly<{ kind: "CLEAR" }>
  | Readonly<{ kind: "EDIT"; edits: readonly CartLineEdit[] }>;

export type ApplyCartItems = Readonly<VersionedTarget & {
  content: CartContentChange;
  at: number;
}>;

export type RotateGuestCapability = Readonly<VersionedTarget & {
  expectedHash: string;
  replacementHash: string;
  expiresAt: number;
  at: number;
}>;

export type ConsumeGuestCart = Readonly<VersionedTarget & {
  expectedHash: string;
  at: number;
}>;

const cartFields = {
  id: carts.id,
  userId: carts.userId,
  guestExpiresAt: carts.guestExpiresAt,
  version: carts.version,
  createdAt: carts.createdAt,
  updatedAt: carts.updatedAt,
};

const cartLineFields = {
  item: {
    cartId: cartItems.cartId,
    productId: cartItems.productId,
    quantity: cartItems.quantity,
    updatedAt: cartItems.updatedAt,
  },
  product: {
    id: products.id,
    name: products.name,
    imageUrl: products.imageUrl,
    priceMinor: products.priceMinor,
    currency: products.currency,
    stockQuantity: products.stockQuantity,
    version: products.version,
    archivedAt: products.archivedAt,
  },
  category: {
    id: categories.id,
    name: categories.name,
    archivedAt: categories.archivedAt,
  },
};

function assertIdentifier(id: string): void {
  if (
    typeof id !== "string" || id.length < 1 || id.length > 128 ||
    /[^a-zA-Z0-9_-]/.test(id)
  ) {
    throw new TypeError("A schema-compatible cart, user or product identifier is required.");
  }
}

function assertGuestTokenHash(guestTokenHash: string): void {
  if (
    typeof guestTokenHash !== "string" || guestTokenHash.length !== 64 ||
    !/^[a-f0-9]{64}$/.test(guestTokenHash)
  ) {
    throw new TypeError("A lowercase hexadecimal guest token hash is required.");
  }
}

export function findCart(
  ctx: ReadContext,
  key: CartKey,
): CartRecord | undefined {
  return withReadExecutor(ctx, (executor) => {
    if (
      key === null || typeof key !== "object" || Array.isArray(key) ||
      Reflect.ownKeys(key).length !== 1
    ) {
      throw new TypeError("Exactly one cart lookup key is required.");
    }

    let predicate: SQL;
    if (Object.hasOwn(key, "id") && "id" in key) {
      assertIdentifier(key.id);
      predicate = eq(carts.id, key.id);
    } else if (Object.hasOwn(key, "userId") && "userId" in key) {
      assertIdentifier(key.userId);
      predicate = eq(carts.userId, key.userId);
    } else if (Object.hasOwn(key, "guestTokenHash") && "guestTokenHash" in key) {
      assertGuestTokenHash(key.guestTokenHash);
      predicate = eq(carts.guestTokenHash, key.guestTokenHash);
    } else {
      throw new TypeError("A cart id, userId or guestTokenHash lookup is required.");
    }

    return executor.select(cartFields).from(carts).where(predicate).get();
  });
}

export function listCartItems(
  ctx: ReadContext,
  cartId: string,
): readonly CurrentCartLine[] {
  return withReadExecutor(ctx, (executor) => {
    assertIdentifier(cartId);
    return executor.select(cartLineFields).from(cartItems)
      .innerJoin(products, eq(cartItems.productId, products.id))
      .innerJoin(categories, eq(products.categoryId, categories.id))
      .where(eq(cartItems.cartId, cartId)).all();
  });
}

function assertTimestamp(at: number): void {
  if (
    typeof at !== "number" || !Number.isSafeInteger(at) ||
    at < 0 || at > 8_640_000_000_000_000
  ) {
    throw new TypeError("A schema-compatible timestamp is required.");
  }
}

export function insertCart(
  ctx: TransactionContext,
  input: NewCart,
): CartRecord {
  return withWriteExecutor(ctx, (executor) => {
    if (
      input === null || typeof input !== "object" || Array.isArray(input) ||
      !Object.hasOwn(input, "id") || !Object.hasOwn(input, "at")
    ) {
      throw new TypeError("A cart creation input with own id and at properties is required.");
    }

    const ownKeys = Reflect.ownKeys(input);
    assertIdentifier(input.id);
    assertTimestamp(input.at);

    let values: typeof carts.$inferInsert;
    if (Object.hasOwn(input, "userId") && "userId" in input) {
      if (ownKeys.length !== 3) {
        throw new TypeError("Exactly id, at and userId cart creation properties are required.");
      }
      assertIdentifier(input.userId);
      values = {
        id: input.id,
        userId: input.userId,
        guestTokenHash: null,
        guestExpiresAt: null,
        version: 0,
        createdAt: input.at,
        updatedAt: input.at,
      };
    } else if (
      Object.hasOwn(input, "guestTokenHash") && "guestTokenHash" in input &&
      Object.hasOwn(input, "guestExpiresAt") && "guestExpiresAt" in input
    ) {
      if (ownKeys.length !== 4) {
        throw new TypeError("Exactly id, at, guestTokenHash and guestExpiresAt cart creation properties are required.");
      }
      assertGuestTokenHash(input.guestTokenHash);
      assertTimestamp(input.guestExpiresAt);
      if (input.guestExpiresAt <= input.at) {
        throw new TypeError("The guest cart expiry must be greater than its creation timestamp.");
      }
      values = {
        id: input.id,
        userId: null,
        guestTokenHash: input.guestTokenHash,
        guestExpiresAt: input.guestExpiresAt,
        version: 0,
        createdAt: input.at,
        updatedAt: input.at,
      };
    } else {
      throw new TypeError("Exactly one complete cart ownership alternative is required.");
    }

    const row = executor.insert(carts).values(values).returning(cartFields).get();
    if (row === undefined) {
      throw new Error("The cart insert returned no persisted record.");
    }
    return row;
  });
}

type CartLineMutation =
  | Readonly<{ kind: "INSERT" | "UPDATE"; productId: string; quantity: number }>
  | Readonly<{ kind: "DELETE"; productId: string }>;

function assertCartContentProperties(value: unknown, properties: readonly string[]): void {
  if (
    value === null || typeof value !== "object" || Array.isArray(value) ||
    Reflect.ownKeys(value).length !== properties.length ||
    !properties.every((property) => Object.hasOwn(value, property))
  ) {
    throw new TypeError("Exact own properties are required for the cart content input.");
  }
}

function assertCartVersion(version: number): void {
  if (typeof version !== "number" || !Number.isSafeInteger(version) || version < 0) {
    throw new TypeError("A non-negative safe integer cart version is required.");
  }
}

function assertCartContentChange(content: CartContentChange): void {
  if (content === null || typeof content !== "object" || Array.isArray(content)) {
    throw new TypeError("A cart content change object is required.");
  }
  if (content.kind === "CLEAR") {
    assertCartContentProperties(content, ["kind"]);
    return;
  }
  if (content.kind !== "EDIT") {
    throw new TypeError("A CLEAR or EDIT cart content discriminant is required.");
  }
  assertCartContentProperties(content, ["kind", "edits"]);
  const edits = content.edits;
  if (!Array.isArray(edits) || edits.length === 0) {
    throw new TypeError("A nonempty array of cart line edits is required.");
  }

  const productIds = new Set<string>();
  for (let index = 0; index < edits.length; index += 1) {
    if (!Object.hasOwn(edits, index)) {
      throw new TypeError("Every cart line edit array position must contain an instruction.");
    }
    const edit = edits[index];
    if (edit === null || typeof edit !== "object" || Array.isArray(edit)) {
      throw new TypeError("A cart line edit object is required.");
    }
    if (edit.kind === "SET") {
      assertCartContentProperties(edit, ["kind", "productId", "quantity"]);
      if (
        typeof edit.quantity !== "number" || !Number.isSafeInteger(edit.quantity) ||
        edit.quantity < 1 || edit.quantity > 100
      ) {
        throw new TypeError("A cart line SET quantity must be a safe integer between 1 and 100.");
      }
    } else if (edit.kind === "REMOVE") {
      assertCartContentProperties(edit, ["kind", "productId"]);
    } else {
      throw new TypeError("A SET or REMOVE cart line edit discriminant is required.");
    }
    assertIdentifier(edit.productId);
    if (productIds.has(edit.productId)) {
      throw new TypeError("Cart line edits must have distinct product identifiers.");
    }
    productIds.add(edit.productId);
  }
}

function assertCartLineChanges(changes: number, expected: number): void {
  if (changes !== expected) {
    throw new Error("The persisted cart line mutation did not match the effective plan.");
  }
}

export function applyCartItems(
  ctx: TransactionContext,
  input: ApplyCartItems,
): ConditionalWrite<CartRecord> {
  return withWriteExecutor<ConditionalWrite<CartRecord>>(ctx, (executor) => {
    assertCartContentProperties(input, ["id", "expectedVersion", "content", "at"]);
    assertIdentifier(input.id);
    assertCartVersion(input.expectedVersion);
    assertTimestamp(input.at);
    assertCartContentChange(input.content);

    const currentCart = executor.select(cartFields).from(carts)
      .where(eq(carts.id, input.id)).get();
    if (currentCart === undefined || currentCart.version !== input.expectedVersion) {
      return { kind: "NOT_APPLIED" };
    }

    const currentLines = executor.select({
      productId: cartItems.productId,
      quantity: cartItems.quantity,
    }).from(cartItems).where(eq(cartItems.cartId, input.id)).all();
    const mutations: CartLineMutation[] = [];
    if (input.content.kind === "EDIT") {
      const quantities = new Map(currentLines.map((line) => [line.productId, line.quantity]));
      for (const edit of input.content.edits) {
        const quantity = quantities.get(edit.productId);
        if (edit.kind === "SET") {
          if (quantity === undefined) {
            mutations.push({ kind: "INSERT", productId: edit.productId, quantity: edit.quantity });
          } else if (quantity !== edit.quantity) {
            mutations.push({ kind: "UPDATE", productId: edit.productId, quantity: edit.quantity });
          }
        } else if (quantity !== undefined) {
          mutations.push({ kind: "DELETE", productId: edit.productId });
        }
      }
    }

    if (input.content.kind === "CLEAR" ? currentLines.length === 0 : mutations.length === 0) {
      return { kind: "UNCHANGED", value: currentCart };
    }
    if (currentCart.version === Number.MAX_SAFE_INTEGER) {
      throw new RangeError("An effective cart content change would overflow the safe version range.");
    }
    const nextVersion = currentCart.version + 1;
    const updatedCart = executor.update(carts).set({
      version: nextVersion,
      updatedAt: input.at,
    }).where(and(
      eq(carts.id, input.id),
      eq(carts.version, input.expectedVersion),
    )).returning(cartFields).get();
    if (updatedCart === undefined) return { kind: "NOT_APPLIED" };

    if (input.content.kind === "CLEAR") {
      const result = executor.delete(cartItems).where(eq(cartItems.cartId, input.id)).run();
      assertCartLineChanges(result.changes, currentLines.length);
    } else {
      for (const mutation of mutations) {
        if (mutation.kind === "INSERT") {
          const result = executor.insert(cartItems).values({
            cartId: input.id,
            productId: mutation.productId,
            quantity: mutation.quantity,
            updatedAt: input.at,
          }).run();
          assertCartLineChanges(result.changes, 1);
        } else if (mutation.kind === "UPDATE") {
          const result = executor.update(cartItems).set({
            quantity: mutation.quantity,
            updatedAt: input.at,
          }).where(and(
            eq(cartItems.cartId, input.id),
            eq(cartItems.productId, mutation.productId),
          )).run();
          assertCartLineChanges(result.changes, 1);
        } else {
          const result = executor.delete(cartItems).where(and(
            eq(cartItems.cartId, input.id),
            eq(cartItems.productId, mutation.productId),
          )).run();
          assertCartLineChanges(result.changes, 1);
        }
      }
    }
    return { kind: "APPLIED", value: updatedCart };
  });
}

export function rotateGuestCapability(
  ctx: TransactionContext,
  input: RotateGuestCapability,
): Exclude<ConditionalWrite<CartRecord>, { kind: "UNCHANGED" }> {
  return withWriteExecutor<Exclude<ConditionalWrite<CartRecord>, { kind: "UNCHANGED" }>>(
    ctx,
    (executor) => {
      assertCartContentProperties(input, [
        "id", "expectedVersion", "expectedHash", "replacementHash", "expiresAt", "at",
      ]);
      assertIdentifier(input.id);
      assertCartVersion(input.expectedVersion);
      assertGuestTokenHash(input.expectedHash);
      assertGuestTokenHash(input.replacementHash);
      assertTimestamp(input.expiresAt);
      assertTimestamp(input.at);

      if (input.replacementHash === input.expectedHash || input.expiresAt <= input.at) {
        return { kind: "NOT_APPLIED" };
      }

      const row = executor.update(carts).set({
        guestTokenHash: input.replacementHash,
        guestExpiresAt: input.expiresAt,
        updatedAt: input.at,
      }).where(and(
        eq(carts.id, input.id),
        isNull(carts.userId),
        eq(carts.guestTokenHash, input.expectedHash),
        eq(carts.version, input.expectedVersion),
        gt(carts.guestExpiresAt, input.at),
        gte(carts.guestExpiresAt, input.expiresAt),
      )).returning(cartFields).get();

      if (row === undefined) return { kind: "NOT_APPLIED" };
      return { kind: "APPLIED", value: row };
    },
  );
}

export function deleteConsumedGuestCart(
  ctx: TransactionContext,
  input: ConsumeGuestCart,
): ConditionalDelete {
  return withWriteExecutor<ConditionalDelete>(ctx, (executor) => {
    assertCartContentProperties(input, ["id", "expectedVersion", "expectedHash", "at"]);
    assertIdentifier(input.id);
    assertCartVersion(input.expectedVersion);
    assertGuestTokenHash(input.expectedHash);
    assertTimestamp(input.at);

    const row = executor.delete(carts).where(and(
      eq(carts.id, input.id),
      isNull(carts.userId),
      eq(carts.guestTokenHash, input.expectedHash),
      eq(carts.version, input.expectedVersion),
      gt(carts.guestExpiresAt, input.at),
    )).returning({ id: carts.id }).get();

    if (row === undefined) return { kind: "NOT_APPLIED" };
    return { kind: "DELETED" };
  });
}
