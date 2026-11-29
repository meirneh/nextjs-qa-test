import { createHash } from "node:crypto";
import { chmodSync, closeSync, constants, fstatSync, openSync, readFileSync, readSync, readdirSync } from "node:fs";
import type { Stats } from "node:fs";
import path from "node:path";
import { readMigrationFiles } from "drizzle-orm/migrator";

import type { RuntimeConfig } from "../config/index.ts";
import { assertOfficialMigrations } from "../database/database-checks.ts";
import type { SystemState } from "../database/system-state.ts";
import { PROJECT_ROOT } from "../paths/project-root.ts";
import { computeMasterKeyId } from "../security/cryptography.ts";
import { readOperationGeneration } from "./maintenance.ts";
import { copyOperationFile, createPendingBackupDirectory, inspectOperationPath, publishBackupDirectory,
  readOperationDocument, writeOperationDocument } from "./operation-context.ts";
import type { OperationContext } from "./operation-context.ts";
import { checkpointDatabase, inspectDatabase, withOperationalDatabase } from "./operational-database.ts";

export interface BackupManifest {
  readonly manifestVersion: 1;
  readonly backupId: string;
  readonly createdAt: string;
  readonly environment: string;
  readonly instanceId: string;
  readonly databaseInstanceId: string;
  readonly schemaVersion: string;
  readonly applicationVersion: string;
  readonly masterKeyId: string;
  readonly securityGenerationId: string;
  readonly securityGenerationEpoch: number;
  readonly checksumSha256: string;
}

const APPLICATION_VERSION_PATTERN = /^\d+\.\d+\.\d+(?:-[A-Za-z0-9.-]+)?(?:\+[A-Za-z0-9.-]+)?$/;

function currentVersions(): { schemaVersion: string; applicationVersion: string } {
  const migrations = readMigrationFiles({ migrationsFolder: path.join(PROJECT_ROOT, "database", "migrations") });
  assertOfficialMigrations(migrations);
  // The ordered official migration hashes identify the supported schema history.
  const schemaVersion = createHash("sha256").update(JSON.stringify(migrations.map(({ hash }) => hash))).digest("hex");
  const metadata = JSON.parse(readFileSync(path.join(PROJECT_ROOT, "package.json"), "utf8")) as { version?: unknown };
  if (typeof metadata.version !== "string" || !APPLICATION_VERSION_PATTERN.test(metadata.version)) {
    throw new Error("Application version metadata is invalid.");
  }
  return { schemaVersion, applicationVersion: metadata.version };
}

function sameFile(before: Stats, after: Stats): boolean {
  return before.dev === after.dev && before.ino === after.ino && before.size === after.size && before.mtimeMs === after.mtimeMs;
}

export function backupChecksum(context: OperationContext, file: string): string {
  const before = inspectOperationPath(context, file);
  if (before === undefined) throw new Error("Backup database is missing.");
  for (const suffix of ["-wal", "-shm", "-journal"]) {
    if (inspectOperationPath(context, `${file}${suffix}`) !== undefined) throw new Error("Backup databases must be standalone files.");
  }
  const descriptor = openSync(file, constants.O_RDONLY | (constants.O_NOFOLLOW ?? 0));
  try {
    if (!sameFile(before, fstatSync(descriptor))) throw new Error("Backup file changed before checksum calculation.");
    const header = Buffer.alloc(100);
    if (readSync(descriptor, header) !== header.length || header.subarray(0, 16).toString("binary") !== "SQLite format 3\0" ||
      header[18] !== 1 || header[19] !== 1) throw new Error("Backups require the finalized SQLite rollback-journal format.");
    const hash = createHash("sha256").update(header);
    const buffer = Buffer.alloc(1024 * 1024);
    let length: number;
    while ((length = readSync(descriptor, buffer)) !== 0) hash.update(buffer.subarray(0, length));
    const after = inspectOperationPath(context, file);
    if (after === undefined || !sameFile(before, fstatSync(descriptor)) || !sameFile(before, after)) throw new Error("Backup file changed during checksum calculation.");
    return hash.digest("hex");
  } finally { closeSync(descriptor); }
}

function manifestFor(context: OperationContext, state: SystemState, checksum: string): BackupManifest {
  if (state.masterKeyId === null || state.activeGenerationId === null || state.activeGenerationEpoch === null) {
    throw new Error("A backup requires initialized security metadata.");
  }
  return { manifestVersion: 1, backupId: context.backupId, createdAt: new Date().toISOString(),
    environment: state.environment, instanceId: state.instanceId, databaseInstanceId: state.databaseInstanceId,
    ...currentVersions(), masterKeyId: state.masterKeyId, securityGenerationId: state.activeGenerationId,
    securityGenerationEpoch: state.activeGenerationEpoch, checksumSha256: checksum };
}

function parseManifest(value: unknown, context: OperationContext, runtime: RuntimeConfig): BackupManifest {
  if (value === null || typeof value !== "object" || Array.isArray(value)) throw new Error("Invalid backup manifest.");
  const record = value as Record<string, unknown>;
  const fields = ["manifestVersion", "backupId", "createdAt", "environment", "instanceId", "databaseInstanceId", "schemaVersion",
    "applicationVersion", "masterKeyId", "securityGenerationId", "securityGenerationEpoch", "checksumSha256"];
  const versions = currentVersions();
  if (Object.keys(record).length !== fields.length || fields.some((field) => !Object.hasOwn(record, field)) ||
    record.manifestVersion !== 1 || record.backupId !== context.backupId || record.environment !== runtime.general.environment ||
    record.instanceId !== runtime.general.instanceId || record.masterKeyId !== computeMasterKeyId(runtime.authMasterKey) ||
    record.schemaVersion !== versions.schemaVersion || typeof record.applicationVersion !== "string" || !APPLICATION_VERSION_PATTERN.test(record.applicationVersion) ||
    typeof record.createdAt !== "string" || !Number.isFinite(Date.parse(record.createdAt)) || new Date(record.createdAt).toISOString() !== record.createdAt ||
    typeof record.databaseInstanceId !== "string" || !/^[A-Za-z0-9_-]{1,128}$/.test(record.databaseInstanceId) ||
    typeof record.securityGenerationId !== "string" || !/^[A-Za-z0-9_-]{1,128}$/.test(record.securityGenerationId) ||
    typeof record.securityGenerationEpoch !== "number" || !Number.isSafeInteger(record.securityGenerationEpoch) || record.securityGenerationEpoch < 1 ||
    typeof record.checksumSha256 !== "string" || !/^[0-9a-f]{64}$/.test(record.checksumSha256)) {
    throw new Error("Backup manifest is invalid or incompatible with this instance, key, schema or application version.");
  }
  return Object.freeze(record) as unknown as BackupManifest;
}

export function validateBackup(context: OperationContext, runtime: RuntimeConfig): BackupManifest {
  // Inspect both files before enumerating; operation path checks validate every parent.
  const manifest = parseManifest(readOperationDocument(context, context.backupManifestPath), context, runtime);
  if (backupChecksum(context, context.backupDatabasePath) !== manifest.checksumSha256) throw new Error("Backup checksum does not match.");
  const entries = readdirSync(context.backupDirectory).sort();
  if (entries.length !== 2 || entries[0] !== "manifest.json" || entries[1] !== "shophub.sqlite") throw new Error("Backup directory is incomplete or contains unexpected artifacts.");
  const state = inspectDatabase(context, context.backupDatabasePath, runtime, undefined, "READY", false, true);
  if (state.databaseInstanceId !== manifest.databaseInstanceId || state.masterKeyId !== manifest.masterKeyId ||
    state.activeGenerationId !== manifest.securityGenerationId || state.activeGenerationEpoch !== manifest.securityGenerationEpoch) {
    throw new Error("Backup database metadata contradicts its manifest.");
  }
  // The checksum detects file corruption; neither it nor the manifest authenticates data.
  return manifest;
}

export function createBackup(context: OperationContext, runtime: RuntimeConfig): void {
  const generation = readOperationGeneration(context, context.generationPath, runtime);
  const state = inspectDatabase(context, context.databasePath, runtime, generation, "READY");
  checkpointDatabase(context, context.databasePath, runtime);
  createPendingBackupDirectory(context);
  copyOperationFile(context, context.databasePath, context.pendingBackupDatabasePath);
  chmodSync(context.pendingBackupDatabasePath, 0o600);
  // Only the private copy changes journal format. Published backups stay read-only.
  withOperationalDatabase(context, context.pendingBackupDatabasePath, runtime, (_database, connection) => {
    if (connection.pragma("journal_mode = DELETE", { simple: true }) !== "delete") throw new Error("Backup journal finalization failed.");
  });
  const checksum = backupChecksum(context, context.pendingBackupDatabasePath);
  inspectDatabase(context, context.pendingBackupDatabasePath, runtime, generation, state.initializationStatus, false, true);
  const manifest = parseManifest(manifestFor(context, state, checksum), context, runtime);
  writeOperationDocument(context, context.pendingBackupManifestPath, manifest, false);
  // Files are closed and their definitive contents verified before directory publication.
  publishBackupDirectory(context);
}
