import { closeSync, openSync } from "node:fs";

import { loadEnvironment } from "../config/load-environment.ts";
import { assertCiIsolation, confirmDestruction, retainedGenerations } from "./lifecycle.ts";
import { getRuntimeConfig, getSeedConfig } from "../../server/config/environment.ts";
import { assertBaseline, insertBaseline } from "../../server/database/baseline-checks.ts";
import { closeAllDatabaseConnections } from "../../server/database/connection.ts";
import { assertConfiguredInstancePath, rejectMaintenance } from "../../server/database/database-checks.ts";
import { readSystemState } from "../../server/database/system-state.ts";
import { beginMaintenance, readOperationGeneration } from "../../server/operations/maintenance.ts";
import { inspectOperationPath, resolveOperationContext } from "../../server/operations/operation-context.ts";
import { acquireOperationalLock, assertOperationalLock, releaseOperationalLock } from "../../server/operations/operational-lock.ts";
import type { OperationalLock } from "../../server/operations/operational-lock.ts";
import { inspectDatabase, migrateNewOperationalDatabase, withOperationalDatabase } from "../../server/operations/operational-database.ts";
import { preparePendingGeneration, replaceStagedDatabase } from "../../server/operations/replacement.ts";
import { resolveOperationalBundlePaths } from "../../server/paths/operational-bundle-paths.ts";
import { validateOperationalDirectory } from "../../server/paths/operational-directory-management.ts";
import { generateSecurityIdentifier } from "../../server/security/cryptography.ts";
import { hashPassword } from "../../server/security/password.ts";

type RebuildOperation = "RESET" | "RESTORE_BASELINE";

export async function rebuildDatabase(operation: RebuildOperation): Promise<void> {
  const command = operation === "RESET" ? "db:reset" : "db:restore-baseline";
  let stage = "loading operational configuration";
  let lock: OperationalLock | undefined;
  let succeeded = false;
  try {
    const args = process.argv.slice(2);
    if (args.length > 1 || (args.length === 1 && args[0] !== "--yes")) throw new Error("Only --yes is supported.");
    const yes = args.length === 1;
    loadEnvironment();
    const runtime = getRuntimeConfig();
    const config = runtime.general;
    stage = "acquiring exclusive offline operational protection";
    lock = acquireOperationalLock("exclusive");
    const instance = assertOperationalLock(lock, true);
    assertConfiguredInstancePath(config, instance);
    const paths = resolveOperationalBundlePaths(instance);
    rejectMaintenance(instance, paths);
    validateOperationalDirectory(instance, "database");
    console.log(`Environment: ${config.environment}\nInstance ID: ${config.instanceId}\nDatabase path: ${paths.databaseFile}`);

    stage = "checking the active database/security pair and retained generation evidence";
    const source = resolveOperationContext(lock, generateSecurityIdentifier(), operation);
    const previous = readOperationGeneration(source, source.generationPath, runtime);
    const previousState = inspectDatabase(source, source.databasePath, runtime, previous);
    const known = retainedGenerations(lock, runtime);
    stage = "confirming destructive replacement; --yes requires ci and canonical GitHub Actions RUNNER_TEMP isolation";
    await confirmDestruction(config, command, yes);
    stage = "validating and hashing baseline credentials";
    const seed = operation === "RESTORE_BASELINE" ? getSeedConfig() : undefined;
    const passwordHash = seed === undefined ? undefined : await hashPassword(seed.adminPassword);

    stage = "rechecking operational paths and maintenance before staging";
    const current = assertOperationalLock(lock, true);
    rejectMaintenance(current, paths);
    if (yes) assertCiIsolation(config);
    stage = "creating maintenance state and an isolated migrated candidate";
    const context = beginMaintenance(lock, runtime, operation);
    if (inspectOperationPath(context, context.candidateDatabasePath) !== undefined) throw new Error("Candidate already exists.");
    const descriptor = openSync(context.candidateDatabasePath, "wx", 0o600);
    closeSync(descriptor);
    withOperationalDatabase(context, context.candidateDatabasePath, runtime, (database) => {
      migrateNewOperationalDatabase(database, config);
      if (readSystemState(database)?.databaseInstanceId === previousState.databaseInstanceId) throw new Error("Database identity collision.");
    });
    stage = "creating and binding a strictly newer authenticated security generation";
    const generation = preparePendingGeneration(context, runtime, known);
    if (seed !== undefined && passwordHash !== undefined) {
      stage = "atomically installing the approved deterministic baseline";
      withOperationalDatabase(context, context.candidateDatabasePath, runtime, (database) => {
        const state = readSystemState(database);
        if (state === undefined) throw new Error("Candidate system state is missing.");
        database.transaction((transaction) => {
          insertBaseline(transaction, state, seed.adminEmail, passwordHash, Date.now());
          if (assertBaseline(database, seed.adminEmail) !== passwordHash) throw new Error("Candidate ADMIN hash differs.");
        }, { behavior: "exclusive" });
      });
    }
    stage = "validating the candidate and replacing through the existing quarantine/recovery mechanism";
    inspectDatabase(context, context.candidateDatabasePath, runtime, generation, operation === "RESET" ? "REQUIRED" : "READY", true);
    replaceStagedDatabase(context, runtime);
    succeeded = true;
  } catch {
    // Never expose native errors, credentials, hashes or master-key material.
    console.error(`${command} failed while ${stage}. Existing maintenance state and artifacts were preserved; use db:recover if maintenance exists.`);
    process.exitCode = 1;
  } finally {
    try { closeAllDatabaseConnections(); }
    catch { succeeded = false; process.exitCode = 1; console.error(`${command} failed to close managed database connections.`); }
    try { if (lock !== undefined) releaseOperationalLock(lock); }
    catch { succeeded = false; process.exitCode = 1; console.error(`${command} failed to release operational protection.`); }
  }
  if (succeeded) console.log(operation === "RESET"
    ? "db:reset completed; database is REQUIRED with empty domain tables. Run db:seed, then db:verify before startup. Previous database preserved in quarantine."
    : "db:restore-baseline completed; deterministic baseline is READY. Previous database preserved in quarantine.");
}
