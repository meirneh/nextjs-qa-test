import { loadEnvironment } from "../config/load-environment.ts";
import { getRuntimeConfig } from "../../server/config/environment.ts";
import { closeAllDatabaseConnections } from "../../server/database/connection.ts";
import { acquireOperationalLock, releaseOperationalLock } from "../../server/operations/operational-lock.ts";
import type { OperationalLock } from "../../server/operations/operational-lock.ts";
import { recoverMaintenance } from "../../server/operations/recovery.ts";

let lock: OperationalLock | undefined;
let succeeded = false;
try {
  const args = process.argv.slice(2);
  let confirmedOperation: string | undefined;
  if (args.length !== 0) {
    if (args.length !== 2 || args[0] !== "--use-previous" || !/^--confirm-operation=[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/.test(args[1])) {
      throw new Error("Use db:recover without arguments, or --use-previous --confirm-operation=<operation-id>.");
    }
    confirmedOperation = args[1].slice("--confirm-operation=".length);
  }
  loadEnvironment();
  const runtime = getRuntimeConfig();
  lock = acquireOperationalLock("exclusive");
  recoverMaintenance(lock, runtime, confirmedOperation);
  succeeded = true;
} catch {
  console.error("db:recover failed. Operational evidence was preserved and startup remains blocked while maintenance state exists.");
  console.error("Previous-data recovery requires --use-previous --confirm-operation=<operation-id>; it always creates a new generation.");
  process.exitCode = 1;
} finally {
  try { closeAllDatabaseConnections(); }
  catch { succeeded = false; process.exitCode = 1; console.error("db:recover failed to close managed database connections."); }
  try { if (lock !== undefined) releaseOperationalLock(lock); }
  catch { succeeded = false; process.exitCode = 1; console.error("db:recover failed to release operational protection."); }
}
if (succeeded) console.log("db:recover completed; the final database/security pair was checked and quarantine was preserved.");
