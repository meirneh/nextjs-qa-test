import { closeSync, constants, fstatSync, lstatSync, openSync } from "node:fs";
import type { Stats } from "node:fs";
import Database from "better-sqlite3";

// eslint-disable-next-line no-restricted-imports -- CLI/preload consumers cannot load the server-only configuration barrel.
import { getDatabaseConfig, getGeneralConfig } from "../config/environment.ts";
import { assertConfiguredInstancePath } from "../database/database-checks.ts";
import { validateInstanceDataPath } from "../paths/instance-path-validation.ts";
import type { ValidatedInstanceDataPath } from "../paths/instance-path-validation.ts";
import { resolveOperationalBundlePaths } from "../paths/operational-bundle-paths.ts";
import { ensureOperationalDirectory, validateOperationalDirectory } from "../paths/operational-directory-management.ts";

export type OperationalLockMode = "shared" | "exclusive";
declare const lockBrand: unique symbol;
export type OperationalLock = Readonly<{ [lockBrand]: true }>;
interface HeldLock {
  readonly connection: Database.Database;
  readonly instance: ValidatedInstanceDataPath;
  readonly identity: Stats;
  readonly mode: OperationalLockMode;
}
const heldLocks = new WeakMap<OperationalLock, HeldLock>();

function assertFile(stats: Stats): void {
  if (!stats.isFile() || stats.isSymbolicLink() || stats.nlink !== 1) {
    throw new Error("Operational lock files must be regular files without links.");
  }
}

function sameIdentity(left: Stats, right: Stats): boolean {
  return left.dev === right.dev && left.ino === right.ino && left.birthtimeMs === right.birthtimeMs;
}

export function acquireOperationalLock(mode: OperationalLockMode): OperationalLock {
  return openOperationalLock(mode, false);
}

// Only explicit instance initialization (db:migrate) may create lock infrastructure.
export function initializeOperationalLock(): OperationalLock {
  return openOperationalLock("exclusive", true);
}

function openOperationalLock(mode: OperationalLockMode, initialize: boolean): OperationalLock {
  if (mode !== "shared" && mode !== "exclusive") throw new TypeError("Invalid operational lock mode.");
  let connection: Database.Database | undefined;
  try {
    const config = getGeneralConfig();
    const instance = validateInstanceDataPath(config.dataDir);
    assertConfiguredInstancePath(config, instance);
    if (initialize) ensureOperationalDirectory(instance, "state");
    const current = validateInstanceDataPath(config.dataDir);
    const paths = resolveOperationalBundlePaths(current);
    validateOperationalDirectory(current, "state");
    let descriptor: number;
    try {
      descriptor = initialize
        ? openSync(paths.operationalLockFile, "wx", 0o600)
        : openSync(paths.operationalLockFile, constants.O_RDONLY | (constants.O_NOFOLLOW ?? 0));
    } catch (error) {
      if (!initialize || error === null || typeof error !== "object" || !("code" in error) || error.code !== "EEXIST") throw error;
      descriptor = openSync(paths.operationalLockFile, constants.O_RDONLY | (constants.O_NOFOLLOW ?? 0));
    }
    let identity: Stats;
    try {
      identity = fstatSync(descriptor);
      assertFile(identity);
      const named = lstatSync(paths.operationalLockFile);
      assertFile(named);
      if (!sameIdentity(identity, named)) throw new Error("Operational lock file changed.");
    } finally { closeSync(descriptor); }
    for (const suffix of ["-journal", "-wal", "-shm"]) {
      try {
        assertFile(lstatSync(`${paths.operationalLockFile}${suffix}`));
        if (suffix !== "-journal") throw new Error("Operational locking prohibits WAL sidecars.");
      } catch (error) {
        if (error === null || typeof error !== "object" || !("code" in error) || error.code !== "ENOENT") throw error;
      }
    }
    connection = new Database(paths.operationalLockFile, {
      fileMustExist: true, readonly: mode === "shared", timeout: getDatabaseConfig().sqliteBusyTimeoutMs,
    });
    if (connection.pragma("journal_mode", { simple: true }) !== "delete") {
      throw new Error("Operational locking requires DELETE rollback journal mode.");
    }
    connection.pragma("synchronous = FULL");
    const initialized = connection.prepare("SELECT name FROM sqlite_schema WHERE type = 'table' AND name = 'operational_lock'").get();
    if (initialized === undefined) {
      if (!initialize) throw new Error("The operational lock must be explicitly initialized through db:migrate.");
      // All contenders may observe an empty file; SQLite serializes initialization.
      connection.exec("BEGIN EXCLUSIVE");
      try {
        const objects = connection.prepare("SELECT name FROM sqlite_schema WHERE name NOT LIKE 'sqlite_%'").all() as { name: string }[];
        if (objects.some((entry) => entry.name !== "operational_lock")) throw new Error("Unrecognized operational lock database.");
        connection.exec("CREATE TABLE IF NOT EXISTS operational_lock (id INTEGER PRIMARY KEY CHECK (id = 1)); INSERT OR IGNORE INTO operational_lock VALUES (1); COMMIT;");
      } catch (error) {
        if (connection.inTransaction) connection.exec("ROLLBACK");
        throw error;
      }
    }
    connection.exec(mode === "exclusive" ? "BEGIN EXCLUSIVE" : "BEGIN");
    // BEGIN alone is insufficient: this materialized read acquires a shared lock.
    const rows = connection.prepare("SELECT id FROM operational_lock").all() as { id: number }[];
    if (rows.length !== 1 || rows[0].id !== 1) throw new Error("Invalid operational lock database.");
    const objects = connection.prepare("SELECT name, type FROM sqlite_schema WHERE name NOT LIKE 'sqlite_%'").all() as { name: string; type: string }[];
    const columns = connection.prepare("SELECT name, type, pk FROM pragma_table_info('operational_lock')").all() as { name: string; type: string; pk: number }[];
    if (objects.length !== 1 || objects[0].name !== "operational_lock" || objects[0].type !== "table" ||
      columns.length !== 1 || columns[0].name !== "id" || columns[0].type !== "INTEGER" || columns[0].pk !== 1) {
      throw new Error("Unrecognized operational lock schema.");
    }
    validateOperationalDirectory(current, "state");
    const named = lstatSync(paths.operationalLockFile);
    assertFile(named);
    if (!sameIdentity(identity, named)) throw new Error("Operational lock file changed during acquisition.");
    const token = Object.freeze({}) as OperationalLock;
    heldLocks.set(token, { connection, instance: current, identity, mode });
    return token;
  } catch {
    try { connection?.close(); } catch { /* Process termination also releases OS locks. */ }
    throw new Error("Operational lock acquisition failed; another operation may be active or the lock state is unsafe.");
  }
}

export function assertOperationalLock(lock: OperationalLock, exclusive = false): ValidatedInstanceDataPath {
  const held = heldLocks.get(lock);
  if (held === undefined || !held.connection.open || !held.connection.inTransaction || (exclusive && held.mode !== "exclusive")) {
    throw new Error("A live compatible operational lock is required.");
  }
  const current = validateInstanceDataPath(held.instance.absolutePath);
  if (current.canonicalPath !== held.instance.canonicalPath) throw new Error("Operational instance changed.");
  validateOperationalDirectory(current, "state");
  const named = lstatSync(resolveOperationalBundlePaths(current).operationalLockFile);
  assertFile(named);
  if (!sameIdentity(held.identity, named)) throw new Error("Operational lock identity changed.");
  return current;
}

export function releaseOperationalLock(lock: OperationalLock): void {
  const held = heldLocks.get(lock);
  if (held === undefined) throw new Error("The operational lock is not held.");
  // Never unlink, replace or truncate the helper database to release a lock.
  held.connection.close();
  if (held.connection.open) throw new Error("Operational lock release failed.");
  heldLocks.delete(lock);
}
