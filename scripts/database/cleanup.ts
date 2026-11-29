import { loadEnvironment } from "../config/load-environment.ts";
import { getRuntimeConfig } from "../../server/config/environment.ts";
import { closeAllDatabaseConnections } from "../../server/database/connection.ts";
import { assertConfiguredInstancePath, rejectMaintenance } from "../../server/database/database-checks.ts";
import { getDatabase } from "../../server/database/orm.ts";
import { checkDatabaseReadiness, DatabaseReadinessError } from "../../server/database/readiness.ts";
import { CleanupBatchError, cleanupDatabase } from "../../server/operations/cleanup.ts";
import type { CleanupCounts } from "../../server/operations/cleanup.ts";
import { acquireOperationalLock, assertOperationalLock, releaseOperationalLock } from "../../server/operations/operational-lock.ts";
import type { OperationalLock } from "../../server/operations/operational-lock.ts";
import { resolveOperationalBundlePaths } from "../../server/paths/operational-bundle-paths.ts";

let lock: OperationalLock | undefined;
let counts: CleanupCounts = { sessions: 0, "guest-carts": 0 };
let succeeded = false;
let stage = "validating the explicit scope: sessions, guest-carts or all";
try {
  const args = process.argv.slice(2);
  const scope = args[0];
  if (args.length !== 1 || (scope !== "sessions" && scope !== "guest-carts" && scope !== "all")) {
    throw new Error("Use db:cleanup -- sessions|guest-carts|all without additional arguments.");
  }
  stage = "loading operational configuration";
  loadEnvironment();
  const runtime = getRuntimeConfig();
  stage = "acquiring shared operational protection and checking paths and maintenance";
  lock = acquireOperationalLock("shared");
  const instance = assertOperationalLock(lock);
  assertConfiguredInstancePath(runtime.general, instance);
  const paths = resolveOperationalBundlePaths(instance);
  rejectMaintenance(instance, paths);
  stage = "checking database readiness";
  checkDatabaseReadiness();
  stage = "opening the existing online database and rechecking maintenance";
  const database = getDatabase("existing");
  rejectMaintenance(assertOperationalLock(lock), paths);
  stage = "processing bounded cleanup batches";
  counts = cleanupDatabase(database, scope, Date.now());
  succeeded = true;
} catch (error) {
  if (error instanceof CleanupBatchError) {
    counts = error.counts;
    console.error(`db:cleanup failed in scope ${error.scope}. The batch was rolled back; earlier committed batches were preserved.`);
  } else {
    console.error(`db:cleanup failed while ${stage}.`);
    if (error instanceof DatabaseReadinessError) console.error(error.message);
  }
  process.exitCode = 1;
} finally {
  try { closeAllDatabaseConnections(); }
  catch { succeeded = false; process.exitCode = 1; console.error("db:cleanup failed to close managed database connections."); }
  try { if (lock !== undefined) releaseOperationalLock(lock); }
  catch { succeeded = false; process.exitCode = 1; console.error("db:cleanup failed to release operational protection."); }
}
const summary = `Committed primary deletions: sessions=${counts.sessions}, guest-carts=${counts["guest-carts"]}.`;
if (succeeded) console.log(`db:cleanup completed. ${summary}`);
else console.error(`db:cleanup did not complete. ${summary}`);
