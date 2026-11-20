import { sql } from "drizzle-orm";
import { check, foreignKey, integer, sqliteTable, text, unique } from "drizzle-orm/sqlite-core";

import {
  hexHashCheck,
  identifierCheck,
  nonNegativeIntegerCheck,
  nullableCheck,
  timestampCheck,
} from "./constraints.ts";
import { users } from "./users.ts";

export const carts = sqliteTable(
  "carts",
  {
    id: text("id").primaryKey().notNull(),
    userId: text("user_id"),
    guestTokenHash: text("guest_token_hash"),
    guestExpiresAt: integer("guest_expires_at"),
    version: integer("version").notNull().default(0),
    createdAt: integer("created_at").notNull(),
    updatedAt: integer("updated_at").notNull(),
  },
  (table) => [
    foreignKey({
      name: "fk_carts_user_id",
      columns: [table.userId],
      foreignColumns: [users.id],
    })
      .onUpdate("restrict")
      .onDelete("restrict"),
    unique("uq_carts_user_id").on(table.userId),
    unique("uq_carts_guest_token_hash").on(table.guestTokenHash),
    check("ck_carts_id", identifierCheck(table.id)),
    check("ck_carts_user_id", nullableCheck(table.userId, identifierCheck(table.userId))),
    check(
      "ck_carts_guest_token_hash",
      nullableCheck(table.guestTokenHash, hexHashCheck(table.guestTokenHash)),
    ),
    check(
      "ck_carts_guest_expires_at",
      nullableCheck(table.guestExpiresAt, timestampCheck(table.guestExpiresAt)),
    ),
    check("ck_carts_version", nonNegativeIntegerCheck(table.version)),
    check("ck_carts_created_at", timestampCheck(table.createdAt)),
    check("ck_carts_updated_at", timestampCheck(table.updatedAt)),
    check(
      "ck_carts_ownership",
      sql`(
        (
          ${table.userId} IS NOT NULL
          AND ${table.guestTokenHash} IS NULL
          AND ${table.guestExpiresAt} IS NULL
        )
        OR
        (
          ${table.userId} IS NULL
          AND ${table.guestTokenHash} IS NOT NULL
          AND ${table.guestExpiresAt} IS NOT NULL
        )
      )`,
    ),
    check(
      "ck_carts_update_chronology",
      sql`(${table.updatedAt} >= ${table.createdAt})`,
    ),
    check(
      "ck_carts_guest_expiration",
      sql`(
        ${table.guestExpiresAt} IS NULL
        OR (${table.guestExpiresAt} > ${table.createdAt})
      )`,
    ),
  ],
);
