import { isDeepStrictEqual } from "node:util";
import path from "node:path";
import Database from "better-sqlite3";
import { eq, isNull } from "drizzle-orm";
import { drizzle } from "drizzle-orm/better-sqlite3";
import { readMigrationFiles } from "drizzle-orm/migrator";

import type { GeneralConfig, RuntimeConfig } from "../config/index.ts";
import { assertHistory, assertOfficialMigrations, assertSchema } from "../database/database-checks.ts";
import { assertInitializationState } from "../database/readiness-checks.ts";
import { configureConnection } from "../database/connection.ts";
import { applyOfficialMigrations } from "../database/migration-runner.ts";
import type { ShopHubDatabase } from "../database/orm.ts";
import { initializeSystemState, readSystemState } from "../database/system-state.ts";
import type { SystemState } from "../database/system-state.ts";
import * as schema from "../database/schema/index.ts";
import { PROJECT_ROOT } from "../paths/project-root.ts";
import { computeMasterKeyId } from "../security/cryptography.ts";
import { assertSecurityGenerationPair, authenticateSecurityGeneration } from "../security/security-generation.ts";
import type { SecurityGeneration } from "../security/security-generation.ts";
import { assertOperationConfig, inspectOperationPath } from "./operation-context.ts";
import type { OperationContext } from "./operation-context.ts";

export function withOperationalDatabase<T>(context: OperationContext, file: string, runtime: RuntimeConfig,
  work: (database: ShopHubDatabase, connection: Database.Database) => T, readonly = false): T {
  assertOperationConfig(context, runtime.general);
  if (![context.databasePath, context.candidateDatabasePath, context.previousDatabasePath,
    context.abandonedDatabasePath, context.displacedDatabasePath, context.recoveryDatabasePath,
    context.backupDatabasePath, context.pendingBackupDatabasePath].includes(file) || (file === context.backupDatabasePath && !readonly)) {
    throw new Error("The database is not an explicit operation target.");
  }
  const before = inspectOperationPath(context, file);
  if (before === undefined) throw new Error("The operational database must exist.");
  for (const suffix of ["-wal", "-shm", "-journal"]) inspectOperationPath(context, `${file}${suffix}`);
  const connection = new Database(file, { fileMustExist: true, readonly, timeout: runtime.sqliteBusyTimeoutMs });
  try {
    if (readonly) {
      connection.pragma("foreign_keys = ON");
      connection.exec("BEGIN");
    } else {
      configureConnection(connection, runtime.sqliteBusyTimeoutMs);
      connection.pragma("synchronous = FULL");
      if (connection.pragma("synchronous", { simple: true }) !== 2) throw new Error("Operational SQLite durability configuration failed.");
      connection.pragma("locking_mode = EXCLUSIVE");
      connection.exec("BEGIN EXCLUSIVE; COMMIT;");
    }
    const current = inspectOperationPath(context, file);
    if (current === undefined || current.dev !== before.dev || current.ino !== before.ino) throw new Error("Operational database changed.");
    const result = work(drizzle(connection, { schema }), connection);
    if (result !== null && (typeof result === "object" || typeof result === "function") && "then" in result && typeof result.then === "function") {
      throw new Error("Operational database callbacks must be synchronous.");
    }
    return result;
  } finally { connection.close(); }
}

export function assertOperationalSchema(database: ShopHubDatabase): void {
  const migrations = readMigrationFiles({ migrationsFolder: path.join(PROJECT_ROOT, "database", "migrations") });
  assertOfficialMigrations(migrations);
  assertHistory(database, migrations);
  assertSchema(database);
}

// The caller has exclusively reserved a new candidate. This does not prepare a reset/restore flow.
export function migrateNewOperationalDatabase(database: ShopHubDatabase, identity: GeneralConfig): void {
  const migrationConfig = { migrationsFolder: path.join(PROJECT_ROOT, "database", "migrations") };
  const migrations = readMigrationFiles(migrationConfig);
  assertOfficialMigrations(migrations);
  applyOfficialMigrations(database);
  assertOperationalSchema(database);
  initializeSystemState(database, identity);
}

export function inspectDatabase(context: OperationContext, file: string, runtime: RuntimeConfig,
  generation?: SecurityGeneration, expected?: "REQUIRED" | "READY", sanitized = false, readonly = false): SystemState {
  return withOperationalDatabase(context, file, runtime, (database, connection) => {
    assertOperationalSchema(database);
    const state = readSystemState(database);
    if (state === undefined || state.environment !== runtime.general.environment || state.instanceId !== runtime.general.instanceId ||
      state.masterKeyId !== computeMasterKeyId(runtime.authMasterKey)) throw new Error("Operational database identity or key is incompatible.");
    if (generation !== undefined) assertSecurityGenerationPair(runtime.general, state, generation, runtime.authMasterKey);
    assertInitializationState(database, state, expected ?? state.initializationStatus);
    // Published backups use a read-only snapshot; ordinary staging remains read-write.
    const integrity = connection.pragma("integrity_check") as { integrity_check: string }[];
    if (integrity.length !== 1 || integrity[0].integrity_check !== "ok" || (connection.pragma("foreign_key_check") as unknown[]).length !== 0) {
      throw new Error("Operational database integrity verification failed.");
    }
    if (sanitized && (database.get('SELECT 1 FROM sessions LIMIT 1') !== undefined ||
      database.get('SELECT 1 FROM carts WHERE user_id IS NULL LIMIT 1') !== undefined)) {
      throw new Error("A replacement database must not retain sessions or guest carts.");
    }
    return state;
  }, readonly);
}

export function bindDatabaseGeneration(context: OperationContext, file: string, runtime: RuntimeConfig,
  expected: SystemState, generation: SecurityGeneration, clearCredentials: boolean): void {
  authenticateSecurityGeneration(generation, runtime.authMasterKey);
  const same = expected.activeGenerationId === generation.generationId && expected.activeGenerationEpoch === generation.epoch;
  if (!same && (expected.activeGenerationId === generation.generationId || generation.epoch <= (expected.activeGenerationEpoch ?? 0))) {
    throw new Error("Generation binding cannot reactivate an older generation.");
  }
  withOperationalDatabase(context, file, runtime, (database) => {
    database.transaction((transaction) => {
      if (!isDeepStrictEqual(readSystemState(database), expected)) throw new Error("Database state changed before generation binding.");
      if (clearCredentials) {
        transaction.delete(schema.sessions).run();
        transaction.delete(schema.carts).where(isNull(schema.carts.userId)).run();
      }
      transaction.update(schema.shophubSystemState).set({ masterKeyId: computeMasterKeyId(runtime.authMasterKey),
        activeGenerationId: generation.generationId, activeGenerationEpoch: generation.epoch }).where(eq(schema.shophubSystemState.id, 1)).run();
      const finalState = readSystemState(database);
      if (finalState === undefined) throw new Error("Generation binding lost database state.");
      assertSecurityGenerationPair(runtime.general, finalState, generation, runtime.authMasterKey);
    }, { behavior: "exclusive" });
  });
}

export function checkpointDatabase(context: OperationContext, file: string, runtime: RuntimeConfig): void {
  withOperationalDatabase(context, file, runtime, (_database, connection) => {
    if (connection.pragma("journal_mode", { simple: true }) === "wal") {
      const rows = connection.pragma("wal_checkpoint(TRUNCATE)") as { busy: number; log: number; checkpointed: number }[];
      if (rows.length !== 1 || rows[0].busy !== 0 || rows[0].log !== 0 || rows[0].checkpointed !== 0) {
        throw new Error("WAL checkpoint could not establish a complete standalone database.");
      }
    }
  });
  // Never delete sidecars as a substitute for proving checkpoint and close success.
  for (const suffix of ["-wal", "-shm", "-journal"]) {
    if (inspectOperationPath(context, `${file}${suffix}`) !== undefined) throw new Error("SQLite sidecars remain after checkpoint and close.");
  }
}
