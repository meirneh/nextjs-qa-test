import { loadEnvironment } from "../config/load-environment.ts";
import { assertCiIsolation, confirmDestruction, retainedGenerations } from "./lifecycle.ts";
import { getRuntimeConfig } from "../../server/config/environment.ts";
import { closeAllDatabaseConnections } from "../../server/database/connection.ts";
import { assertConfiguredInstancePath, rejectMaintenance } from "../../server/database/database-checks.ts";
import { backupChecksum, validateBackup } from "../../server/operations/backup.ts";
import { beginMaintenance, readOperationGeneration } from "../../server/operations/maintenance.ts";
import { copyOperationFile, resolveOperationContext } from "../../server/operations/operation-context.ts";
import { inspectDatabase } from "../../server/operations/operational-database.ts";
import { acquireOperationalLock, assertOperationalLock, releaseOperationalLock } from "../../server/operations/operational-lock.ts";
import type { OperationalLock } from "../../server/operations/operational-lock.ts";
import { preparePendingGeneration, replaceStagedDatabase } from "../../server/operations/replacement.ts";
import { resolveOperationalBundlePaths } from "../../server/paths/operational-bundle-paths.ts";
import { generateSecurityIdentifier } from "../../server/security/cryptography.ts";

async function restore(): Promise<void> {
  let lock: OperationalLock | undefined;
  let succeeded = false;
  let stage = "loading operational configuration and selecting a backup ID";
  try {
    const args = process.argv.slice(2);
    if ((args.length !== 1 && args.length !== 2) || (args.length === 2 && args[1] !== "--yes")) {
      throw new Error("Use db:restore -- <backupId> [--yes].");
    }
    const backupId = args[0];
    const yes = args.length === 2;
    loadEnvironment();
    const runtime = getRuntimeConfig();
    const config = runtime.general;
    stage = "acquiring exclusive offline protection and checking paths and maintenance";
    lock = acquireOperationalLock("exclusive");
    const instance = assertOperationalLock(lock, true);
    assertConfiguredInstancePath(config, instance);
    const paths = resolveOperationalBundlePaths(instance);
    rejectMaintenance(instance, paths);
    const source = resolveOperationContext(lock, generateSecurityIdentifier(), "RESTORE", backupId);
    console.log(`Environment: ${config.environment}\nInstance ID: ${config.instanceId}\nDatabase path: ${paths.databaseFile}\nBackup ID: ${backupId}`);
    stage = "validating the active pair, backup manifest, checksum, schema and readiness";
    inspectDatabase(source, source.databasePath, runtime, readOperationGeneration(source, source.generationPath, runtime));
    const manifest = validateBackup(source, runtime);
    const known = retainedGenerations(lock, runtime);
    stage = "confirming destructive replacement; --yes requires ci and canonical GitHub Actions RUNNER_TEMP isolation";
    await confirmDestruction(config, "db:restore", yes);
    rejectMaintenance(assertOperationalLock(lock, true), paths);
    if (yes) assertCiIsolation(config);
    closeAllDatabaseConnections();
    stage = "creating maintenance state and copying the selected backup into staging";
    const context = beginMaintenance(lock, runtime, "RESTORE", backupId);
    copyOperationFile(context, context.backupDatabasePath, context.candidateDatabasePath);
    // Confirmation is asynchronous: prove the copied bytes still match the validated manifest.
    if (backupChecksum(context, context.candidateDatabasePath) !== manifest.checksumSha256) throw new Error("Backup changed before candidate preparation.");
    stage = "rotating security and transactionally removing sessions and guest carts";
    // Existing binding removes sessions and guest carts; FK cascade removes their items.
    const generation = preparePendingGeneration(context, runtime, known);
    stage = "validating READY candidate and replacing through the existing quarantine/recovery mechanism";
    inspectDatabase(context, context.candidateDatabasePath, runtime, generation, "READY", true);
    replaceStagedDatabase(context, runtime);
    succeeded = true;
  } catch {
    console.error(`db:restore failed while ${stage}. Existing maintenance state and artifacts were preserved; use db:recover if maintenance exists.`);
    process.exitCode = 1;
  } finally {
    try { closeAllDatabaseConnections(); }
    catch { succeeded = false; process.exitCode = 1; console.error("db:restore failed to close managed database connections."); }
    try { if (lock !== undefined) releaseOperationalLock(lock); }
    catch { succeeded = false; process.exitCode = 1; console.error("db:restore failed to release operational protection."); }
  }
  if (succeeded) console.log("db:restore completed; database is READY with a new security generation. Original backup and previous database in quarantine were preserved.");
}

void restore();
