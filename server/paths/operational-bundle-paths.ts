import path from "node:path";

import type { ValidatedInstanceDataPath } from "./instance-path-validation.ts";

export interface OperationalBundlePaths {
  readonly rootDir: string;
  readonly databaseDir: string;
  readonly databaseFile: string;
  readonly databaseWalFile: string;
  readonly databaseShmFile: string;
  readonly stateDir: string;
  readonly securityGenerationFile: string;
  readonly maintenanceMarkerFile: string;
  readonly operationalLockFile: string;
  readonly stagingDir: string;
  readonly backupsDir: string;
}

function validateRoot(rootDir: unknown): asserts rootDir is string {
  if (
    typeof rootDir !== "string" || rootDir.length === 0 ||
    rootDir.includes("\0") || !path.isAbsolute(rootDir)
  ) {
    throw new Error("The operational root must be a non-empty absolute path without NUL characters.");
  }
}

function validateDescendant(parentDir: string, candidatePath: string): void {
  const relative = path.relative(parentDir, candidatePath);
  if (
    relative === "" || relative === ".." ||
    relative.startsWith(`..${path.sep}`) || path.isAbsolute(relative)
  ) {
    throw new Error("The operational path must be a strict lexical descendant of its expected parent directory.");
  }
}

function joinDescendant(parentDir: string, name: string): string {
  const candidatePath = path.join(parentDir, name);
  validateDescendant(parentDir, candidatePath);
  return candidatePath;
}

export function resolveBackupDirectoryPath(bundle: OperationalBundlePaths, backupId: string): string {
  validateRoot(bundle.rootDir);
  if (bundle.backupsDir !== path.join(bundle.rootDir, "backups") ||
    !/^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/.test(backupId)) {
    throw new Error("Backup selection requires a canonical lowercase UUID v4 within the instance backups directory.");
  }
  return joinDescendant(bundle.backupsDir, backupId);
}

// The consumer must obtain instancePath through validateInstanceDataPath().
// These lexical checks do not establish provenance or physical filesystem safety.
export function resolveOperationalBundlePaths(
  instancePath: ValidatedInstanceDataPath,
): OperationalBundlePaths {
  if (instancePath === null || typeof instancePath !== "object") {
    throw new Error("The validated instance data path must be an object with a canonicalPath property.");
  }
  const rootDir = instancePath.canonicalPath;
  validateRoot(rootDir);

  const databaseDir = joinDescendant(rootDir, "database");
  const databaseFile = joinDescendant(databaseDir, "shophub.sqlite");
  const databaseWalFile = `${databaseFile}-wal`;
  const databaseShmFile = `${databaseFile}-shm`;
  validateDescendant(databaseDir, databaseWalFile);
  validateDescendant(databaseDir, databaseShmFile);

  const stateDir = joinDescendant(rootDir, "state");
  const securityGenerationFile = joinDescendant(stateDir, "security-generation");
  const maintenanceMarkerFile = joinDescendant(stateDir, "maintenance.json");
  const stagingDir = joinDescendant(rootDir, "staging");
  const backupsDir = joinDescendant(rootDir, "backups");

  return Object.freeze({
    rootDir,
    databaseDir,
    databaseFile,
    databaseWalFile,
    databaseShmFile,
    stateDir,
    securityGenerationFile,
    maintenanceMarkerFile,
    operationalLockFile: joinDescendant(stateDir, "operational-lock.sqlite"),
    stagingDir,
    backupsDir,
  });
}

// Physical checks remain mandatory before consumers operate on these resources.
// Resolving a path does not authorize destructive operations.
export function resolveStagingOperationPath(
  bundlePaths: OperationalBundlePaths,
  operationId: string,
): string {
  if (bundlePaths === null || typeof bundlePaths !== "object") {
    throw new Error("The operational bundle paths must be an object with rootDir and stagingDir properties.");
  }
  const rootDir = bundlePaths.rootDir;
  validateRoot(rootDir);

  const stagingDir = bundlePaths.stagingDir;
  if (
    typeof stagingDir !== "string" || stagingDir.includes("\0") ||
    stagingDir !== path.join(rootDir, "staging")
  ) {
    throw new Error("The staging directory must exactly match the staging path within the operational root.");
  }
  validateDescendant(rootDir, stagingDir);

  if (
    typeof operationId !== "string" || operationId.length !== 36 ||
    !/^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/.test(operationId)
  ) {
    throw new Error("The operation identifier must be a canonical lowercase UUID v4 string of exactly 36 characters.");
  }

  return joinDescendant(stagingDir, operationId);
}
