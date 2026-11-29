import { loadEnvironment } from "../config/load-environment.ts";
import { getRuntimeConfig } from "../../server/config/environment.ts";
import { closeAllDatabaseConnections } from "../../server/database/connection.ts";
import { assertConfiguredInstancePath, rejectMaintenance } from "../../server/database/database-checks.ts";
import { createBackup } from "../../server/operations/backup.ts";
import { resolveOperationContext } from "../../server/operations/operation-context.ts";
import { acquireOperationalLock, assertOperationalLock, releaseOperationalLock } from "../../server/operations/operational-lock.ts";
import type { OperationalLock } from "../../server/operations/operational-lock.ts";
import { resolveOperationalBundlePaths } from "../../server/paths/operational-bundle-paths.ts";
import { generateSecurityIdentifier } from "../../server/security/cryptography.ts";

let lock: OperationalLock | undefined;
let backupId: string | undefined;
let succeeded = false;
let stage = "loading operational configuration";
try {
  if (process.argv.length !== 2) throw new Error("db:backup does not accept arguments.");
  loadEnvironment();
  const runtime = getRuntimeConfig();
  stage = "acquiring exclusive offline operational protection and checking maintenance";
  lock = acquireOperationalLock("exclusive");
  const instance = assertOperationalLock(lock, true);
  assertConfiguredInstancePath(runtime.general, instance);
  rejectMaintenance(instance, resolveOperationalBundlePaths(instance));
  closeAllDatabaseConnections();
  backupId = generateSecurityIdentifier();
  const context = resolveOperationContext(lock, backupId, "RESTORE");
  stage = "checking the active pair, checkpointing, copying and publishing a validated backup";
  createBackup(context, runtime);
  succeeded = true;
} catch {
  console.error(`db:backup failed while ${stage}. Incomplete private backup artifacts were preserved; no automatic cleanup was attempted.`);
  process.exitCode = 1;
} finally {
  try { closeAllDatabaseConnections(); }
  catch { succeeded = false; process.exitCode = 1; console.error("db:backup failed to close managed database connections."); }
  try { if (lock !== undefined) releaseOperationalLock(lock); }
  catch { succeeded = false; process.exitCode = 1; console.error("db:backup failed to release operational protection."); }
}
if (succeeded) console.log(`db:backup completed; backup ID: ${backupId}. The checksum verifies file integrity, not authenticity.`);
