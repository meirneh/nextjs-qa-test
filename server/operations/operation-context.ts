import { closeSync, constants, copyFileSync, fstatSync, fsyncSync, lstatSync, mkdirSync, openSync, readFileSync, renameSync, unlinkSync, writeFileSync } from "node:fs";
import type { Stats } from "node:fs";
import path from "node:path";

import type { GeneralConfig } from "../config/index.ts";
import { validateInstanceDataPath } from "../paths/instance-path-validation.ts";
import { resolveBackupDirectoryPath, resolveOperationalBundlePaths, resolveStagingOperationPath } from "../paths/operational-bundle-paths.ts";
import { createStagingOperationDirectory, ensureOperationalDirectory } from "../paths/operational-directory-management.ts";
import { assertOperationalLock } from "./operational-lock.ts";
import type { OperationalLock } from "./operational-lock.ts";

export type OperationType = "RESET" | "RESTORE_BASELINE" | "RESTORE";
export type OperationPhase = "PREPARING" | "REPLACING" | "PROMOTING" | "VERIFYING";
export interface OperationContext {
  readonly operationId: string;
  readonly operationType: OperationType;
  readonly rootDir: string;
  readonly stagingDirectory: string;
  readonly candidateDatabasePath: string;
  readonly pendingGenerationPath: string;
  readonly quarantineDirectory: string;
  readonly previousDatabasePath: string;
  readonly previousGenerationPath: string;
  readonly abandonedDatabasePath: string;
  readonly abandonedGenerationPath: string;
  readonly displacedDatabasePath: string;
  readonly recoveryDatabasePath: string;
  readonly databasePath: string;
  readonly generationPath: string;
  readonly markerPath: string;
  readonly backupId: string;
  readonly backupDirectory: string;
  readonly pendingBackupDirectory: string;
  readonly backupDatabasePath: string;
  readonly backupManifestPath: string;
  readonly pendingBackupDatabasePath: string;
  readonly pendingBackupManifestPath: string;
}
const contexts = new WeakMap<OperationContext, OperationalLock>();

export function resolveOperationContext(lock: OperationalLock, operationId: string, operationType: OperationType, backupId = operationId): OperationContext {
  const bundle = resolveOperationalBundlePaths(assertOperationalLock(lock, true));
  if (!["RESET", "RESTORE_BASELINE", "RESTORE"].includes(operationType)) throw new Error("Invalid operation type.");
  const stagingDirectory = resolveStagingOperationPath(bundle, operationId);
  const quarantineDirectory = path.join(stagingDirectory, "quarantine");
  const backupDirectory = resolveBackupDirectoryPath(bundle, backupId);
  const pendingBackupDirectory = path.join(bundle.backupsDir, `.${backupId}.pending`);
  const context = Object.freeze({
    operationId, operationType, rootDir: bundle.rootDir, stagingDirectory, quarantineDirectory,
    candidateDatabasePath: path.join(stagingDirectory, "candidate.sqlite"),
    pendingGenerationPath: path.join(stagingDirectory, "pending-security-generation"),
    previousDatabasePath: path.join(quarantineDirectory, "previous.sqlite"),
    previousGenerationPath: path.join(quarantineDirectory, "previous-security-generation"),
    abandonedDatabasePath: path.join(quarantineDirectory, "abandoned-candidate.sqlite"),
    abandonedGenerationPath: path.join(quarantineDirectory, "abandoned-security-generation"),
    displacedDatabasePath: path.join(quarantineDirectory, "displaced.sqlite"),
    recoveryDatabasePath: path.join(stagingDirectory, "recovery-candidate.sqlite"),
    databasePath: bundle.databaseFile, generationPath: bundle.securityGenerationFile,
    markerPath: bundle.maintenanceMarkerFile,
    backupId, backupDirectory, pendingBackupDirectory,
    backupDatabasePath: path.join(backupDirectory, "shophub.sqlite"),
    backupManifestPath: path.join(backupDirectory, "manifest.json"),
    pendingBackupDatabasePath: path.join(pendingBackupDirectory, "shophub.sqlite"),
    pendingBackupManifestPath: path.join(pendingBackupDirectory, "manifest.json"),
  });
  contexts.set(context, lock);
  return context;
}

export function assertOperationContext(context: OperationContext): OperationalLock {
  const lock = contexts.get(context);
  if (lock === undefined || assertOperationalLock(lock, true).canonicalPath !== context.rootDir) {
    throw new Error("A live exclusive operation context is required.");
  }
  return lock;
}

export function assertOperationConfig(context: OperationContext, config: GeneralConfig): void {
  assertOperationContext(context);
  if (validateInstanceDataPath(config.dataDir).canonicalPath !== context.rootDir) throw new Error("Operation configuration targets another instance.");
}

function resourcePaths(context: OperationContext): string[] {
  return [context.candidateDatabasePath, context.pendingGenerationPath, context.previousDatabasePath,
    context.previousGenerationPath, context.abandonedDatabasePath, context.abandonedGenerationPath,
    context.displacedDatabasePath, context.recoveryDatabasePath, context.databasePath, context.generationPath, context.markerPath,
    context.backupDatabasePath, context.backupManifestPath, context.pendingBackupDatabasePath, context.pendingBackupManifestPath];
}

function inspectDirectory(context: OperationContext, directory: string): Stats {
  assertOperationContext(context);
  const relative = path.relative(context.rootDir, directory);
  if (path.isAbsolute(relative) || relative.split(path.sep)[0] === "..") throw new Error("Directory escapes the operational instance.");
  let entry = context.rootDir;
  let stats = lstatSync(entry);
  for (const part of relative.split(path.sep).filter(Boolean)) {
    if (!stats.isDirectory() || stats.isSymbolicLink()) throw new Error("Unsafe operation directory.");
    entry = path.join(entry, part);
    stats = lstatSync(entry);
  }
  if (!stats.isDirectory() || stats.isSymbolicLink()) throw new Error("Unsafe operation directory.");
  return stats;
}

export function inspectOperationPath(context: OperationContext, file: string): Stats | undefined {
  assertOperationContext(context);
  if (!resourcePaths(context).some((entry) => file === entry || file === `${entry}.next` ||
    (entry.endsWith(".sqlite") && ["-wal", "-shm", "-journal"].some((suffix) => file === `${entry}${suffix}`)))) {
    throw new Error("The path is not an operation resource.");
  }
  try {
    inspectDirectory(context, path.dirname(file));
    const stats = lstatSync(file);
    if (!stats.isFile() || stats.isSymbolicLink() || stats.nlink !== 1) throw new Error("Operation files must be regular files without links.");
    return stats;
  } catch (error) {
    if (error !== null && typeof error === "object" && "code" in error && error.code === "ENOENT") return undefined;
    throw error;
  }
}

export function createOperationDirectories(context: OperationContext): void {
  const lock = assertOperationContext(context);
  createStagingOperationDirectory(assertOperationalLock(lock, true), context.operationId);
  mkdirSync(context.quarantineDirectory, { mode: 0o700 });
  inspectDirectory(context, context.quarantineDirectory);
}

export function createPendingBackupDirectory(context: OperationContext): void {
  const lock = assertOperationContext(context);
  ensureOperationalDirectory(assertOperationalLock(lock, true), "backups");
  assertBackupDestinationAbsent(context);
  mkdirSync(context.pendingBackupDirectory, { mode: 0o700 });
  inspectDirectory(context, context.pendingBackupDirectory);
}

function assertBackupDestinationAbsent(context: OperationContext): void {
  inspectDirectory(context, path.dirname(context.backupDirectory));
  try { lstatSync(context.backupDirectory); }
  catch (error) {
    if (error !== null && typeof error === "object" && "code" in error && error.code === "ENOENT") return;
    throw error;
  }
  throw new Error("An existing backup must never be overwritten.");
}

export function publishBackupDirectory(context: OperationContext): void {
  assertBackupDestinationAbsent(context);
  inspectDirectory(context, context.pendingBackupDirectory);
  flushOperationFile(context, context.pendingBackupDatabasePath);
  flushOperationFile(context, context.pendingBackupManifestPath);
  // Only a completely validated directory is published. The exclusive lock
  // serializes cooperating writers; OS crash/power-loss guarantees are unchanged.
  renameSync(context.pendingBackupDirectory, context.backupDirectory);
  inspectDirectory(context, context.backupDirectory);
}

export function flushOperationFile(context: OperationContext, file: string): void {
  const before = inspectOperationPath(context, file);
  if (before === undefined) throw new Error("The operation file is missing.");
  const descriptor = openSync(file, constants.O_RDWR | (constants.O_NOFOLLOW ?? 0));
  try {
    const opened = fstatSync(descriptor);
    if (opened.dev !== before.dev || opened.ino !== before.ino) throw new Error("Operation file changed before flush.");
    fsyncSync(descriptor);
  } finally { closeSync(descriptor); }
}

export function readOperationDocument(context: OperationContext, file: string): unknown {
  const before = inspectOperationPath(context, file);
  if (before === undefined || before.size < 1 || before.size > 16384) throw new Error("Missing or oversized operation document.");
  const descriptor = openSync(file, constants.O_RDONLY | (constants.O_NOFOLLOW ?? 0));
  try {
    const opened = fstatSync(descriptor);
    if (opened.dev !== before.dev || opened.ino !== before.ino || opened.size !== before.size || opened.mtimeMs !== before.mtimeMs) throw new Error("Operation document changed.");
    const contents = readFileSync(descriptor, "utf8");
    const after = inspectOperationPath(context, file);
    if (after === undefined || after.dev !== opened.dev || after.ino !== opened.ino || after.size !== opened.size || after.mtimeMs !== opened.mtimeMs) throw new Error("Operation document changed.");
    return JSON.parse(contents) as unknown;
  } finally { closeSync(descriptor); }
}

export function writeOperationDocument(context: OperationContext, file: string, value: unknown, replace: boolean): void {
  inspectDirectory(context, path.dirname(file));
  if ((inspectOperationPath(context, file) !== undefined) !== replace) throw new Error("Unexpected operation document state.");
  const temporary = `${file}.next`;
  if (inspectOperationPath(context, temporary) !== undefined) {
    // A previous writer could not execute subsequent actions before its rename.
    // Only the committed document is authoritative; preserve it and discard its owned scratch file.
    if (!replace && file === context.markerPath) throw new Error("An incomplete initial marker requires explicit recovery.");
    unlinkSync(temporary);
  }
  const descriptor = openSync(temporary, "wx", 0o600);
  try { writeFileSync(descriptor, `${JSON.stringify(value)}\n`, "utf8"); fsyncSync(descriptor); }
  finally { closeSync(descriptor); }
  inspectOperationPath(context, temporary);
  inspectDirectory(context, path.dirname(file));
  renameSync(temporary, file);
  // Process interruption is covered; OS crashes and power-loss durability are explicitly excluded.
  flushOperationFile(context, file);
}

export function moveOperationFile(context: OperationContext, source: string, destination: string): void {
  const sourceStats = inspectOperationPath(context, source);
  if (sourceStats === undefined || inspectOperationPath(context, destination) !== undefined) throw new Error("Unsafe operation move.");
  if (inspectDirectory(context, path.dirname(destination)).dev !== sourceStats.dev) throw new Error("Cross-filesystem moves are prohibited.");
  renameSync(source, destination);
  flushOperationFile(context, destination);
}

export function copyOperationFile(context: OperationContext, source: string, destination: string): void {
  const sourceStats = inspectOperationPath(context, source);
  if (sourceStats === undefined || inspectOperationPath(context, destination) !== undefined) throw new Error("Unsafe operation copy.");
  inspectDirectory(context, path.dirname(destination));
  copyFileSync(source, destination, constants.COPYFILE_EXCL);
  const after = inspectOperationPath(context, source);
  const copied = inspectOperationPath(context, destination);
  if (after === undefined || copied === undefined || after.dev !== sourceStats.dev || after.ino !== sourceStats.ino ||
    after.size !== sourceStats.size || after.mtimeMs !== sourceStats.mtimeMs || copied.size !== sourceStats.size) {
    throw new Error("Operation source changed during copying.");
  }
  flushOperationFile(context, destination);
}

// Restricted to disposable recovery scratch files under a committed recovery decision.
export function discardRecoveryScratch(context: OperationContext): void {
  const marker = readOperationDocument(context, context.markerPath) as { operationId?: unknown; recovery?: unknown };
  if (marker?.operationId !== context.operationId || marker.recovery === undefined) throw new Error("Recovery scratch requires a committed recovery decision.");
  for (const suffix of ["-wal", "-shm", "-journal", ""]) {
    const file = `${context.recoveryDatabasePath}${suffix}`;
    if (inspectOperationPath(context, file) !== undefined) unlinkSync(file);
  }
}

export function discardPendingScratch(context: OperationContext): void {
  const marker = readOperationDocument(context, context.markerPath) as { operationId?: unknown; recovery?: unknown };
  if (marker?.operationId !== context.operationId || marker.recovery === undefined || inspectOperationPath(context, context.pendingGenerationPath) !== undefined) {
    throw new Error("Pending scratch cannot be discarded in this state.");
  }
  const file = `${context.pendingGenerationPath}.next`;
  if (inspectOperationPath(context, file) !== undefined) unlinkSync(file);
}

export function removeOperationMarker(context: OperationContext): void {
  if (inspectOperationPath(context, context.markerPath) === undefined) throw new Error("The operation marker disappeared.");
  if (inspectOperationPath(context, `${context.markerPath}.next`) !== undefined) unlinkSync(`${context.markerPath}.next`);
  unlinkSync(context.markerPath);
}
