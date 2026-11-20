import { sql } from "drizzle-orm";
import { check, integer, sqliteTable, text } from "drizzle-orm/sqlite-core";

import {
  hexHashCheck,
  identifierCheck,
  instanceIdCheck,
  integerRangeCheck,
  nullableCheck,
  positiveIntegerCheck,
  requiredTextCheck,
  timestampCheck,
} from "./constraints.ts";

export const shophubSystemState = sqliteTable(
  "_shophub_system_state",
  {
    id: integer("id").primaryKey().notNull(),
    environment: text("environment", {
      enum: ["development", "qa", "ci"],
    }).notNull(),
    instanceId: text("instance_id").notNull(),
    databaseInstanceId: text("database_instance_id").notNull(),
    masterKeyId: text("master_key_id"),
    activeGenerationId: text("active_generation_id"),
    activeGenerationEpoch: integer("active_generation_epoch"),
    baselineVersion: text("baseline_version"),
    initializationStatus: text("initialization_status", {
      enum: ["REQUIRED", "READY"],
    })
      .notNull()
      .default("REQUIRED"),
    initializationCompletedAt: integer("initialization_completed_at"),
  },
  (table) => [
    check("ck_shophub_system_state_id", integerRangeCheck(table.id, 1, 1)),
    check(
      "ck_shophub_system_state_environment",
      sql`(
        typeof(${table.environment}) = 'text'
        AND ${table.environment} IN ('development', 'qa', 'ci')
      )`,
    ),
    check("ck_shophub_system_state_instance_id", instanceIdCheck(table.instanceId)),
    check(
      "ck_shophub_system_state_database_instance_id",
      identifierCheck(table.databaseInstanceId),
    ),
    check(
      "ck_shophub_system_state_master_key_id",
      nullableCheck(table.masterKeyId, hexHashCheck(table.masterKeyId)),
    ),
    check(
      "ck_shophub_system_state_active_generation_id",
      nullableCheck(table.activeGenerationId, identifierCheck(table.activeGenerationId)),
    ),
    check(
      "ck_shophub_system_state_active_generation_epoch",
      nullableCheck(table.activeGenerationEpoch, positiveIntegerCheck(table.activeGenerationEpoch)),
    ),
    check(
      "ck_shophub_system_state_baseline_version",
      nullableCheck(table.baselineVersion, requiredTextCheck(table.baselineVersion)),
    ),
    check(
      "ck_shophub_system_state_initialization_status",
      sql`(
        typeof(${table.initializationStatus}) = 'text'
        AND ${table.initializationStatus} IN ('REQUIRED', 'READY')
      )`,
    ),
    check(
      "ck_shophub_system_state_initialization_completed_at",
      nullableCheck(table.initializationCompletedAt, timestampCheck(table.initializationCompletedAt)),
    ),
    check(
      "ck_shophub_system_state_security_consistency",
      sql`(
        (
          ${table.masterKeyId} IS NULL
          AND ${table.activeGenerationId} IS NULL
          AND ${table.activeGenerationEpoch} IS NULL
        )
        OR
        (
          ${table.masterKeyId} IS NOT NULL
          AND ${table.activeGenerationId} IS NOT NULL
          AND ${table.activeGenerationEpoch} IS NOT NULL
        )
      )`,
    ),
    check(
      "ck_shophub_system_state_initialization_consistency",
      sql`(
        (
          ${table.initializationStatus} = 'REQUIRED'
          AND ${table.baselineVersion} IS NULL
          AND ${table.initializationCompletedAt} IS NULL
        )
        OR
        (
          ${table.initializationStatus} = 'READY'
          AND ${table.baselineVersion} IS NOT NULL
          AND ${table.initializationCompletedAt} IS NOT NULL
          AND ${table.masterKeyId} IS NOT NULL
          AND ${table.activeGenerationId} IS NOT NULL
          AND ${table.activeGenerationEpoch} IS NOT NULL
        )
      )`,
    ),
  ],
);
