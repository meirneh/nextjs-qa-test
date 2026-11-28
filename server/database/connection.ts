import { lstatSync } from "node:fs";
import type { Stats } from "node:fs";
import Database from "better-sqlite3";

// Share the Node-only core with CLI consumers without importing the server-only barrel.
import { getDatabaseConfig } from "../config/environment.ts";
import type { DatabaseConfig } from "../config/environment.ts";
import { validateInstanceDataPath } from "../paths/instance-path-validation.ts";
import type { ValidatedInstanceDataPath } from "../paths/instance-path-validation.ts";
import { resolveOperationalBundlePaths } from "../paths/operational-bundle-paths.ts";
import type { OperationalBundlePaths } from "../paths/operational-bundle-paths.ts";
import {
  ensureOperationalDirectory,
  validateOperationalDirectory,
} from "../paths/operational-directory-management.ts";

export type DatabaseOpeningMode = "existing" | "create-if-missing";

interface ConnectionEntry {
  readonly connection: Database.Database;
  readonly sqliteBusyTimeoutMs: number;
}

interface ConnectionRegistry {
  readonly available: Map<string, ConnectionEntry>;
  readonly pendingCleanup: Map<string, ConnectionEntry>;
}

interface DatabaseContext {
  readonly config: DatabaseConfig;
  readonly instancePath: ValidatedInstanceDataPath;
  readonly paths: OperationalBundlePaths;
}

function getConnectionRegistry(): ConnectionRegistry {
  const key = Symbol.for("shophub.database.connection-registry");
  const context = globalThis as typeof globalThis & {
    [key: symbol]: ConnectionRegistry | undefined;
  };
  return context[key] ??= {
    available: new Map<string, ConnectionEntry>(),
    pendingCleanup: new Map<string, ConnectionEntry>(),
  };
}

function resolveDatabaseContext(): DatabaseContext {
  try {
    const config = getDatabaseConfig();
    const instancePath = validateInstanceDataPath(config.dataDir);
    const paths = resolveOperationalBundlePaths(instancePath);
    return { config, instancePath, paths };
  } catch {
    throw new Error("Database configuration or instance path validation failed.");
  }
}

function validateDatabaseFile(
  filePath: string,
  label: "database" | "WAL" | "SHM",
  required: boolean,
): void {
  let stats: Stats;
  try {
    stats = lstatSync(filePath);
  } catch (error) {
    if (
      error !== null && typeof error === "object" &&
      "code" in error && error.code === "ENOENT"
    ) {
      if (!required) return;
      throw new Error(`The ${label} file must already exist.`);
    }
    throw new Error(`The ${label} file could not be inspected safely.`);
  }
  if (stats.isSymbolicLink() || !stats.isFile()) {
    throw new Error(`The ${label} file must be a regular file without symbolic links.`);
  }
}

function prepareDatabasePaths(context: DatabaseContext, mode: DatabaseOpeningMode): void {
  try {
    if (mode === "existing") {
      validateOperationalDirectory(context.instancePath, "database");
    } else {
      ensureOperationalDirectory(context.instancePath, "database");
    }
  } catch {
    throw new Error("Database directory preparation or validation failed.");
  }
  validateDatabaseFile(context.paths.databaseFile, "database", mode === "existing");
  validateDatabaseFile(context.paths.databaseWalFile, "WAL", false);
  validateDatabaseFile(context.paths.databaseShmFile, "SHM", false);
}

export function configureConnection(connection: Database.Database, timeout: number): void {
  connection.pragma("foreign_keys = ON");
  connection.pragma("journal_mode = WAL", { simple: true });
  const foreignKeys = connection.pragma("foreign_keys", { simple: true });
  const journalMode = connection.pragma("journal_mode", { simple: true });
  const busyTimeout = connection.pragma("busy_timeout", { simple: true });
  if (foreignKeys !== 1 || journalMode !== "wal" || busyTimeout !== timeout) {
    throw new Error("SQLite connection settings did not match the required configuration.");
  }
}

function openDatabaseConnection(
  context: DatabaseContext,
  mode: DatabaseOpeningMode,
  registry: ConnectionRegistry,
): Database.Database {
  let connection: Database.Database;
  try {
    connection = new Database(context.paths.databaseFile, {
      fileMustExist: mode === "existing",
      timeout: context.config.sqliteBusyTimeoutMs,
    });
  } catch {
    throw new Error("Database opening failed.");
  }

  const entry: ConnectionEntry = {
    connection,
    sqliteBusyTimeoutMs: context.config.sqliteBusyTimeoutMs,
  };
  try {
    configureConnection(connection, entry.sqliteBusyTimeoutMs);
  } catch {
    let cleanupFailed = false;
    try {
      connection.close();
    } catch {
      cleanupFailed = true;
    }
    if (connection.open) {
      registry.pendingCleanup.set(context.paths.databaseFile, entry);
      cleanupFailed = true;
    }
    throw new Error(cleanupFailed
      ? "Database connection configuration failed; connection cleanup also failed."
      : "Database connection configuration failed.");
  }
  registry.available.set(context.paths.databaseFile, entry);
  return connection;
}

export function getDatabaseConnection(
  mode: DatabaseOpeningMode = "existing",
): Database.Database {
  if (mode !== "existing" && mode !== "create-if-missing") {
    throw new Error("The database opening mode must be existing or create-if-missing.");
  }
  const context = resolveDatabaseContext();
  const registry = getConnectionRegistry();
  const databaseFile = context.paths.databaseFile;
  const pending = registry.pendingCleanup.get(databaseFile);
  if (pending !== undefined) {
    if (pending.connection.open) {
      throw new Error("Database opening is blocked by a connection awaiting explicit cleanup.");
    }
    registry.pendingCleanup.delete(databaseFile);
  }

  let entry = registry.available.get(databaseFile);
  if (entry !== undefined && !entry.connection.open) {
    registry.available.delete(databaseFile);
    entry = undefined;
  }
  if (entry !== undefined && entry.sqliteBusyTimeoutMs !== context.config.sqliteBusyTimeoutMs) {
    throw new Error("The active database connection uses a different busy timeout.");
  }

  if (entry !== undefined) {
    prepareDatabasePaths(context, "existing");
    return entry.connection;
  }

  prepareDatabasePaths(context, mode);
  return openDatabaseConnection(context, mode, registry);
}

function closeManagedConnection(
  connections: Map<string, ConnectionEntry>,
  databaseFile: string,
): boolean {
  const entry = connections.get(databaseFile);
  if (entry === undefined) return true;
  let succeeded = true;
  try {
    if (entry.connection.open) entry.connection.close();
  } catch {
    succeeded = false;
  }
  if (entry.connection.open) {
    succeeded = false;
  } else {
    connections.delete(databaseFile);
  }
  return succeeded;
}

export function closeDatabaseConnection(): void {
  const { paths } = resolveDatabaseContext();
  const registry = getConnectionRegistry();
  const availableClosed = closeManagedConnection(registry.available, paths.databaseFile);
  const pendingClosed = closeManagedConnection(registry.pendingCleanup, paths.databaseFile);
  if (!availableClosed || !pendingClosed) {
    throw new Error("Database connection closing failed.");
  }
}

export function closeAllDatabaseConnections(): void {
  const registry = getConnectionRegistry();
  let succeeded = true;
  for (const connections of [registry.available, registry.pendingCleanup]) {
    for (const databaseFile of connections.keys()) {
      if (!closeManagedConnection(connections, databaseFile)) succeeded = false;
    }
  }
  if (!succeeded) {
    throw new Error("One or more database connections could not be closed.");
  }
}
