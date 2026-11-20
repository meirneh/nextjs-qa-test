import { sql } from "drizzle-orm";
import { check, foreignKey, index, integer, sqliteTable, text, unique } from "drizzle-orm/sqlite-core";

import {
  hexHashCheck,
  identifierCheck,
  nullableCheck,
  timestampCheck,
} from "./constraints.ts";
import { users } from "./users.ts";

export const sessions = sqliteTable(
  "sessions",
  {
    id: text("id").primaryKey().notNull(),
    userId: text("user_id").notNull(),
    tokenHash: text("token_hash").notNull(),
    createdAt: integer("created_at").notNull(),
    expiresAt: integer("expires_at").notNull(),
    revokedAt: integer("revoked_at"),
  },
  (table) => [
    foreignKey({
      name: "fk_sessions_user_id",
      columns: [table.userId],
      foreignColumns: [users.id],
    })
      .onUpdate("restrict")
      .onDelete("restrict"),
    unique("uq_sessions_token_hash").on(table.tokenHash),
    index("idx_sessions_user_id").on(table.userId),
    check("ck_sessions_id", identifierCheck(table.id)),
    check("ck_sessions_user_id", identifierCheck(table.userId)),
    check("ck_sessions_token_hash", hexHashCheck(table.tokenHash)),
    check("ck_sessions_created_at", timestampCheck(table.createdAt)),
    check("ck_sessions_expires_at", timestampCheck(table.expiresAt)),
    check(
      "ck_sessions_revoked_at",
      nullableCheck(table.revokedAt, timestampCheck(table.revokedAt)),
    ),
    check(
      "ck_sessions_expiration",
      sql`(${table.expiresAt} > ${table.createdAt})`,
    ),
    check(
      "ck_sessions_revocation_chronology",
      sql`(
        ${table.revokedAt} IS NULL
        OR (${table.revokedAt} >= ${table.createdAt})
      )`,
    ),
  ],
);
