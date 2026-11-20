import { sql } from "drizzle-orm";
import { check, integer, sqliteTable, text, unique } from "drizzle-orm/sqlite-core";

import {
  boundedTextCheck,
  identifierCheck,
  nullableCheck,
  requiredTextCheck,
  timestampCheck,
} from "./constraints.ts";

export const categories = sqliteTable(
  "categories",
  {
    id: text("id").primaryKey().notNull(),
    name: text("name").notNull(),
    nameKey: text("name_key").notNull(),
    archivedAt: integer("archived_at"),
    createdAt: integer("created_at").notNull(),
    updatedAt: integer("updated_at").notNull(),
  },
  (table) => [
    unique("uq_categories_name_key").on(table.nameKey),
    check("ck_categories_id", identifierCheck(table.id)),
    check("ck_categories_name", boundedTextCheck(table.name, 1, 160)),
    check(
      "ck_categories_name_key",
      sql`(
        (${requiredTextCheck(table.nameKey)})
        AND ${table.nameKey} = trim(${table.nameKey})
        AND ${table.nameKey} <> 'all'
      )`,
    ),
    check(
      "ck_categories_archived_at",
      nullableCheck(table.archivedAt, timestampCheck(table.archivedAt)),
    ),
    check("ck_categories_created_at", timestampCheck(table.createdAt)),
    check("ck_categories_updated_at", timestampCheck(table.updatedAt)),
    check(
      "ck_categories_update_chronology",
      sql`(${table.updatedAt} >= ${table.createdAt})`,
    ),
    check(
      "ck_categories_archive_chronology",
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
