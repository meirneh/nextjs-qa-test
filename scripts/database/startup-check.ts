import { loadEnvironment } from "../config/load-environment.ts";
import { checkDatabaseReadiness, DatabaseReadinessError } from "../../server/database/readiness.ts";
import { acquireOperationalLock, releaseOperationalLock } from "../../server/operations/operational-lock.ts";
import type { OperationalLock } from "../../server/operations/operational-lock.ts";

let stage = "selecting the startup environment";
let lock: OperationalLock | undefined;
try {
  const mode = process.argv[2];
  if (process.argv.length !== 3 || (mode !== "development" && mode !== "production")) {
    throw new Error("Startup readiness requires exactly one development or production argument.");
  }
  Object.assign(process.env, { NODE_ENV: mode });
  stage = "loading the startup environment";
  loadEnvironment();
  lock = acquireOperationalLock("shared");
  stage = "checking operational database readiness";
  checkDatabaseReadiness();
  console.log("Startup readiness completed; database is operationally READY.");
} catch (error) {
  console.error(`Startup readiness failed while ${stage}. Application startup is blocked; no automatic repair was attempted.`);
  if (error instanceof DatabaseReadinessError) console.error(error.message);
  process.exitCode = 1;
} finally {
  try { if (lock !== undefined) releaseOperationalLock(lock); }
  catch { process.exitCode = 1; console.error("Startup readiness failed to release operational protection."); }
}
