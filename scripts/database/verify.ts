import { loadEnvironment } from "../config/load-environment.ts";
import { checkDatabaseReadiness, DatabaseReadinessError } from "../../server/database/readiness.ts";
import { acquireOperationalLock, releaseOperationalLock } from "../../server/operations/operational-lock.ts";
import type { OperationalLock } from "../../server/operations/operational-lock.ts";

let stage = "loading operational configuration";
let operationalLock: OperationalLock | undefined;
let succeeded = false;
try {
  if (process.argv.length !== 2) throw new Error("db:verify does not accept arguments.");
  loadEnvironment();
  stage = "acquiring shared operational protection";
  operationalLock = acquireOperationalLock("shared");
  stage = "checking operational database readiness";
  checkDatabaseReadiness((connection) => {
    stage = "checking SQLite integrity";
    const integrity = connection.pragma("integrity_check") as { integrity_check: string }[];
    if (integrity.length !== 1 || integrity[0].integrity_check !== "ok") {
      throw new Error("SQLite integrity verification failed.");
    }
    stage = "checking foreign-key consistency";
    const foreignKeys = connection.pragma("foreign_key_check") as unknown[];
    if (foreignKeys.length !== 0) throw new Error("Foreign-key verification failed.");
    stage = "completing operational readiness and connection cleanup";
  });
  succeeded = true;
} catch (error) {
  console.error(`db:verify failed while ${stage}. No automatic repair was attempted.`);
  if (error instanceof DatabaseReadinessError) console.error(error.message);
  process.exitCode = 1;
} finally {
  try { if (operationalLock !== undefined) releaseOperationalLock(operationalLock); }
  catch { succeeded = false; process.exitCode = 1; console.error("db:verify failed to release operational protection."); }
}
if (succeeded) console.log("db:verify completed; database is operationally READY and integrity checks passed.");
