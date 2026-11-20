import { sql } from "drizzle-orm";
import { check, foreignKey, index, integer, sqliteTable, text, unique } from "drizzle-orm/sqlite-core";

import {
  boundedTextCheck,
  hexHashCheck,
  identifierCheck,
  integerRangeCheck,
  nonNegativeIntegerCheck,
  nullableCheck,
  positiveIntegerCheck,
  requiredTextCheck,
  timestampCheck,
} from "./constraints.ts";
import { users } from "./users.ts";

export const orders = sqliteTable(
  "orders",
  {
    id: text("id").primaryKey().notNull(),
    orderNumber: text("order_number").notNull(),
    userId: text("user_id"),
    status: text("status", {
      enum: [
        "CONFIRMED",
        "PAYMENT_FAILED",
        "COMPLETED",
        "CANCELLED",
      ],
    }).notNull(),
    checkoutKey: text("checkout_key").notNull(),
    checkoutSubjectHash: text("checkout_subject_hash").notNull(),
    checkoutRequestHash: text("checkout_request_hash").notNull(),
    checkoutCartIdSnapshot: text("checkout_cart_id_snapshot").notNull(),
    checkoutCartVersion: integer("checkout_cart_version").notNull(),
    customerFirstName: text("customer_first_name").notNull(),
    customerLastName: text("customer_last_name").notNull(),
    customerEmail: text("customer_email").notNull(),
    customerPhone: text("customer_phone").notNull(),
    shippingAddressLine: text("shipping_address_line").notNull(),
    shippingCity: text("shipping_city").notNull(),
    shippingState: text("shipping_state").notNull(),
    shippingPostalCode: text("shipping_postal_code").notNull(),
    currency: text("currency", {
      enum: ["USD"],
    }).notNull(),
    subtotalMinor: integer("subtotal_minor").notNull(),
    taxRateBps: integer("tax_rate_bps").notNull(),
    taxMinor: integer("tax_minor").notNull(),
    shippingMinor: integer("shipping_minor").notNull(),
    totalMinor: integer("total_minor").notNull(),
    guestAccessExpiresAt: integer("guest_access_expires_at"),
    createdAt: integer("created_at").notNull(),
    completedAt: integer("completed_at"),
    completedByUserId: text("completed_by_user_id"),
    cancelledAt: integer("cancelled_at"),
    cancelledByUserId: text("cancelled_by_user_id"),
  },
  (table) => [
    foreignKey({
      name: "fk_orders_user_id",
      columns: [table.userId],
      foreignColumns: [users.id],
    })
      .onUpdate("restrict")
      .onDelete("restrict"),
    foreignKey({
      name: "fk_orders_completed_by_user_id",
      columns: [table.completedByUserId],
      foreignColumns: [users.id],
    })
      .onUpdate("restrict")
      .onDelete("restrict"),
    foreignKey({
      name: "fk_orders_cancelled_by_user_id",
      columns: [table.cancelledByUserId],
      foreignColumns: [users.id],
    })
      .onUpdate("restrict")
      .onDelete("restrict"),
    unique("uq_orders_order_number").on(table.orderNumber),
    unique("uq_orders_checkout_key").on(table.checkoutKey),
    index("idx_orders_user_id_created_at_id").on(
      table.userId,
      table.createdAt,
      table.id,
    ),
    index("idx_orders_status_created_at_id").on(
      table.status,
      table.createdAt,
      table.id,
    ),
    check("ck_orders_id", identifierCheck(table.id)),
    check("ck_orders_order_number", requiredTextCheck(table.orderNumber)),
    check("ck_orders_user_id", nullableCheck(table.userId, identifierCheck(table.userId))),
    check(
      "ck_orders_status",
      sql`(
        typeof(${table.status}) = 'text'
        AND ${table.status} IN ('CONFIRMED', 'PAYMENT_FAILED', 'COMPLETED', 'CANCELLED')
      )`,
    ),
    check(
      "ck_orders_checkout_key",
      sql`(
        typeof(${table.checkoutKey}) = 'text'
        AND instr(${table.checkoutKey}, char(0)) = 0
        AND length(${table.checkoutKey}) = 36
        AND substr(${table.checkoutKey}, 9, 1) = '-'
        AND substr(${table.checkoutKey}, 14, 1) = '-'
        AND substr(${table.checkoutKey}, 19, 1) = '-'
        AND substr(${table.checkoutKey}, 24, 1) = '-'
        AND length(replace(${table.checkoutKey}, '-', '')) = 32
        AND replace(${table.checkoutKey}, '-', '') NOT GLOB '*[^0-9a-f]*'
      )`,
    ),
    check("ck_orders_checkout_subject_hash", hexHashCheck(table.checkoutSubjectHash)),
    check("ck_orders_checkout_request_hash", hexHashCheck(table.checkoutRequestHash)),
    check("ck_orders_checkout_cart_id_snapshot", identifierCheck(table.checkoutCartIdSnapshot)),
    check("ck_orders_checkout_cart_version", nonNegativeIntegerCheck(table.checkoutCartVersion)),
    check("ck_orders_customer_first_name", boundedTextCheck(table.customerFirstName, 1, 80)),
    check("ck_orders_customer_last_name", boundedTextCheck(table.customerLastName, 1, 80)),
    check(
      "ck_orders_customer_email",
      sql`(
        (${boundedTextCheck(table.customerEmail, 1, 254)})
        AND ${table.customerEmail} = trim(${table.customerEmail})
        AND ${table.customerEmail} = lower(${table.customerEmail})
      )`,
    ),
    check(
      "ck_orders_customer_phone",
      sql`(
        typeof(${table.customerPhone}) = 'text'
        AND instr(${table.customerPhone}, char(0)) = 0
        AND length(${table.customerPhone}) = 10
        AND ${table.customerPhone} NOT GLOB '*[^0-9]*'
      )`,
    ),
    check("ck_orders_shipping_address_line", boundedTextCheck(table.shippingAddressLine, 1, 200)),
    check("ck_orders_shipping_city", boundedTextCheck(table.shippingCity, 1, 100)),
    check("ck_orders_shipping_state", boundedTextCheck(table.shippingState, 1, 100)),
    check(
      "ck_orders_shipping_postal_code",
      sql`(
        typeof(${table.shippingPostalCode}) = 'text'
        AND instr(${table.shippingPostalCode}, char(0)) = 0
        AND length(${table.shippingPostalCode}) = 5
        AND ${table.shippingPostalCode} NOT GLOB '*[^0-9]*'
      )`,
    ),
    check(
      "ck_orders_currency",
      sql`(
        typeof(${table.currency}) = 'text'
        AND ${table.currency} = 'USD'
      )`,
    ),
    check("ck_orders_subtotal_minor", positiveIntegerCheck(table.subtotalMinor)),
    check("ck_orders_tax_rate_bps", integerRangeCheck(table.taxRateBps, 1000, 1000)),
    check("ck_orders_tax_minor", nonNegativeIntegerCheck(table.taxMinor)),
    check("ck_orders_shipping_minor", integerRangeCheck(table.shippingMinor, 0, 0)),
    check("ck_orders_total_minor", positiveIntegerCheck(table.totalMinor)),
    check(
      "ck_orders_guest_access_expires_at",
      nullableCheck(table.guestAccessExpiresAt, timestampCheck(table.guestAccessExpiresAt)),
    ),
    check("ck_orders_created_at", timestampCheck(table.createdAt)),
    check(
      "ck_orders_completed_at",
      nullableCheck(table.completedAt, timestampCheck(table.completedAt)),
    ),
    check(
      "ck_orders_completed_by_user_id",
      nullableCheck(table.completedByUserId, identifierCheck(table.completedByUserId)),
    ),
    check(
      "ck_orders_cancelled_at",
      nullableCheck(table.cancelledAt, timestampCheck(table.cancelledAt)),
    ),
    check(
      "ck_orders_cancelled_by_user_id",
      nullableCheck(table.cancelledByUserId, identifierCheck(table.cancelledByUserId)),
    ),
    check(
      "ck_orders_tax_calculation",
      sql`(
        ${table.taxMinor} = (
          ${table.subtotalMinor} / 10
          + CASE
              WHEN ${table.subtotalMinor} % 10 >= 5 THEN 1
              ELSE 0
            END
        )
      )`,
    ),
    check(
      "ck_orders_total_calculation",
      sql`(
        ${table.totalMinor} = (
          ${table.subtotalMinor} + ${table.taxMinor} + ${table.shippingMinor}
        )
      )`,
    ),
    check(
      "ck_orders_status_consistency",
      sql`(
        (
          ${table.status} IN ('CONFIRMED', 'PAYMENT_FAILED')
          AND ${table.completedAt} IS NULL
          AND ${table.completedByUserId} IS NULL
          AND ${table.cancelledAt} IS NULL
          AND ${table.cancelledByUserId} IS NULL
        )
        OR
        (
          ${table.status} = 'COMPLETED'
          AND ${table.completedAt} IS NOT NULL
          AND ${table.completedByUserId} IS NOT NULL
          AND ${table.cancelledAt} IS NULL
          AND ${table.cancelledByUserId} IS NULL
        )
        OR
        (
          ${table.status} = 'CANCELLED'
          AND ${table.completedAt} IS NULL
          AND ${table.completedByUserId} IS NULL
          AND ${table.cancelledAt} IS NOT NULL
          AND ${table.cancelledByUserId} IS NOT NULL
        )
      )`,
    ),
    check(
      "ck_orders_guest_access_consistency",
      sql`(
        (
          ${table.userId} IS NULL
          AND ${table.guestAccessExpiresAt} IS NOT NULL
        )
        OR
        (
          ${table.userId} IS NOT NULL
          AND ${table.guestAccessExpiresAt} IS NULL
        )
      )`,
    ),
    check(
      "ck_orders_guest_access_chronology",
      sql`(
        ${table.guestAccessExpiresAt} IS NULL
        OR (${table.guestAccessExpiresAt} > ${table.createdAt})
      )`,
    ),
    check(
      "ck_orders_completion_chronology",
      sql`(
        ${table.completedAt} IS NULL
        OR (${table.completedAt} >= ${table.createdAt})
      )`,
    ),
    check(
      "ck_orders_cancellation_chronology",
      sql`(
        ${table.cancelledAt} IS NULL
        OR (${table.cancelledAt} >= ${table.createdAt})
      )`,
    ),
  ],
);
