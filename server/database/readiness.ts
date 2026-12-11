import { lstatSync } from "node:fs";
import path from "node:path";
import Database from "better-sqlite3";
import { drizzle } from "drizzle-orm/better-sqlite3";
import { readMigrationFiles } from "drizzle-orm/migrator";

import { getRuntimeConfig } from "../config/environment.ts";
import { validateInstanceDataPath } from "../paths/instance-path-validation.ts";
import { resolveOperationalBundlePaths } from "../paths/operational-bundle-paths.ts";
import { validateOperationalDirectory } from "../paths/operational-directory-management.ts";
import { PROJECT_ROOT } from "../paths/project-root.ts";
import { verifyDatabaseSecurityGeneration } from "../security/security-generation.ts";
import { assertActiveAdministrator, assertReadyMetadata } from "./readiness-checks.ts";
import { assertConfiguredInstancePath, assertHistory, assertOfficialMigrations, assertSchema, entryExists, rejectMaintenance } from "./database-checks.ts";
import * as schema from "./schema/index.ts";
import { readSystemState } from "./system-state.ts";

export type DatabaseReadinessState = "DOWN" | "NOT_READY";

type ReadinessStage = Readonly<{
  description: string;
  state: DatabaseReadinessState;
}>;

export class DatabaseReadinessError extends Error {
  readonly state: DatabaseReadinessState;

  constructor(message: string, state: DatabaseReadinessState) {
    super(message);
    this.name = "DatabaseReadinessError";
    this.state = state;
  }
}

// Node-only core shared by CLI and future startup; callers load their environment first.
// Optional explicit checks must be synchronous; the connection never escapes this call.
export function checkDatabaseReadiness(
  additionalChecks?: (connection: Database.Database) => void,
): void {
  let stage: ReadinessStage = {
    description: "validating runtime configuration",
    state: "NOT_READY",
  };
  let connection: Database.Database | undefined;
  let failure: DatabaseReadinessError | undefined;
  try {
    const runtime = getRuntimeConfig();
    const config = runtime.general;
    stage = {
      description: "validating canonical instance paths and maintenance boundary",
      state: "NOT_READY",
    };
    const instance = validateInstanceDataPath(config.dataDir);
    assertConfiguredInstancePath(config, instance);
    const paths = resolveOperationalBundlePaths(instance);
    validateOperationalDirectory(instance, "database");
    rejectMaintenance(instance, paths);

    stage = {
      description: "validating existing database and SQLite sidecar paths",
      state: "DOWN",
    };
    for (const file of [paths.databaseFile, paths.databaseWalFile, paths.databaseShmFile]) {
      if (file !== paths.databaseFile && !entryExists(file)) continue;
      const stats = lstatSync(file);
      if (stats.isSymbolicLink() || !stats.isFile()) {
        throw new Error("SQLite paths must be regular files without symbolic links.");
      }
    }

    stage = {
      description: "reading official migration artifacts",
      state: "NOT_READY",
    };
    const migrations = readMigrationFiles({ migrationsFolder: path.join(PROJECT_ROOT, "database", "migrations") });
    assertOfficialMigrations(migrations);
    stage = {
      description: "opening a dedicated existing read-only database",
      state: "DOWN",
    };
    connection = new Database(paths.databaseFile, {
      readonly: true,
      fileMustExist: true,
      timeout: runtime.sqliteBusyTimeoutMs,
    });
    const database = drizzle(connection, { schema });
    const readConnection = connection;

    // A deferred read transaction keeps database checks on one WAL-compatible snapshot.
    readConnection.transaction(() => {
      stage = {
        description: "checking migration history and schema compatibility",
        state: "NOT_READY",
      };
      assertHistory(database, migrations);
      assertSchema(database);
      stage = {
        description: "checking database identity, master key and authenticated security generation",
        state: "NOT_READY",
      };
      const state = readSystemState(database);
      if (state === undefined || verifyDatabaseSecurityGeneration(config, state, runtime.authMasterKey) === undefined) {
        throw new Error("Initialized database identity and security are required.");
      }
      stage = {
        description: "checking READY status, baseline version and initialization timestamp",
        state: "NOT_READY",
      };
      assertReadyMetadata(state);
      stage = {
        description: "checking for an active ADMIN",
        state: "NOT_READY",
      };
      assertActiveAdministrator(database);

      stage = {
        description: "running explicit additional read-only checks",
        state: "NOT_READY",
      };
      additionalChecks?.(readConnection);
      stage = {
        description: "rechecking canonical paths and maintenance boundary",
        state: "NOT_READY",
      };
      const current = validateInstanceDataPath(config.dataDir);
      if (current.canonicalPath !== instance.canonicalPath) {
        throw new Error("The canonical instance path changed during readiness checks.");
      }
      assertConfiguredInstancePath(config, current);
      validateOperationalDirectory(current, "database");
      rejectMaintenance(current, paths);
      stage = {
        description: "completing the read-only snapshot",
        state: "NOT_READY",
      };
    }).deferred();
  } catch {
    // Native errors, SQL values and configuration values never enter diagnostics.
    failure = new DatabaseReadinessError(`Database readiness failed while ${stage.description}.`, stage.state);
  } finally {
    try {
      connection?.close();
    } catch {
      failure = new DatabaseReadinessError(
        failure === undefined
          ? "Database readiness failed to close its dedicated connection."
          : `${failure.message} Dedicated connection cleanup also failed.`,
        failure?.state ?? "NOT_READY",
      );
    }
  }
  if (failure !== undefined) throw failure;
}
