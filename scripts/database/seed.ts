import path from "node:path";
import { isDeepStrictEqual } from "node:util";
import { readMigrationFiles } from "drizzle-orm/migrator";

import { loadEnvironment } from "../config/load-environment.ts";
import { assertConfiguredInstancePath, assertHistory, assertOfficialMigrations, assertSchema, rejectMaintenance } from "./database-checks.ts";
import { getRuntimeConfig, getSeedConfig } from "../../server/config/environment.ts";
import { BASELINE_VERSION } from "../../server/database/baseline.ts";
import { assertBaseline, assertEmptyDomainTables, insertBaseline } from "../../server/database/baseline-checks.ts";
import { closeAllDatabaseConnections, getDatabaseConnection } from "../../server/database/connection.ts";
import { getDatabase } from "../../server/database/orm.ts";
import { readSystemState } from "../../server/database/system-state.ts";
import { validateInstanceDataPath } from "../../server/paths/instance-path-validation.ts";
import { resolveOperationalBundlePaths } from "../../server/paths/operational-bundle-paths.ts";
import { PROJECT_ROOT } from "../../server/paths/project-root.ts";
import { hashPassword, verifyPassword } from "../../server/security/password.ts";
import { verifyDatabaseSecurityGeneration } from "../../server/security/security-generation.ts";
import { acquireOperationalLock, releaseOperationalLock } from "../../server/operations/operational-lock.ts";
import type { OperationalLock } from "../../server/operations/operational-lock.ts";

async function seed(): Promise<void> {
  let stage = "loading operational configuration, master key and seed credentials";
  let succeeded = false;
  let noOp = false;
  let operationalLock: OperationalLock | undefined;
  try {
    if (process.argv.length !== 2) throw new Error("db:seed does not accept arguments.");
    loadEnvironment();
    const runtime = getRuntimeConfig();
    const seedConfig = getSeedConfig();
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
    // Retain exclusion while asynchronous password work runs outside the transaction.
    const checkPreconditions = () => {
      const current = validateInstanceDataPath(config.dataDir);
      assertConfiguredInstancePath(config, current);
      rejectMaintenance(current, paths);
      assertHistory(database, migrations);
      assertSchema(database);
      const state = readSystemState(database);
      if (state === undefined || verifyDatabaseSecurityGeneration(config, state, runtime.authMasterKey) === undefined) {
        throw new Error("Seed requires existing system state and initialized authenticated security.");
      }
      return state;
    };

    stage = "checking schema, history, identity and initialized security";
    const initialState = checkPreconditions();
    if (initialState.initializationStatus === "READY") {
      stage = "checking baseline version and exact functional records; drift is not overwritten";
      if (initialState.baselineVersion !== BASELINE_VERSION) throw new Error("Baseline version is incompatible.");
      const storedHash = assertBaseline(database, seedConfig.adminEmail);
      stage = "verifying supplied ADMIN password against the stored hash";
      if (!await verifyPassword(seedConfig.adminPassword, storedHash)) {
        throw new Error("Supplied seed credentials do not match the baseline.");
      }
      stage = "rechecking unchanged baseline and metadata before completing the no-op";
      database.transaction(() => {
        if (!isDeepStrictEqual(checkPreconditions(), initialState) ||
          assertBaseline(database, seedConfig.adminEmail) !== storedHash) {
          throw new Error("Baseline or metadata changed during password verification.");
        }
      }, { behavior: "exclusive" });
      noOp = true;
    } else {
      stage = "checking REQUIRED metadata and empty domain tables";
      if (initialState.initializationStatus !== "REQUIRED" || initialState.baselineVersion !== null ||
        initialState.initializationCompletedAt !== null) {
        throw new Error("Initial seed requires consistent REQUIRED metadata.");
      }
      assertEmptyDomainTables(database, false);
      stage = "hashing the externally supplied ADMIN password";
      const passwordHash = await hashPassword(seedConfig.adminPassword);
      stage = "atomically inserting the baseline and transitioning REQUIRED to READY";
      database.transaction((transaction) => {
        if (!isDeepStrictEqual(checkPreconditions(), initialState)) {
          throw new Error("Technical state changed before baseline initialization.");
        }
        assertEmptyDomainTables(database, false);
        insertBaseline(transaction, initialState, seedConfig.adminEmail, passwordHash, Date.now());
        assertBaseline(database, seedConfig.adminEmail);
        rejectMaintenance(validateInstanceDataPath(config.dataDir), paths);
      }, { behavior: "exclusive" });
    }
    succeeded = true;
  } catch {
    // Do not print native errors, SQL values, hashes, credentials or environment values.
    console.error(`db:seed failed while ${stage}. No automatic repair or overwrite was attempted.`);
    process.exitCode = 1;
  } finally {
    try {
      closeAllDatabaseConnections();
    } catch {
      succeeded = false;
      process.exitCode = 1;
      console.error("db:seed failed to close database connections.");
    }
    try { if (operationalLock !== undefined) releaseOperationalLock(operationalLock); }
    catch { succeeded = false; process.exitCode = 1; console.error("db:seed failed to release operational protection."); }
  }
  if (succeeded) {
    console.log(noOp
      ? "db:seed completed; baseline matches, no changes were made."
      : "db:seed completed; deterministic baseline initialized and database is READY.");
  }
}

void seed();
