import { sql } from "drizzle-orm";
import { check, foreignKey, index, integer, primaryKey, sqliteTable, text } from "drizzle-orm/sqlite-core";

import {
  boundedTextCheck,
  identifierCheck,
  integerRangeCheck,
  positiveIntegerCheck,
} from "./constraints.ts";
import { orders } from "./orders.ts";
import { products } from "./products.ts";

export const orderItems = sqliteTable(
  "order_items",
  {
    orderId: text("order_id").notNull(),
    productId: text("product_id").notNull(),
    productNameSnapshot: text("product_name_snapshot").notNull(),
    categoryNameSnapshot: text("category_name_snapshot").notNull(),
    quantity: integer("quantity").notNull(),
    unitPriceMinor: integer("unit_price_minor").notNull(),
    lineTotalMinor: integer("line_total_minor").notNull(),
  },
  (table) => [
    primaryKey({
      name: "pk_order_items",
      columns: [table.orderId, table.productId],
    }),
    foreignKey({
      name: "fk_order_items_order_id",
      columns: [table.orderId],
      foreignColumns: [orders.id],
    })
      .onUpdate("restrict")
      .onDelete("restrict"),
    foreignKey({
      name: "fk_order_items_product_id",
      columns: [table.productId],
      foreignColumns: [products.id],
    })
      .onUpdate("restrict")
      .onDelete("restrict"),
    index("idx_order_items_product_id_order_id").on(
      table.productId,
      table.orderId,
    ),
    check("ck_order_items_order_id", identifierCheck(table.orderId)),
    check("ck_order_items_product_id", identifierCheck(table.productId)),
    check(
      "ck_order_items_product_name_snapshot",
      boundedTextCheck(table.productNameSnapshot, 1, 160),
    ),
    check(
      "ck_order_items_category_name_snapshot",
      boundedTextCheck(table.categoryNameSnapshot, 1, 160),
    ),
    check("ck_order_items_quantity", integerRangeCheck(table.quantity, 1, 100)),
    check("ck_order_items_unit_price_minor", positiveIntegerCheck(table.unitPriceMinor)),
    check("ck_order_items_line_total_minor", positiveIntegerCheck(table.lineTotalMinor)),
    check(
      "ck_order_items_line_total_calculation",
      sql`(
        ${table.lineTotalMinor} =
        ${table.quantity} * ${table.unitPriceMinor}
      )`,
    ),
  ],
);
