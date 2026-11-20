import { sql } from "drizzle-orm";
import { check, integer, sqliteTable, text, unique } from "drizzle-orm/sqlite-core";

import {
  boundedTextCheck,
  identifierCheck,
  nullableCheck,
  requiredTextCheck,
  timestampCheck,
} from "./constraints.ts";

export const users = sqliteTable(
  "users",
  {
    id: text("id").primaryKey().notNull(),
    emailNormalized: text("email_normalized").notNull(),
    firstName: text("first_name").notNull(),
    lastName: text("last_name").notNull(),
    passwordHash: text("password_hash").notNull(),
    role: text("role", {
      enum: ["CUSTOMER", "ADMIN"],
    }).notNull().default("CUSTOMER"),
    deactivatedAt: integer("deactivated_at"),
    createdAt: integer("created_at").notNull(),
    updatedAt: integer("updated_at").notNull(),
  },
  (table) => [
    unique("uq_users_email_normalized").on(table.emailNormalized),
    check("ck_users_id", identifierCheck(table.id)),
    check(
      "ck_users_email_normalized",
      sql`(
        (${boundedTextCheck(table.emailNormalized, 1, 254)})
        AND ${table.emailNormalized} = trim(${table.emailNormalized})
        AND ${table.emailNormalized} = lower(${table.emailNormalized})
      )`,
    ),
    check("ck_users_first_name", boundedTextCheck(table.firstName, 1, 80)),
    check("ck_users_last_name", boundedTextCheck(table.lastName, 1, 80)),
    check("ck_users_password_hash", requiredTextCheck(table.passwordHash)),
    check(
      "ck_users_role",
      sql`(
        typeof(${table.role}) = 'text'
        AND ${table.role} IN ('CUSTOMER', 'ADMIN')
      )`,
    ),
    check(
      "ck_users_deactivated_at",
      nullableCheck(table.deactivatedAt, timestampCheck(table.deactivatedAt)),
    ),
    check("ck_users_created_at", timestampCheck(table.createdAt)),
    check("ck_users_updated_at", timestampCheck(table.updatedAt)),
    check(
      "ck_users_update_chronology",
      sql`(${table.updatedAt} >= ${table.createdAt})`,
    ),
    check(
      "ck_users_deactivation_chronology",
      sql`(
        ${table.deactivatedAt} IS NULL
        OR (
          ${table.deactivatedAt} >= ${table.createdAt}
          AND ${table.deactivatedAt} <= ${table.updatedAt}
        )
      )`,
    ),
  ],
);
