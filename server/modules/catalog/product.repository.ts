import "server-only";

import { and, eq, inArray, isNotNull, isNull, sql } from "drizzle-orm";
import type { SQL } from "drizzle-orm";

import { withReadExecutor, withWriteExecutor } from "../../database/repository-context.ts";
import type { ReadContext, TransactionContext } from "../../database/repository-context.ts";
import type { ConditionalDelete, ConditionalWrite, OffsetWindow, VersionedTarget } from "../../database/repository-types.ts";
import { cartItems } from "../../database/schema/cart-items.ts";
import { categories } from "../../database/schema/categories.ts";
import { orderItems } from "../../database/schema/order-items.ts";
import { products } from "../../database/schema/products.ts";

type C = typeof categories.$inferSelect;
type P = typeof products.$inferSelect;

export type CategoryReference = Readonly<Pick<C, "id" | "name" | "archivedAt">>;

export type ProductRecord = Readonly<P & {
  category: CategoryReference;
}>;

export type CatalogProductRecord = Readonly<Omit<P, "stockQuantity"> & {
  category: CategoryReference;
  inStock: boolean;
}>;

export type InventoryRecord = Readonly<Pick<
  P,
  "id" | "name" | "categoryId" |
  "archivedAt" | "stockQuantity" | "version"
>>;

export type ProductReferences = Readonly<{
  hasCartItems: boolean;
  hasOrderItems: boolean;
}>;

export type NewProduct = Readonly<Pick<
  P,
  "id" | "categoryId" | "name" | "description" |
  "imageUrl" | "priceMinor" | "rating" | "reviewsCount"
> & { at: number }>;

export type ProductCatalogChanges = Readonly<Partial<Pick<
  P,
  "categoryId" | "name" | "description" |
  "imageUrl" | "priceMinor" | "rating" | "reviewsCount"
>>>;

export type UpdateProductCatalog = Readonly<VersionedTarget & {
  changes: ProductCatalogChanges;
  at: number;
}>;

export type SetProductStock = Readonly<VersionedTarget & {
  stockQuantity: number;
  at: number;
}>;

export type AdjustProductStock = Readonly<VersionedTarget & {
  delta: number;
  at: number;
}>;

export type Visibility = "ACTIVE" | "ARCHIVED" | "ALL";
export type Availability = "IN_STOCK" | "OUT_OF_STOCK";

export type ProductSort =
  | "name" | "-name" | "priceMinor" | "-priceMinor" | "-rating";

export type InventorySort = "name" | "stockQuantity" | "-stockQuantity";

export type ProductFilters = Readonly<{
  search?: string;
  categoryId?: string;
  minPriceMinor?: number;
  maxPriceMinor?: number;
  availability?: Availability;
  visibility: Visibility;
}>;

export type ProductQuery = ProductFilters & Readonly<{
  sort: ProductSort;
  window: OffsetWindow;
}>;

export type InventoryFilters = Readonly<{
  search?: string;
  categoryId?: string;
  availability?: Availability;
  visibility: Visibility;
}>;

export type InventoryQuery = InventoryFilters & Readonly<{
  sort: InventorySort;
  window: OffsetWindow;
}>;

const categoryFields = {
  id: categories.id,
  name: categories.name,
  archivedAt: categories.archivedAt,
};

const catalogFields = {
  id: products.id,
  categoryId: products.categoryId,
  name: products.name,
  description: products.description,
  imageUrl: products.imageUrl,
  priceMinor: products.priceMinor,
  currency: products.currency,
  rating: products.rating,
  reviewsCount: products.reviewsCount,
  version: products.version,
  archivedAt: products.archivedAt,
  createdAt: products.createdAt,
  updatedAt: products.updatedAt,
  category: categoryFields,
};

const productFields = { ...catalogFields, stockQuantity: products.stockQuantity };

const inventoryFields = {
  id: products.id,
  name: products.name,
  categoryId: products.categoryId,
  archivedAt: products.archivedAt,
  stockQuantity: products.stockQuantity,
  version: products.version,
};

const productSort = {
  name: sql`${products.name} COLLATE NOCASE ASC`,
  "-name": sql`${products.name} COLLATE NOCASE DESC`,
  priceMinor: sql`${products.priceMinor} ASC`,
  "-priceMinor": sql`${products.priceMinor} DESC`,
  "-rating": sql`${products.rating} DESC`,
} as const;

const inventorySort = {
  name: sql`${products.name} COLLATE NOCASE ASC`,
  stockQuantity: sql`${products.stockQuantity} ASC`,
  "-stockQuantity": sql`${products.stockQuantity} DESC`,
} as const;

function assertIdentifier(id: string): void {
  if (
    typeof id !== "string" || id.length < 1 || id.length > 128 ||
    /[^a-zA-Z0-9_-]/.test(id)
  ) {
    throw new TypeError("A schema-compatible product or category identifier is required.");
  }
}

function assertWindow(window: OffsetWindow): void {
  if (
    window === null || typeof window !== "object" ||
    !Number.isSafeInteger(window.offset) || window.offset < 0 ||
    !Number.isSafeInteger(window.limit) || window.limit <= 0
  ) {
    throw new TypeError("A safe non-negative offset and positive limit are required.");
  }
}

function visibilityPredicate(visibility: Visibility): SQL | undefined {
  switch (visibility) {
    case "ACTIVE": return isNull(products.archivedAt);
    case "ARCHIVED": return isNotNull(products.archivedAt);
    case "ALL": return undefined;
    default: throw new TypeError("An allowed product visibility is required.");
  }
}

function availabilityPredicate(availability: Availability | undefined): SQL | undefined {
  switch (availability) {
    case undefined: return undefined;
    case "IN_STOCK": return sql`${products.stockQuantity} > 0`;
    case "OUT_OF_STOCK": return eq(products.stockQuantity, 0);
    default: throw new TypeError("An allowed product availability is required.");
  }
}

function searchTerm(search: string | undefined): string | undefined {
  if (search === undefined) return undefined;
  if (typeof search !== "string") {
    throw new TypeError("A search string is required when supplied.");
  }
  const term = search.trim();
  const length = Array.from(term).length;
  if (length < 1 || length > 200) {
    throw new TypeError("Search must contain between 1 and 200 Unicode code points.");
  }
  return term;
}

function commonPredicates(filters: InventoryFilters): (SQL | undefined)[] {
  const visibility = visibilityPredicate(filters?.visibility);
  const availability = availabilityPredicate(filters.availability);
  if (filters.categoryId !== undefined) assertIdentifier(filters.categoryId);
  return [
    visibility,
    availability,
    filters.categoryId === undefined ? undefined : eq(products.categoryId, filters.categoryId),
  ];
}

function assertPriceBound(price: number | undefined): void {
  if (price !== undefined && (!Number.isSafeInteger(price) || price < 0)) {
    throw new TypeError("A non-negative safe integer price bound is required.");
  }
}

function productPredicate(filters: ProductFilters): SQL | undefined {
  const predicates = commonPredicates(filters);
  const term = searchTerm(filters.search);
  assertPriceBound(filters.minPriceMinor);
  assertPriceBound(filters.maxPriceMinor);
  if (
    filters.minPriceMinor !== undefined && filters.maxPriceMinor !== undefined &&
    filters.minPriceMinor > filters.maxPriceMinor
  ) {
    throw new TypeError("The minimum price must not exceed the maximum price.");
  }
  return and(
    ...predicates,
    term === undefined ? undefined : sql`(
      instr(lower(${products.name}), lower(${term})) > 0
      OR instr(lower(${products.description}), lower(${term})) > 0
    )`,
    filters.minPriceMinor === undefined
      ? undefined : sql`${products.priceMinor} >= ${filters.minPriceMinor}`,
    filters.maxPriceMinor === undefined
      ? undefined : sql`${products.priceMinor} <= ${filters.maxPriceMinor}`,
  );
}

function inventoryPredicate(filters: InventoryFilters): SQL | undefined {
  const predicates = commonPredicates(filters);
  const term = searchTerm(filters.search);
  return and(
    ...predicates,
    term === undefined ? undefined
      : sql`instr(lower(${products.name}), lower(${term})) > 0`,
  );
}

function checkedCount(row: { count: number } | undefined): number {
  if (row === undefined || !Number.isSafeInteger(row.count) || row.count < 0) {
    throw new RangeError("The product count must be a non-negative safe integer.");
  }
  return row.count;
}

export function findProductById(
  ctx: ReadContext,
  id: string,
): ProductRecord | undefined {
  return withReadExecutor(ctx, (executor) => {
    assertIdentifier(id);
    return executor.select(productFields).from(products)
      .innerJoin(categories, eq(products.categoryId, categories.id))
      .where(eq(products.id, id)).get();
  });
}

export function findProductsByIds(
  ctx: ReadContext,
  ids: readonly string[],
): ReadonlyMap<string, ProductRecord> {
  return withReadExecutor(ctx, (executor) => {
    if (!Array.isArray(ids)) {
      throw new TypeError("An array of product identifiers is required.");
    }
    for (const id of ids) assertIdentifier(id);
    const uniqueIds = [...new Set(ids)];
    const records = new Map<string, ProductRecord>();
    // Bound each IN clause without imposing a maximum input array length.
    const batchSize = 500;
    for (let offset = 0; offset < uniqueIds.length; offset += batchSize) {
      const rows = executor.select(productFields).from(products)
        .innerJoin(categories, eq(products.categoryId, categories.id))
        .where(inArray(products.id, uniqueIds.slice(offset, offset + batchSize))).all();
      for (const row of rows) records.set(row.id, row);
    }
    return records;
  });
}

export function listProducts(
  ctx: ReadContext,
  query: ProductQuery,
): readonly CatalogProductRecord[] {
  return withReadExecutor(ctx, (executor) => {
    const predicate = productPredicate(query);
    const sort = query.sort;
    if (
      sort !== "name" && sort !== "-name" && sort !== "priceMinor" &&
      sort !== "-priceMinor" && sort !== "-rating"
    ) {
      throw new TypeError("An allowed product sort is required.");
    }
    assertWindow(query.window);
    return executor.select({
      ...catalogFields,
      inStock: sql<number>`${products.stockQuantity} > 0`.mapWith(Boolean),
    }).from(products)
      .innerJoin(categories, eq(products.categoryId, categories.id))
      .where(predicate)
      .orderBy(productSort[sort], sql`${products.id} COLLATE BINARY ASC`)
      .offset(query.window.offset).limit(query.window.limit).all();
  });
}

export function countProducts(ctx: ReadContext, filters: ProductFilters): number {
  return withReadExecutor(ctx, (executor) => {
    const predicate = productPredicate(filters);
    return checkedCount(executor.select({ count: sql<number>`count(*)` })
      .from(products).where(predicate).get());
  });
}

export function listInventory(
  ctx: ReadContext,
  query: InventoryQuery,
): readonly InventoryRecord[] {
  return withReadExecutor(ctx, (executor) => {
    const predicate = inventoryPredicate(query);
    const sort = query.sort;
    if (sort !== "name" && sort !== "stockQuantity" && sort !== "-stockQuantity") {
      throw new TypeError("An allowed inventory sort is required.");
    }
    assertWindow(query.window);
    return executor.select(inventoryFields).from(products).where(predicate)
      .orderBy(inventorySort[sort], sql`${products.id} COLLATE BINARY ASC`)
      .offset(query.window.offset).limit(query.window.limit).all();
  });
}

export function countInventory(ctx: ReadContext, filters: InventoryFilters): number {
  return withReadExecutor(ctx, (executor) => {
    const predicate = inventoryPredicate(filters);
    return checkedCount(executor.select({ count: sql<number>`count(*)` })
      .from(products).where(predicate).get());
  });
}

export function getProductReferences(ctx: ReadContext, id: string): ProductReferences {
  return withReadExecutor(ctx, (executor) => {
    assertIdentifier(id);
    const row = executor.select({
      hasCartItems: sql<number>`exists (
        select 1 from ${cartItems} where ${cartItems.productId} = ${id}
      )`.mapWith(Boolean),
      hasOrderItems: sql<number>`exists (
        select 1 from ${orderItems} where ${orderItems.productId} = ${id}
      )`.mapWith(Boolean),
    }).from(sql`(select 1) as product_reference_anchor`).get();
    if (row === undefined) {
      throw new Error("The product reference query returned no result.");
    }
    return row;
  });
}

function assertWriteObject(value: unknown): void {
  if (value === null || typeof value !== "object" || Array.isArray(value)) {
    throw new TypeError("A product write object is required.");
  }
}

function assertVersionedTarget(target: VersionedTarget): void {
  assertWriteObject(target);
  assertIdentifier(target.id);
  if (!Number.isSafeInteger(target.expectedVersion) || target.expectedVersion < 0) {
    throw new TypeError("A non-negative safe integer expected version is required.");
  }
}

function assertTimestamp(at: number): void {
  if (!Number.isSafeInteger(at) || at < 0 || at > 8_640_000_000_000_000) {
    throw new TypeError("A schema-compatible timestamp is required.");
  }
}

function assertProductText(value: string, maxLength: number): void {
  // Match SQLite length() and trim(): code points and ASCII spaces only.
  if (
    typeof value !== "string" || value.includes("\0") ||
    value.replaceAll(" ", "").length === 0 || Array.from(value).length > maxLength
  ) {
    throw new TypeError("A schema-compatible product text value is required.");
  }
}

function assertCatalogValues(values: ProductCatalogChanges, required: boolean): void {
  if (required || values.categoryId !== undefined) assertIdentifier(values.categoryId!);
  if (required || values.name !== undefined) assertProductText(values.name!, 160);
  if (required || values.description !== undefined) assertProductText(values.description!, 5000);
  if (required || values.imageUrl !== undefined) assertProductText(values.imageUrl!, 2048);
  if (required || values.priceMinor !== undefined) {
    if (!Number.isSafeInteger(values.priceMinor) || values.priceMinor! < 1) {
      throw new TypeError("A positive safe integer product price is required.");
    }
  }
  if (required || values.rating !== undefined) {
    if (
      typeof values.rating !== "number" || !Number.isFinite(values.rating) ||
      values.rating < 0 || values.rating > 5
    ) {
      throw new TypeError("A finite product rating between zero and five is required.");
    }
  }
  if (required || values.reviewsCount !== undefined) {
    if (!Number.isSafeInteger(values.reviewsCount) || values.reviewsCount! < 0) {
      throw new TypeError("A non-negative safe integer reviews count is required.");
    }
  }
}

function catalogChanges(changes: ProductCatalogChanges): ProductCatalogChanges {
  assertWriteObject(changes);
  for (const key of Reflect.ownKeys(changes)) {
    if (
      key !== "categoryId" && key !== "name" && key !== "description" &&
      key !== "imageUrl" && key !== "priceMinor" && key !== "rating" &&
      key !== "reviewsCount"
    ) {
      throw new TypeError("Only approved product catalog fields may be changed.");
    }
  }
  // Only own fields participate; undefined means omitted, not a persisted value.
  const values = {
    categoryId: Object.hasOwn(changes, "categoryId") ? changes.categoryId : undefined,
    name: Object.hasOwn(changes, "name") ? changes.name : undefined,
    description: Object.hasOwn(changes, "description") ? changes.description : undefined,
    imageUrl: Object.hasOwn(changes, "imageUrl") ? changes.imageUrl : undefined,
    priceMinor: Object.hasOwn(changes, "priceMinor") ? changes.priceMinor : undefined,
    rating: Object.hasOwn(changes, "rating") ? changes.rating : undefined,
    reviewsCount: Object.hasOwn(changes, "reviewsCount") ? changes.reviewsCount : undefined,
  };
  if (Object.values(values).every((value) => value === undefined)) {
    throw new TypeError("At least one product catalog value is required.");
  }
  assertCatalogValues(values, false);
  return values;
}

function nextProductVersion(version: number): number {
  if (version >= Number.MAX_SAFE_INTEGER) {
    throw new RangeError("The product version cannot be incremented safely.");
  }
  return version + 1;
}

export function insertProduct(
  ctx: TransactionContext,
  input: NewProduct,
): Readonly<P> {
  return withWriteExecutor(ctx, (executor) => {
    assertWriteObject(input);
    assertIdentifier(input.id);
    assertTimestamp(input.at);
    assertCatalogValues(input, true);
    const row = executor.insert(products).values({
      id: input.id,
      categoryId: input.categoryId,
      name: input.name,
      description: input.description,
      imageUrl: input.imageUrl,
      priceMinor: input.priceMinor,
      currency: "USD",
      stockQuantity: 0,
      rating: input.rating,
      reviewsCount: input.reviewsCount,
      version: 0,
      archivedAt: null,
      createdAt: input.at,
      updatedAt: input.at,
    }).returning().all()[0];
    if (row === undefined) {
      throw new Error("The product insert returned no persisted record.");
    }
    return row;
  });
}

export function updateProductCatalog(
  ctx: TransactionContext,
  input: UpdateProductCatalog,
): ConditionalWrite<Readonly<P>> {
  return withWriteExecutor<ConditionalWrite<Readonly<P>>>(ctx, (executor) => {
    assertVersionedTarget(input);
    assertTimestamp(input.at);
    const changes = catalogChanges(input.changes);
    const target = and(eq(products.id, input.id), eq(products.version, input.expectedVersion));
    const persisted = executor.select().from(products).where(target).get();
    if (persisted === undefined) return { kind: "NOT_APPLIED" };
    const changed =
      (changes.categoryId !== undefined && changes.categoryId !== persisted.categoryId) ||
      (changes.name !== undefined && changes.name !== persisted.name) ||
      (changes.description !== undefined && changes.description !== persisted.description) ||
      (changes.imageUrl !== undefined && changes.imageUrl !== persisted.imageUrl) ||
      (changes.priceMinor !== undefined && changes.priceMinor !== persisted.priceMinor) ||
      (changes.rating !== undefined && changes.rating !== persisted.rating) ||
      (changes.reviewsCount !== undefined && changes.reviewsCount !== persisted.reviewsCount);
    if (!changed) return { kind: "UNCHANGED", value: persisted };
    const version = nextProductVersion(persisted.version);
    const row = executor.update(products).set({
      categoryId: changes.categoryId,
      name: changes.name,
      description: changes.description,
      imageUrl: changes.imageUrl,
      priceMinor: changes.priceMinor,
      rating: changes.rating,
      reviewsCount: changes.reviewsCount,
      version,
      updatedAt: input.at,
    }).where(target).returning().all()[0];
    return row === undefined ? { kind: "NOT_APPLIED" } : { kind: "APPLIED", value: row };
  });
}

export function archiveProduct(
  ctx: TransactionContext,
  target: VersionedTarget,
  at: number,
): ConditionalWrite<Readonly<P>> {
  return withWriteExecutor<ConditionalWrite<Readonly<P>>>(ctx, (executor) => {
    assertVersionedTarget(target);
    assertTimestamp(at);
    const predicate = and(eq(products.id, target.id), eq(products.version, target.expectedVersion));
    const persisted = executor.select().from(products).where(predicate).get();
    if (persisted === undefined) return { kind: "NOT_APPLIED" };
    if (persisted.archivedAt !== null) return { kind: "UNCHANGED", value: persisted };
    const version = nextProductVersion(persisted.version);
    const row = executor.update(products).set({ archivedAt: at, updatedAt: at, version })
      .where(and(predicate, isNull(products.archivedAt))).returning().all()[0];
    return row === undefined ? { kind: "NOT_APPLIED" } : { kind: "APPLIED", value: row };
  });
}

export function deleteProduct(
  ctx: TransactionContext,
  target: VersionedTarget,
): ConditionalDelete {
  return withWriteExecutor<ConditionalDelete>(ctx, (executor) => {
    assertVersionedTarget(target);
    const row = executor.delete(products).where(and(
      eq(products.id, target.id),
      eq(products.version, target.expectedVersion),
      sql`not exists (
        select 1 from ${cartItems} where ${cartItems.productId} = ${products.id}
      )`,
      sql`not exists (
        select 1 from ${orderItems} where ${orderItems.productId} = ${products.id}
      )`,
    )).returning({ id: products.id }).all()[0];
    return row === undefined ? { kind: "NOT_APPLIED" } : { kind: "DELETED" };
  });
}

function assertStockQuantity(stockQuantity: number): void {
  if (!Number.isSafeInteger(stockQuantity) || stockQuantity < 0 || stockQuantity > 10_000) {
    throw new TypeError("A safe integer stock quantity between zero and 10000 is required.");
  }
}

export function setProductStock(
  ctx: TransactionContext,
  input: SetProductStock,
): ConditionalWrite<Readonly<P>> {
  return withWriteExecutor<ConditionalWrite<Readonly<P>>>(ctx, (executor) => {
    assertVersionedTarget(input);
    assertTimestamp(input.at);
    assertStockQuantity(input.stockQuantity);
    const target = and(eq(products.id, input.id), eq(products.version, input.expectedVersion));
    const persisted = executor.select().from(products).where(target).get();
    if (persisted === undefined) return { kind: "NOT_APPLIED" };
    if (input.stockQuantity === persisted.stockQuantity) {
      return { kind: "UNCHANGED", value: persisted };
    }
    const version = nextProductVersion(persisted.version);
    const row = executor.update(products).set({
      stockQuantity: input.stockQuantity,
      version,
      updatedAt: input.at,
    }).where(target).returning().all()[0];
    return row === undefined ? { kind: "NOT_APPLIED" } : { kind: "APPLIED", value: row };
  });
}

export function adjustProductStock(
  ctx: TransactionContext,
  input: AdjustProductStock,
): ConditionalWrite<Readonly<P>> {
  return withWriteExecutor<ConditionalWrite<Readonly<P>>>(ctx, (executor) => {
    assertVersionedTarget(input);
    assertTimestamp(input.at);
    if (!Number.isSafeInteger(input.delta)) {
      throw new TypeError("A safe integer stock adjustment is required.");
    }
    const target = and(eq(products.id, input.id), eq(products.version, input.expectedVersion));
    const persisted = executor.select().from(products).where(target).get();
    if (persisted === undefined) return { kind: "NOT_APPLIED" };
    const stockQuantity = persisted.stockQuantity + input.delta;
    assertStockQuantity(stockQuantity);
    if (input.delta === 0) return { kind: "UNCHANGED", value: persisted };
    const version = nextProductVersion(persisted.version);
    const row = executor.update(products).set({
      stockQuantity,
      version,
      updatedAt: input.at,
    }).where(target).returning().all()[0];
    return row === undefined ? { kind: "NOT_APPLIED" } : { kind: "APPLIED", value: row };
  });
}
