import "server-only";

import { and, eq, isNotNull, isNull, sql } from "drizzle-orm";
import type { SQL } from "drizzle-orm";

import { withReadExecutor, withWriteExecutor } from "../../database/repository-context.ts";
import type { ReadContext, TransactionContext } from "../../database/repository-context.ts";
import type { ConditionalDelete, ConditionalWrite, OffsetWindow } from "../../database/repository-types.ts";
import { categories } from "../../database/schema/categories.ts";
import { products } from "../../database/schema/products.ts";

type C = typeof categories.$inferSelect;

export type CategoryRecord = Readonly<C>;

export type CategoryReference = Readonly<Pick<C, "id" | "name" | "archivedAt">>;

export type CategoryKey =
  | Readonly<{ id: string }>
  | Readonly<{ nameKey: string }>;

export type CategoryDependencies = Readonly<{
  hasProducts: boolean;
  hasActiveProducts: boolean;
}>;

export type Visibility = "ACTIVE" | "ARCHIVED" | "ALL";

export type CategoryFilters = Readonly<{ visibility: Visibility }>;

export type CategorySort = "name" | "-name";

export type CategoryQuery = CategoryFilters & Readonly<{
  sort: CategorySort;
  window: OffsetWindow;
}>;

export type NewCategory = Readonly<
  Pick<C, "id" | "name" | "nameKey"> & { at: number }
>;

export type RenameCategory = NewCategory;

const nameSort = {
  name: sql`${categories.name} COLLATE NOCASE ASC`,
  "-name": sql`${categories.name} COLLATE NOCASE DESC`,
} as const;

function assertCategoryId(id: string): void {
  if (
    typeof id !== "string" || id.length < 1 || id.length > 128 ||
    /[^a-zA-Z0-9_-]/.test(id)
  ) {
    throw new TypeError("A schema-compatible category identifier is required.");
  }
}

function assertNameKey(nameKey: string): void {
  // SQLite trim() removes ASCII spaces, not JavaScript's full whitespace set.
  if (
    typeof nameKey !== "string" || nameKey.length === 0 ||
    nameKey.includes("\0") || nameKey.startsWith(" ") ||
    nameKey.endsWith(" ") || nameKey === "all"
  ) {
    throw new TypeError("A schema-compatible category name key is required.");
  }
}

function visibilityPredicate(visibility: Visibility): SQL | undefined {
  switch (visibility) {
    case "ACTIVE":
      return isNull(categories.archivedAt);
    case "ARCHIVED":
      return isNotNull(categories.archivedAt);
    case "ALL":
      return undefined;
    default:
      throw new TypeError("An allowed category visibility is required.");
  }
}

export function findCategory(
  ctx: ReadContext,
  key: CategoryKey,
): CategoryRecord | undefined {
  return withReadExecutor(ctx, (executor) => {
    if (
      key === null || typeof key !== "object" || Array.isArray(key) ||
      Reflect.ownKeys(key).length !== 1
    ) {
      throw new TypeError("Exactly one category lookup key is required.");
    }

    let predicate: SQL;
    if (Object.hasOwn(key, "id") && "id" in key) {
      assertCategoryId(key.id);
      predicate = eq(categories.id, key.id);
    } else if (Object.hasOwn(key, "nameKey") && "nameKey" in key) {
      assertNameKey(key.nameKey);
      predicate = eq(categories.nameKey, key.nameKey);
    } else {
      throw new TypeError("A category id or nameKey lookup is required.");
    }

    return executor.select().from(categories).where(predicate).get();
  });
}

export function listCategories(
  ctx: ReadContext,
  query: CategoryQuery,
): readonly CategoryRecord[] {
  return withReadExecutor(ctx, (executor) => {
    const predicate = visibilityPredicate(query?.visibility);
    const sort = query.sort;
    if (sort !== "name" && sort !== "-name") {
      throw new TypeError("An allowed category sort is required.");
    }

    const window = query.window;
    if (
      window === null || typeof window !== "object" ||
      !Number.isSafeInteger(window.offset) || window.offset < 0 ||
      !Number.isSafeInteger(window.limit) || window.limit <= 0
    ) {
      throw new TypeError("A safe non-negative offset and positive limit are required.");
    }

    return executor.select().from(categories)
      .where(predicate)
      .orderBy(nameSort[sort], sql`${categories.id} COLLATE BINARY ASC`)
      .offset(window.offset)
      .limit(window.limit)
      .all();
  });
}

export function countCategories(
  ctx: ReadContext,
  filters: CategoryFilters,
): number {
  return withReadExecutor(ctx, (executor) => {
    const predicate = visibilityPredicate(filters?.visibility);
    const row = executor.select({ count: sql<number>`count(*)` })
      .from(categories)
      .where(predicate)
      .get();

    if (row === undefined || !Number.isSafeInteger(row.count) || row.count < 0) {
      throw new RangeError("The category count must be a non-negative safe integer.");
    }
    return row.count;
  });
}

export function getCategoryDependencies(
  ctx: ReadContext,
  id: string,
): CategoryDependencies {
  return withReadExecutor(ctx, (executor) => {
    assertCategoryId(id);
    const row = executor.select({
      hasProducts: sql<number>`exists (
        select 1 from ${products}
        where ${products.categoryId} = ${id}
      )`.mapWith(Boolean),
      hasActiveProducts: sql<number>`exists (
        select 1 from ${products}
        where ${products.categoryId} = ${id}
          and ${products.archivedAt} is null
      )`.mapWith(Boolean),
    }).from(sql`(select 1) as category_dependency_anchor`).get();

    if (row === undefined) {
      throw new Error("The category dependency query returned no result.");
    }
    return row;
  });
}

function assertTimestamp(at: number): void {
  if (!Number.isSafeInteger(at) || at < 0 || at > 8_640_000_000_000_000) {
    throw new TypeError("A schema-compatible timestamp is required.");
  }
}

function assertCategoryWriteInput(input: NewCategory): void {
  if (input === null || typeof input !== "object" || Array.isArray(input)) {
    throw new TypeError("A category write input is required.");
  }
  assertCategoryId(input.id);
  assertNameKey(input.nameKey);
  assertTimestamp(input.at);
  if (
    typeof input.name !== "string" || input.name.includes("\0") ||
    input.name.replaceAll(" ", "").length === 0 ||
    Array.from(input.name).length > 160
  ) {
    throw new TypeError("A schema-compatible category name is required.");
  }
}

export function insertCategory(
  ctx: TransactionContext,
  input: NewCategory,
): CategoryRecord {
  return withWriteExecutor(ctx, (executor) => {
    assertCategoryWriteInput(input);
    const row = executor.insert(categories).values({
      id: input.id,
      name: input.name,
      nameKey: input.nameKey,
      archivedAt: null,
      createdAt: input.at,
      updatedAt: input.at,
    }).returning().all()[0];

    if (row === undefined) {
      throw new Error("The category insert returned no persisted record.");
    }
    return row;
  });
}

export function renameCategory(
  ctx: TransactionContext,
  input: RenameCategory,
): ConditionalWrite<CategoryRecord> {
  return withWriteExecutor<ConditionalWrite<CategoryRecord>>(ctx, (executor) => {
    assertCategoryWriteInput(input);
    const row = executor.update(categories).set({
      name: input.name,
      nameKey: input.nameKey,
      updatedAt: input.at,
    }).where(and(
      eq(categories.id, input.id),
      sql`(
        ${categories.name} COLLATE BINARY <> ${input.name}
        OR ${categories.nameKey} COLLATE BINARY <> ${input.nameKey}
      )`,
    )).returning().all()[0];

    if (row !== undefined) return { kind: "APPLIED", value: row };
    const persisted = executor.select().from(categories)
      .where(eq(categories.id, input.id)).get();
    return persisted === undefined
      ? { kind: "NOT_APPLIED" }
      : { kind: "UNCHANGED", value: persisted };
  });
}

export function archiveCategory(
  ctx: TransactionContext,
  id: string,
  at: number,
): ConditionalWrite<CategoryRecord> {
  return withWriteExecutor<ConditionalWrite<CategoryRecord>>(ctx, (executor) => {
    assertCategoryId(id);
    assertTimestamp(at);
    const noActiveProducts = sql`not exists (
      select 1 from ${products}
      where ${products.categoryId} = ${categories.id}
        and ${products.archivedAt} is null
    )`;
    const row = executor.update(categories).set({ archivedAt: at, updatedAt: at })
      .where(and(eq(categories.id, id), isNull(categories.archivedAt), noActiveProducts))
      .returning().all()[0];

    if (row !== undefined) return { kind: "APPLIED", value: row };
    const persisted = executor.select().from(categories).where(and(
      eq(categories.id, id), isNotNull(categories.archivedAt), noActiveProducts,
    )).get();
    return persisted === undefined
      ? { kind: "NOT_APPLIED" }
      : { kind: "UNCHANGED", value: persisted };
  });
}

export function deleteCategory(
  ctx: TransactionContext,
  id: string,
): ConditionalDelete {
  return withWriteExecutor<ConditionalDelete>(ctx, (executor) => {
    assertCategoryId(id);
    const row = executor.delete(categories).where(and(
      eq(categories.id, id),
      sql`not exists (
        select 1 from ${products}
        where ${products.categoryId} = ${categories.id}
      )`,
    )).returning({ id: categories.id }).all()[0];

    return row === undefined ? { kind: "NOT_APPLIED" } : { kind: "DELETED" };
  });
}
