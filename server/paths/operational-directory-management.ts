import { lstatSync, mkdirSync, realpathSync } from "node:fs";
import type { Stats } from "node:fs";
import path from "node:path";

import { validateInstanceDataPath } from "./instance-path-validation.ts";
import type { ValidatedInstanceDataPath } from "./instance-path-validation.ts";
import {
  resolveOperationalBundlePaths,
  resolveStagingOperationPath,
} from "./operational-bundle-paths.ts";

export type OperationalDirectory =
  | "root"
  | "database"
  | "state"
  | "staging"
  | "backups";

interface DirectoryObservation {
  readonly stats: Stats;
  readonly canonicalPath: string;
}

function hasFilesystemErrorCode(error: unknown, code: string): boolean {
  return error !== null && typeof error === "object" &&
    "code" in error && error.code === code;
}

function revalidateInstancePath(
  instancePath: ValidatedInstanceDataPath,
): ValidatedInstanceDataPath {
  if (instancePath === null || typeof instancePath !== "object" || Array.isArray(instancePath)) {
    throw new TypeError("The validated instance data path must be an object.");
  }

  try {
    const { absolutePath, canonicalPath, exists } = instancePath;
    if (
      typeof absolutePath !== "string" || absolutePath.trim() === "" ||
      absolutePath.includes("\0") || !path.isAbsolute(absolutePath) ||
      typeof canonicalPath !== "string" || canonicalPath.trim() === "" ||
      canonicalPath.includes("\0") || !path.isAbsolute(canonicalPath) ||
      typeof exists !== "boolean"
    ) {
      throw new TypeError("The instance path requires absolute path strings without NUL characters and a boolean exists value.");
    }

    // Match IP-03's native normalization policy for candidate paths.
    let expectedCanonicalPath = canonicalPath;
    if (process.platform === "win32") {
      if (/^\\\\\?\\[A-Za-z]:\\/.test(expectedCanonicalPath)) {
        expectedCanonicalPath = expectedCanonicalPath.slice(4);
      }
      if (!/^[A-Za-z]:[\\/]/.test(expectedCanonicalPath)) {
        throw new Error("The canonical instance path uses an unsupported Windows namespace.");
      }
    }
    expectedCanonicalPath = path.normalize(expectedCanonicalPath);

    const current = validateInstanceDataPath(absolutePath);
    if (
      current.absolutePath !== path.normalize(absolutePath) ||
      current.canonicalPath !== expectedCanonicalPath
    ) {
      throw new Error("The instance path no longer matches its validated canonical location.");
    }
    if (exists && !current.exists) {
      throw new Error("A previously existing instance root has disappeared and must not be recreated from this snapshot.");
    }
    return current;
  } catch (error) {
    throw new Error("The instance root could not be revalidated safely.", { cause: error });
  }
}

function canonicalizeExistingDirectory(directory: string): string {
  let canonical: string;
  try {
    canonical = realpathSync.native(directory);
  } catch (error) {
    throw new Error(`The directory could not be canonicalized: ${directory}`, { cause: error });
  }

  // Keep the same native prefix and namespace policy as IP-03 candidate paths.
  if (process.platform === "win32") {
    if (/^\\\\\?\\[A-Za-z]:\\/.test(canonical)) {
      canonical = canonical.slice(4);
    }
    if (!/^[A-Za-z]:[\\/]/.test(canonical)) {
      throw new Error(`The directory resolves to an unsupported Windows namespace: ${directory}`);
    }
  }
  return path.normalize(canonical);
}

function inspectDirectoryChain(
  instancePath: ValidatedInstanceDataPath,
  destination: string,
  observed: Map<string, DirectoryObservation>,
  exclusiveTarget: boolean,
): string[] {
  const relative = path.relative(instancePath.canonicalPath, destination);
  if (
    !path.isAbsolute(destination) || destination !== path.normalize(destination) ||
    path.isAbsolute(relative) || relative.split(path.sep)[0] === ".."
  ) {
    throw new Error("The directory destination must be the canonical instance root or one of its descendants.");
  }

  const filesystemRoot = path.parse(destination).root;
  const chain = [filesystemRoot];
  for (const name of destination.slice(filesystemRoot.length).split(path.sep).filter(Boolean)) {
    chain.push(path.join(chain[chain.length - 1], name));
  }

  let missing: string[] = [];
  for (const [index, entry] of chain.entries()) {
    let stats: Stats;
    try {
      stats = lstatSync(entry);
    } catch (error) {
      if (!hasFilesystemErrorCode(error, "ENOENT")) {
        throw new Error(`The directory component could not be inspected: ${entry}`, { cause: error });
      }
      if (index === 0 || observed.has(entry)) {
        throw new Error(`A required or previously observed directory component disappeared: ${entry}`, { cause: error });
      }
      missing = chain.slice(index);
      break;
    }

    if (exclusiveTarget && entry === destination) {
      throw new Error(`The staging operation directory collides with an existing filesystem entry: ${entry}`);
    }
    if (stats.isSymbolicLink() || !stats.isDirectory()) {
      throw new Error(`Directory components must be directories without symbolic links or junctions: ${entry}`);
    }
    const canonicalPath = canonicalizeExistingDirectory(entry);
    const previous = observed.get(entry);
    if (
      canonicalPath !== entry ||
      (previous !== undefined && (
        previous.canonicalPath !== canonicalPath || previous.stats.dev !== stats.dev ||
        previous.stats.ino !== stats.ino || previous.stats.birthtimeMs !== stats.birthtimeMs
      ))
    ) {
      throw new Error(`The directory component changed identity or canonical location: ${entry}`);
    }
    observed.set(entry, { stats, canonicalPath });
  }

  // Recheck observations after canonicalization, including earlier ancestors.
  for (const [entry, previous] of observed) {
    let stats: Stats;
    try {
      stats = lstatSync(entry);
    } catch (error) {
      throw new Error(`An observed directory component could not be rechecked: ${entry}`, { cause: error });
    }
    if (
      stats.isSymbolicLink() || !stats.isDirectory() ||
      previous.stats.dev !== stats.dev || previous.stats.ino !== stats.ino ||
      previous.stats.birthtimeMs !== stats.birthtimeMs ||
      canonicalizeExistingDirectory(entry) !== previous.canonicalPath
    ) {
      throw new Error(`An observed directory component changed during verification: ${entry}`);
    }
  }
  if (instancePath.exists && !observed.has(instancePath.canonicalPath)) {
    throw new Error("The previously existing instance root disappeared during directory inspection.");
  }
  if (missing.length > 0) {
    try {
      lstatSync(missing[0]);
    } catch (error) {
      if (hasFilesystemErrorCode(error, "ENOENT")) return missing;
      throw new Error(`The missing directory component could not be rechecked: ${missing[0]}`, { cause: error });
    }
    throw new Error(`A missing directory component appeared during verification: ${missing[0]}`);
  }
  return missing;
}

function ensureDirectoryChain(
  instancePath: ValidatedInstanceDataPath,
  destination: string,
  exclusiveTarget: boolean,
): string {
  const observed = new Map<string, DirectoryObservation>();
  let current = instancePath;
  const initiallyMissing = inspectDirectoryChain(current, destination, observed, exclusiveTarget);

  // Observations cover this invocation only, not the root's historical identity.
  // Path-based checks mitigate races but cannot make inspection and mkdir atomic.
  for (const component of initiallyMissing) {
    current = revalidateInstancePath({
      absolutePath: current.absolutePath,
      canonicalPath: current.canonicalPath,
      exists: current.exists || observed.has(current.canonicalPath),
    });
    const missing = inspectDirectoryChain(current, destination, observed, exclusiveTarget);
    if (!missing.includes(component)) continue;
    if (missing[0] !== component) {
      throw new Error(`The required parent directory is no longer available: ${component}`);
    }

    const exclusiveComponent = exclusiveTarget && component === destination;
    try {
      mkdirSync(component, { mode: 0o700 });
    } catch (error) {
      if (exclusiveComponent && hasFilesystemErrorCode(error, "EEXIST")) {
        throw new Error(`The staging operation directory already exists: ${component}`, { cause: error });
      }
      if (!hasFilesystemErrorCode(error, "EEXIST")) {
        throw new Error(`The directory component could not be created: ${component}`, { cause: error });
      }
      // Permanent directories may be concurrently created, subject to verification.
    }

    // A failure preserves every directory already created; there is no rollback.
    const remaining = inspectDirectoryChain(
      current, destination, observed, exclusiveTarget && !exclusiveComponent,
    );
    if (remaining.includes(component) || !observed.has(component)) {
      throw new Error(`The created directory component could not be verified: ${component}`);
    }
  }

  current = revalidateInstancePath({
    absolutePath: current.absolutePath,
    canonicalPath: current.canonicalPath,
    exists: current.exists || observed.has(current.canonicalPath),
  });
  if (inspectDirectoryChain(current, destination, observed, false).length !== 0) {
    throw new Error(`The final directory destination does not exist: ${destination}`);
  }
  return destination;
}

function resolveOperationalDirectory(
  instancePath: ValidatedInstanceDataPath,
  directory: OperationalDirectory,
): string {
  const bundle = resolveOperationalBundlePaths(instancePath);
  let destination: string;
  switch (directory) {
    case "root":
      destination = bundle.rootDir;
      break;
    case "database":
      destination = bundle.databaseDir;
      break;
    case "state":
      destination = bundle.stateDir;
      break;
    case "staging":
      destination = bundle.stagingDir;
      break;
    case "backups":
      destination = bundle.backupsDir;
      break;
    default:
      throw new TypeError("The operational directory must be root, database, state, staging or backups.");
  }
  return destination;
}

export function validateOperationalDirectory(
  instancePath: ValidatedInstanceDataPath,
  directory: OperationalDirectory,
): string {
  const current = revalidateInstancePath(instancePath);
  if (!current.exists) {
    throw new Error("The instance root must exist before validating an operational directory.");
  }
  const destination = resolveOperationalDirectory(current, directory);
  const observed = new Map<string, DirectoryObservation>();
  if (inspectDirectoryChain(current, destination, observed, false).length !== 0) {
    throw new Error("The operational directory must already exist.");
  }
  return destination;
}

export function ensureOperationalDirectory(
  instancePath: ValidatedInstanceDataPath,
  directory: OperationalDirectory,
): string {
  const current = revalidateInstancePath(instancePath);
  const destination = resolveOperationalDirectory(current, directory);
  return ensureDirectoryChain(current, destination, false);
}

export function createStagingOperationDirectory(
  instancePath: ValidatedInstanceDataPath,
  operationId: string,
): string {
  const current = revalidateInstancePath(instancePath);
  const bundle = resolveOperationalBundlePaths(current);
  const destination = resolveStagingOperationPath(bundle, operationId);
  return ensureDirectoryChain(current, destination, true);
}
