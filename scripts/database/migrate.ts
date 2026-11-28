import { closeSync, openSync, readdirSync } from "node:fs";
import path from "node:path";
import { applyOfficialMigrations } from "../../server/database/migration-runner.ts";
import { readMigrationFiles } from "drizzle-orm/migrator";

import { loadEnvironment } from "../config/load-environment.ts";
import { assertConfiguredInstancePath, assertHistory, assertOfficialMigrations, assertSchema, entryExists, rejectMaintenance } from "./database-checks.ts";
import { getGeneralConfig, getRuntimeConfig } from "../../server/config/environment.ts";
import { closeAllDatabaseConnections, getDatabaseConnection } from "../../server/database/connection.ts";
import { getDatabase } from "../../server/database/orm.ts";
import { initializeSystemState, readSystemState } from "../../server/database/system-state.ts";
import { validateInstanceDataPath } from "../../server/paths/instance-path-validation.ts";
import type { ValidatedInstanceDataPath } from "../../server/paths/instance-path-validation.ts";
import { resolveOperationalBundlePaths } from "../../server/paths/operational-bundle-paths.ts";
import type { OperationalBundlePaths } from "../../server/paths/operational-bundle-paths.ts";
import { ensureOperationalDirectory, validateOperationalDirectory } from "../../server/paths/operational-directory-management.ts";
import { PROJECT_ROOT } from "../../server/paths/project-root.ts";
import { verifyDatabaseSecurityGeneration } from "../../server/security/security-generation.ts";
import { initializeOperationalLock, releaseOperationalLock } from "../../server/operations/operational-lock.ts";
import type { OperationalLock } from "../../server/operations/operational-lock.ts";

function reserveNewDatabase(instance: ValidatedInstanceDataPath, paths: OperationalBundlePaths): void {
  // Only a bundle containing its newly acquired operational lock qualifies.
  if (instance.exists && readdirSync(validateOperationalDirectory(instance, "root")).some((entry) => entry !== "state")) {
    throw new Error("A non-empty instance bundle without its database is incomplete.");
  }
  if (readdirSync(validateOperationalDirectory(instance, "state")).some((entry) => entry !== "operational-lock.sqlite")) {
    throw new Error("A new instance may contain only its operational lock.");
  }
  ensureOperationalDirectory(instance, "root");
  const current = validateInstanceDataPath(instance.absolutePath);
  if (current.canonicalPath !== paths.rootDir || readdirSync(paths.rootDir).some((entry) => entry !== "state")) {
    throw new Error("The new instance bundle changed before database creation.");
  }
  ensureOperationalDirectory(current, "database");
  validateOperationalDirectory(validateInstanceDataPath(instance.absolutePath), "database");
  if (entryExists(paths.databaseWalFile) || entryExists(paths.databaseShmFile)) {
    throw new Error("A new database must not have pre-existing SQLite sidecar files.");
  }
  // Exclusive creation never adopts an existing file; failures leave evidence in place.
  const descriptor = openSync(paths.databaseFile, "wx", 0o600);
  closeSync(descriptor);
}

let stage = "loading operational configuration";
let succeeded = false;
let operationalLock: OperationalLock | undefined;
try {
  if (process.argv.length !== 2) throw new Error("db:migrate does not accept arguments.");
  loadEnvironment();
  const config = getGeneralConfig();
  stage = "acquiring exclusive operational protection";
  operationalLock = initializeOperationalLock();
  stage = "validating instance paths and maintenance boundary";
  const instance = validateInstanceDataPath(config.dataDir);
  assertConfiguredInstancePath(config, instance);
  const paths = resolveOperationalBundlePaths(instance);
  rejectMaintenance(instance, paths);

  stage = "reading official migration artifacts";
  const migrationConfig = { migrationsFolder: path.join(PROJECT_ROOT, "database", "migrations") };
  const migrations = readMigrationFiles(migrationConfig);
  assertOfficialMigrations(migrations);

  stage = "recognizing the database instance";
  const isNew = !entryExists(paths.databaseFile);
  if (isNew) reserveNewDatabase(instance, paths);
  // The file now exists in both cases; the connection must never create it implicitly.
  const connection = getDatabaseConnection("existing");
  const database = getDatabase("existing");

  stage = "acquiring exclusive offline database access; stop the application first";
  connection.pragma("locking_mode = EXCLUSIVE");
  connection.exec("BEGIN EXCLUSIVE; COMMIT;");
  // Exclusive locking mode retains database exclusion between Drizzle's transactions.
  const current = validateInstanceDataPath(config.dataDir);
  rejectMaintenance(current, paths);

  if (!isNew) {
    stage = "checking existing migration history, schema and system identity";
    assertHistory(database, migrations);
    assertSchema(database);
    const state = readSystemState(database);
    if (state === undefined || state.environment !== config.environment || state.instanceId !== config.instanceId) {
      throw new Error("Existing database identity is missing or foreign.");
    }
    verifyDatabaseSecurityGeneration(
      config, state, state.masterKeyId === null ? undefined : getRuntimeConfig().authMasterKey,
    );
  }

  stage = "applying official migrations through Drizzle";
  applyOfficialMigrations(database);
  stage = "checking migrated history and schema";
  assertHistory(database, migrations);
  assertSchema(database);
  if (isNew) {
    stage = "establishing initial technical system state";
    // Drizzle commits migrations before this separate transaction; no cross-step atomicity.
    initializeSystemState(database, config);
  }
  stage = "checking final identity and maintenance boundary";
  const finalState = readSystemState(database);
  if (finalState === undefined || finalState.environment !== config.environment || finalState.instanceId !== config.instanceId) {
    throw new Error("Final database identity is missing or foreign.");
  }
  rejectMaintenance(validateInstanceDataPath(config.dataDir), paths);
  succeeded = true;
} catch {
  // Never print native errors, SQL values, environment values or secret material.
  console.error(`db:migrate failed while ${stage}. No automatic repair was attempted.`);
  process.exitCode = 1;
} finally {
  try {
    closeAllDatabaseConnections();
  } catch {
    succeeded = false;
    process.exitCode = 1;
    console.error("db:migrate failed to close database connections.");
  }
  try { if (operationalLock !== undefined) releaseOperationalLock(operationalLock); }
  catch { succeeded = false; process.exitCode = 1; console.error("db:migrate failed to release operational protection."); }
}
if (succeeded) console.log("db:migrate completed; database identity and security metadata preserved.");
