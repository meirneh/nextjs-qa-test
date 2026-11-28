import { lstatSync } from "node:fs";
import path from "node:path";
import Database from "better-sqlite3";
import { and, eq, isNull } from "drizzle-orm";
import { drizzle } from "drizzle-orm/better-sqlite3";
import { readMigrationFiles } from "drizzle-orm/migrator";

import { getRuntimeConfig } from "../config/environment.ts";
import { validateInstanceDataPath } from "../paths/instance-path-validation.ts";
import { resolveOperationalBundlePaths } from "../paths/operational-bundle-paths.ts";
import { validateOperationalDirectory } from "../paths/operational-directory-management.ts";
import { PROJECT_ROOT } from "../paths/project-root.ts";
import { verifyDatabaseSecurityGeneration } from "../security/security-generation.ts";
import { BASELINE_VERSION } from "./baseline.ts";
import { assertConfiguredInstancePath, assertHistory, assertOfficialMigrations, assertSchema, entryExists, rejectMaintenance } from "./database-checks.ts";
import * as schema from "./schema/index.ts";
import { readSystemState } from "./system-state.ts";

export class DatabaseReadinessError extends Error {
  constructor(message: string) {
    super(message);
    this.name = "DatabaseReadinessError";
  }
}

// Node-only core shared by CLI and future startup; callers load their environment first.
// Optional explicit checks must be synchronous; the connection never escapes this call.
export function checkDatabaseReadiness(
  additionalChecks?: (connection: Database.Database) => void,
): void {
  let stage = "validating runtime configuration";
  let connection: Database.Database | undefined;
  let failure: DatabaseReadinessError | undefined;
  try {
    const runtime = getRuntimeConfig();
    const config = runtime.general;
    stage = "validating canonical instance paths and maintenance boundary";
    const instance = validateInstanceDataPath(config.dataDir);
    assertConfiguredInstancePath(config, instance);
    const paths = resolveOperationalBundlePaths(instance);
    validateOperationalDirectory(instance, "database");
    rejectMaintenance(instance, paths);

    stage = "validating existing database and SQLite sidecar paths";
    for (const file of [paths.databaseFile, paths.databaseWalFile, paths.databaseShmFile]) {
      if (file !== paths.databaseFile && !entryExists(file)) continue;
      const stats = lstatSync(file);
      if (stats.isSymbolicLink() || !stats.isFile()) {
        throw new Error("SQLite paths must be regular files without symbolic links.");
      }
    }

    stage = "reading official migration artifacts";
    const migrations = readMigrationFiles({ migrationsFolder: path.join(PROJECT_ROOT, "database", "migrations") });
    assertOfficialMigrations(migrations);
    stage = "opening a dedicated existing read-only database";
    connection = new Database(paths.databaseFile, {
      readonly: true,
      fileMustExist: true,
      timeout: runtime.sqliteBusyTimeoutMs,
    });
    const database = drizzle(connection, { schema });
    const readConnection = connection;

    // A deferred read transaction keeps database checks on one WAL-compatible snapshot.
    readConnection.transaction(() => {
      stage = "checking migration history and schema compatibility";
      assertHistory(database, migrations);
      assertSchema(database);
      stage = "checking database identity, master key and authenticated security generation";
      const state = readSystemState(database);
      if (state === undefined || verifyDatabaseSecurityGeneration(config, state, runtime.authMasterKey) === undefined) {
        throw new Error("Initialized database identity and security are required.");
      }
      stage = "checking READY status, baseline version and initialization timestamp";
      if (
        state.initializationStatus !== "READY" || state.baselineVersion !== BASELINE_VERSION ||
        state.initializationCompletedAt === null || state.initializationCompletedAt > Date.now()
      ) {
        throw new Error("Database initialization metadata is not operationally ready.");
      }
      stage = "checking for an active ADMIN";
      const admin = database.select({ id: schema.users.id }).from(schema.users).where(and(
        eq(schema.users.role, "ADMIN"),
        isNull(schema.users.deactivatedAt),
      )).limit(1).get();
      if (admin === undefined) throw new Error("An active ADMIN is required.");

      stage = "running explicit additional read-only checks";
      additionalChecks?.(readConnection);
      stage = "rechecking canonical paths and maintenance boundary";
      const current = validateInstanceDataPath(config.dataDir);
      if (current.canonicalPath !== instance.canonicalPath) {
        throw new Error("The canonical instance path changed during readiness checks.");
      }
      assertConfiguredInstancePath(config, current);
      validateOperationalDirectory(current, "database");
      rejectMaintenance(current, paths);
      stage = "completing the read-only snapshot";
    }).deferred();
  } catch {
    // Native errors, SQL values and configuration values never enter diagnostics.
    failure = new DatabaseReadinessError(`Database readiness failed while ${stage}.`);
  } finally {
    try {
      connection?.close();
    } catch {
      failure = new DatabaseReadinessError(failure === undefined
        ? "Database readiness failed to close its dedicated connection."
        : `${failure.message} Dedicated connection cleanup also failed.`);
    }
  }
  if (failure !== undefined) throw failure;
}
