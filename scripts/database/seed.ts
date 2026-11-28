import path from "node:path";
import { isDeepStrictEqual } from "node:util";
import { readMigrationFiles } from "drizzle-orm/migrator";
import { getTableConfig } from "drizzle-orm/sqlite-core";

import { loadEnvironment } from "../config/load-environment.ts";
import { assertConfiguredInstancePath, assertHistory, assertOfficialMigrations, assertSchema, rejectMaintenance } from "./database-checks.ts";
import { getRuntimeConfig, getSeedConfig } from "../../server/config/environment.ts";
import { BASELINE_VERSION, baselineAdmin, baselineCategories, baselineProducts } from "../../server/database/baseline.ts";
import { closeAllDatabaseConnections, getDatabaseConnection } from "../../server/database/connection.ts";
import { getDatabase } from "../../server/database/orm.ts";
import type { ShopHubDatabase } from "../../server/database/orm.ts";
import * as schema from "../../server/database/schema/index.ts";
import { completeBaselineInitialization, readSystemState } from "../../server/database/system-state.ts";
import { validateInstanceDataPath } from "../../server/paths/instance-path-validation.ts";
import { resolveOperationalBundlePaths } from "../../server/paths/operational-bundle-paths.ts";
import { PROJECT_ROOT } from "../../server/paths/project-root.ts";
import { hashPassword, verifyPassword } from "../../server/security/password.ts";
import { verifyDatabaseSecurityGeneration } from "../../server/security/security-generation.ts";

function assertEmptyDomainTables(database: ShopHubDatabase, baselineOnly: boolean): void {
  for (const table of Object.values(schema)) {
    if (table === schema.shophubSystemState) continue;
    if (baselineOnly && (table === schema.categories || table === schema.products || table === schema.users)) continue;
    // Table names originate only from the approved schema.
    const { name } = getTableConfig(table);
    if (database.get(`SELECT 1 FROM "${name}" LIMIT 1`) !== undefined) {
      throw new Error("Seed requires empty domain tables outside the expected baseline.");
    }
  }
}

function assertExactRows<T extends { id: string }>(actual: readonly T[], expected: readonly T[]): void {
  const byId = new Map(actual.map((row) => [row.id, row]));
  if (actual.length !== expected.length || expected.some((row) => !isDeepStrictEqual(byId.get(row.id), row))) {
    throw new Error("Stored functional records differ from the expected baseline.");
  }
}

function assertBaseline(database: ShopHubDatabase, adminEmail: string): string {
  assertEmptyDomainTables(database, true);
  assertExactRows(database.select().from(schema.categories).all(), baselineCategories);
  assertExactRows(database.select().from(schema.products).all(), baselineProducts);
  const admins = database.select().from(schema.users).all();
  if (admins.length !== 1) throw new Error("Baseline requires exactly one user.");
  const passwordHash = admins[0].passwordHash;
  assertExactRows(admins, [{ ...baselineAdmin, emailNormalized: adminEmail, passwordHash }]);
  return passwordHash;
}

async function seed(): Promise<void> {
  let stage = "loading operational configuration, master key and seed credentials";
  let succeeded = false;
  let noOp = false;
  try {
    if (process.argv.length !== 2) throw new Error("db:seed does not accept arguments.");
    loadEnvironment();
    const runtime = getRuntimeConfig();
    const seedConfig = getSeedConfig();
    const config = runtime.general;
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
        transaction.insert(schema.categories).values([...baselineCategories]).run();
        transaction.insert(schema.products).values([...baselineProducts]).run();
        transaction.insert(schema.users).values({
          ...baselineAdmin,
          emailNormalized: seedConfig.adminEmail,
          passwordHash,
        }).run();
        completeBaselineInitialization(transaction, initialState, BASELINE_VERSION, Date.now());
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
  }
  if (succeeded) {
    console.log(noOp
      ? "db:seed completed; baseline matches, no changes were made."
      : "db:seed completed; deterministic baseline initialized and database is READY.");
  }
}

void seed();
