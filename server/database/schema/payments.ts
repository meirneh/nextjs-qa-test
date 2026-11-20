import { sql } from "drizzle-orm";
import { check, foreignKey, integer, sqliteTable, text, unique } from "drizzle-orm/sqlite-core";

import {
  identifierCheck,
  nullableCheck,
  positiveIntegerCheck,
  requiredTextCheck,
  timestampCheck,
} from "./constraints.ts";
import { orders } from "./orders.ts";

export const payments = sqliteTable(
  "payments",
  {
    orderId: text("order_id").primaryKey().notNull(),
    simulationReference: text("simulation_reference").notNull(),
    result: text("result", {
      enum: ["APPROVED", "REJECTED"],
    }).notNull(),
    amountMinor: integer("amount_minor").notNull(),
    currency: text("currency", {
      enum: ["USD"],
    }).notNull(),
    rejectionCode: text("rejection_code"),
    processedAt: integer("processed_at").notNull(),
    voidedAt: integer("voided_at"),
  },
  (table) => [
    foreignKey({
      name: "fk_payments_order_id",
      columns: [table.orderId],
      foreignColumns: [orders.id],
    })
      .onUpdate("restrict")
      .onDelete("restrict"),
    unique("uq_payments_simulation_reference").on(
      table.simulationReference,
    ),
    check("ck_payments_order_id", identifierCheck(table.orderId)),
    check("ck_payments_simulation_reference", requiredTextCheck(table.simulationReference)),
    check(
      "ck_payments_result",
      sql`(
        typeof(${table.result}) = 'text'
        AND ${table.result} IN ('APPROVED', 'REJECTED')
      )`,
    ),
    check("ck_payments_amount_minor", positiveIntegerCheck(table.amountMinor)),
    check(
      "ck_payments_currency",
      sql`(
        typeof(${table.currency}) = 'text'
        AND ${table.currency} = 'USD'
      )`,
    ),
    check(
      "ck_payments_rejection_code",
      nullableCheck(table.rejectionCode, requiredTextCheck(table.rejectionCode)),
    ),
    check("ck_payments_processed_at", timestampCheck(table.processedAt)),
    check(
      "ck_payments_voided_at",
      nullableCheck(table.voidedAt, timestampCheck(table.voidedAt)),
    ),
    check(
      "ck_payments_rejection_consistency",
      sql`(
        (
          ${table.result} = 'APPROVED'
          AND ${table.rejectionCode} IS NULL
        )
        OR
        (
          ${table.result} = 'REJECTED'
          AND ${table.rejectionCode} IS NOT NULL
        )
      )`,
    ),
    check(
      "ck_payments_void_consistency",
      sql`(
        ${table.voidedAt} IS NULL
        OR (${table.result} = 'APPROVED')
      )`,
    ),
    check(
      "ck_payments_void_chronology",
      sql`(
        ${table.voidedAt} IS NULL
        OR (${table.voidedAt} >= ${table.processedAt})
      )`,
    ),
  ],
);
