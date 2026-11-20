import { sql } from "drizzle-orm";
import { check, foreignKey, index, integer, real, sqliteTable, text } from "drizzle-orm/sqlite-core";

import { categories } from "./categories.ts";
import {
  boundedTextCheck,
  identifierCheck,
  integerRangeCheck,
  nonNegativeIntegerCheck,
  nullableCheck,
  positiveIntegerCheck,
  timestampCheck,
} from "./constraints.ts";

export const products = sqliteTable(
  "products",
  {
    id: text("id").primaryKey().notNull(),
    categoryId: text("category_id").notNull(),
    name: text("name").notNull(),
    description: text("description").notNull(),
    imageUrl: text("image_url").notNull(),
    priceMinor: integer("price_minor").notNull(),
    currency: text("currency", {
      enum: ["USD"],
    }).notNull(),
    stockQuantity: integer("stock_quantity").notNull().default(0),
    rating: real("rating").notNull(),
    reviewsCount: integer("reviews_count").notNull(),
    version: integer("version").notNull().default(0),
    archivedAt: integer("archived_at"),
    createdAt: integer("created_at").notNull(),
    updatedAt: integer("updated_at").notNull(),
  },
  (table) => [
    foreignKey({
      name: "fk_products_category_id",
      columns: [table.categoryId],
      foreignColumns: [categories.id],
    })
      .onUpdate("restrict")
      .onDelete("restrict"),
    index("idx_products_category_id_archived_at_name").on(
      table.categoryId,
      table.archivedAt,
      table.name,
    ),
    check("ck_products_id", identifierCheck(table.id)),
    check("ck_products_category_id", identifierCheck(table.categoryId)),
    check("ck_products_name", boundedTextCheck(table.name, 1, 160)),
    check("ck_products_description", boundedTextCheck(table.description, 1, 5000)),
    check("ck_products_image_url", boundedTextCheck(table.imageUrl, 1, 2048)),
    check("ck_products_price_minor", positiveIntegerCheck(table.priceMinor)),
    check(
      "ck_products_currency",
      sql`(
        typeof(${table.currency}) = 'text'
        AND ${table.currency} = 'USD'
      )`,
    ),
    check("ck_products_stock_quantity", integerRangeCheck(table.stockQuantity, 0, 10_000)),
    check(
      "ck_products_rating",
      sql`(
        typeof(${table.rating}) IN ('integer', 'real')
        AND ${table.rating} >= 0
        AND ${table.rating} <= 5
      )`,
    ),
    check("ck_products_reviews_count", nonNegativeIntegerCheck(table.reviewsCount)),
    check("ck_products_version", nonNegativeIntegerCheck(table.version)),
    check(
      "ck_products_archived_at",
      nullableCheck(table.archivedAt, timestampCheck(table.archivedAt)),
    ),
    check("ck_products_created_at", timestampCheck(table.createdAt)),
    check("ck_products_updated_at", timestampCheck(table.updatedAt)),
    check(
      "ck_products_update_chronology",
      sql`(${table.updatedAt} >= ${table.createdAt})`,
    ),
    check(
      "ck_products_archive_chronology",
      sql`(
        ${table.archivedAt} IS NULL
        OR (
          ${table.archivedAt} >= ${table.createdAt}
          AND ${table.archivedAt} <= ${table.updatedAt}
        )
      )`,
    ),
  ],
);
