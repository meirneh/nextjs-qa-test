import path from "node:path";
import { readMigrationFiles } from "drizzle-orm/migrator";
import { getTableConfig } from "drizzle-orm/sqlite-core";

import { loadEnvironment } from "../config/load-environment.ts";
import { assertConfiguredInstancePath, assertHistory, assertOfficialMigrations, assertSchema, rejectMaintenance } from "./database-checks.ts";
import { getRuntimeConfig } from "../../server/config/environment.ts";
import { closeAllDatabaseConnections, getDatabaseConnection } from "../../server/database/connection.ts";
import { getDatabase } from "../../server/database/orm.ts";
import * as schema from "../../server/database/schema/index.ts";
import { initializeSecurityMetadata, readSystemState } from "../../server/database/system-state.ts";
import { validateInstanceDataPath } from "../../server/paths/instance-path-validation.ts";
import { resolveOperationalBundlePaths } from "../../server/paths/operational-bundle-paths.ts";
import { PROJECT_ROOT } from "../../server/paths/project-root.ts";
import { computeMasterKeyId } from "../../server/security/cryptography.ts";
import { createInitialSecurityGeneration, persistInitialSecurityGeneration, verifyDatabaseSecurityGeneration } from "../../server/security/security-generation.ts";
import { acquireOperationalLock, releaseOperationalLock } from "../../server/operations/operational-lock.ts";
import type { OperationalLock } from "../../server/operations/operational-lock.ts";

let stage = "loading operational configuration and master key";
let succeeded = false;
let operationalLock: OperationalLock | undefined;
try {
  if (process.argv.length !== 2) throw new Error("db:security:init does not accept arguments.");
  loadEnvironment();
  const runtime = getRuntimeConfig();
  const config = runtime.general;
  stage = "acquiring exclusive operational protection";
  operationalLock = acquireOperationalLock("exclusive");
  stage = "validating instance paths and maintenance boundary";
  const instance = validateInstanceDataPath(config.dataDir);
  assertConfiguredInstancePath(config, instance);
  const paths = resolveOperationalBundlePaths(instance);
  rejectMaintenance(instance, paths);

  stage = "reading official migration artifacts";
  const migrations = readMigrationFiles({ migrationsFolder: path.join(PROJECT_ROOT, "database", "migrations") });
  assertOfficialMigrations(migrations);
  stage = "opening the existing database";
  const connection = getDatabaseConnection("existing");
  const database = getDatabase("existing");

  stage = "acquiring exclusive offline database access; stop the application first";
  connection.pragma("locking_mode = EXCLUSIVE");
  connection.exec("BEGIN EXCLUSIVE; COMMIT;");
  // Exclusion remains held across the filesystem operation and the short write transaction.
  rejectMaintenance(validateInstanceDataPath(config.dataDir), paths);
  stage = "checking migrated schema, history and initial system state";
  assertHistory(database, migrations);
  assertSchema(database);
  const initialState = readSystemState(database);
  if (initialState === undefined) throw new Error("Technical system state is required.");
  const existingGeneration = verifyDatabaseSecurityGeneration(config, initialState, runtime.authMasterKey);
  if (initialState.masterKeyId !== null || existingGeneration !== undefined) {
    throw new Error("Database security has already been initialized.");
  }

  stage = "checking that the database has not been seeded";
  for (const table of Object.values(schema)) {
    const { name } = getTableConfig(table);
    // Table names originate only from the approved schema.
    if (name !== "_shophub_system_state" && database.get(`SELECT 1 FROM "${name}" LIMIT 1`) !== undefined) {
      throw new Error("Security initialization requires empty domain tables.");
    }
  }

  stage = "creating the initial authenticated generation";
  const masterKeyId = computeMasterKeyId(runtime.authMasterKey);
  const generation = createInitialSecurityGeneration(config, initialState.databaseInstanceId, runtime.authMasterKey);
  rejectMaintenance(validateInstanceDataPath(config.dataDir), paths);
  stage = "persisting the initial generation file";
  persistInitialSecurityGeneration(config, generation, runtime.authMasterKey);

  // Filesystem persistence and SQLite commit are independent; preserve the file on failure.
  rejectMaintenance(validateInstanceDataPath(config.dataDir), paths);
  stage = "conditionally committing initial security metadata";
  initializeSecurityMetadata(database, initialState, masterKeyId, generation.generationId);

  stage = "verifying final database and generation consistency";
  const finalState = readSystemState(database);
  if (finalState === undefined) throw new Error("Final technical system state is missing.");
  const verified = verifyDatabaseSecurityGeneration(config, finalState, runtime.authMasterKey);
  if (verified?.generationId !== generation.generationId) {
    throw new Error("Final security generation does not match this initialization.");
  }
  rejectMaintenance(validateInstanceDataPath(config.dataDir), paths);
  succeeded = true;
} catch {
  console.error(`db:security:init failed while ${stage}. Existing or incomplete state was preserved; no automatic repair was attempted.`);
  process.exitCode = 1;
} finally {
  try {
    closeAllDatabaseConnections();
  } catch {
    succeeded = false;
    process.exitCode = 1;
    console.error("db:security:init failed to close database connections.");
  }
  try { if (operationalLock !== undefined) releaseOperationalLock(operationalLock); }
  catch { succeeded = false; process.exitCode = 1; console.error("db:security:init failed to release operational protection."); }
}
if (succeeded) console.log("db:security:init completed; security initialized, database remains REQUIRED and unseeded.");
