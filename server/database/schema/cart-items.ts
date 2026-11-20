import { check, foreignKey, index, integer, primaryKey, sqliteTable, text } from "drizzle-orm/sqlite-core";

import { carts } from "./carts.ts";
import {
  identifierCheck,
  integerRangeCheck,
  timestampCheck,
} from "./constraints.ts";
import { products } from "./products.ts";

export const cartItems = sqliteTable(
  "cart_items",
  {
    cartId: text("cart_id").notNull(),
    productId: text("product_id").notNull(),
    quantity: integer("quantity").notNull(),
    updatedAt: integer("updated_at").notNull(),
  },
  (table) => [
    primaryKey({
      name: "pk_cart_items",
      columns: [table.cartId, table.productId],
    }),
    foreignKey({
      name: "fk_cart_items_cart_id",
      columns: [table.cartId],
      foreignColumns: [carts.id],
    })
      .onUpdate("restrict")
      .onDelete("cascade"),
    foreignKey({
      name: "fk_cart_items_product_id",
      columns: [table.productId],
      foreignColumns: [products.id],
    })
      .onUpdate("restrict")
      .onDelete("restrict"),
    index("idx_cart_items_product_id").on(table.productId),
    check("ck_cart_items_cart_id", identifierCheck(table.cartId)),
    check("ck_cart_items_product_id", identifierCheck(table.productId)),
    check("ck_cart_items_quantity", integerRangeCheck(table.quantity, 1, 100)),
    check("ck_cart_items_updated_at", timestampCheck(table.updatedAt)),
  ],
);
