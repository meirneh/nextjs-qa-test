import { Buffer } from "node:buffer";
import {
  closeSync, constants, fstatSync, fsyncSync, lstatSync, openSync, readFileSync, writeFileSync,
} from "node:fs";
import type { Stats } from "node:fs";

// Node-only core for operational CLI consumers; application code uses ./index.ts.
import type { GeneralConfig, ShopHubEnvironment } from "../config/environment.ts";
import type { SystemState } from "../database/system-state.ts";
import { validateInstanceDataPath } from "../paths/instance-path-validation.ts";
import { resolveOperationalBundlePaths } from "../paths/operational-bundle-paths.ts";
import { ensureOperationalDirectory, validateOperationalDirectory } from "../paths/operational-directory-management.ts";
import {
  computeMasterKeyId, deriveStableKey, generateSecurityIdentifier, hmacSha256, verifyHmacSha256,
} from "./cryptography.ts";

export type SecurityGeneration = Readonly<{
  version: 1;
  environment: ShopHubEnvironment;
  instanceId: string;
  databaseInstanceId: string;
  generationId: string;
  epoch: number;
  createdAt: string;
  mac: string;
}>;

type GenerationPayload = Omit<SecurityGeneration, "mac">;
const FIELDS = ["version", "environment", "instanceId", "databaseInstanceId", "generationId", "epoch", "createdAt", "mac"];
const MAX_FILE_BYTES = 4096;

function isIdentifier(value: unknown): value is string {
  return typeof value === "string" && value.length >= 1 && value.length <= 128 &&
    !/[^A-Za-z0-9_-]/.test(value);
}

function assertDocument(value: unknown): asserts value is SecurityGeneration {
  if (value === null || typeof value !== "object" || Array.isArray(value)) {
    throw new Error("Security generation must be an object.");
  }
  const document = value as Record<string, unknown>;
  const fields = Object.keys(document);
  if (fields.length !== FIELDS.length || fields.some((field) => !FIELDS.includes(field))) {
    throw new Error("Security generation fields are incompatible.");
  }
  if (
    document.version !== 1 ||
    !["development", "qa", "ci"].includes(document.environment as string) ||
    !isIdentifier(document.instanceId) || document.instanceId.length > 63 ||
    !/^[a-z0-9]+(?:-[a-z0-9]+)*$/.test(document.instanceId) ||
    /^(con|prn|aux|nul|com[1-9]|lpt[1-9])$/.test(document.instanceId) ||
    !isIdentifier(document.databaseInstanceId) || !isIdentifier(document.generationId) ||
    typeof document.epoch !== "number" || !Number.isSafeInteger(document.epoch) || document.epoch < 1 ||
    typeof document.createdAt !== "string" || !Number.isFinite(Date.parse(document.createdAt)) ||
    new Date(document.createdAt).toISOString() !== document.createdAt ||
    typeof document.mac !== "string" || document.mac.length !== 64 || /[^0-9a-f]/.test(document.mac)
  ) {
    throw new Error("Security generation values are incompatible.");
  }
}

function authenticatedBytes(document: GenerationPayload): Buffer {
  // Fixed field order and JSON types define the v1 authenticated representation.
  return Buffer.from(JSON.stringify({
    version: document.version,
    environment: document.environment,
    instanceId: document.instanceId,
    databaseInstanceId: document.databaseInstanceId,
    generationId: document.generationId,
    epoch: document.epoch,
    createdAt: document.createdAt,
  }), "utf8");
}

export function createInitialSecurityGeneration(
  config: Pick<GeneralConfig, "environment" | "instanceId">,
  databaseInstanceId: string,
  masterKey: string,
): SecurityGeneration {
  return createNextSecurityGeneration(config, databaseInstanceId, masterKey, []);
}

export function createNextSecurityGeneration(
  config: Pick<GeneralConfig, "environment" | "instanceId">,
  databaseInstanceId: string,
  masterKey: string,
  knownGenerations: readonly SecurityGeneration[],
  minimumEpoch = 0,
): SecurityGeneration {
  // A validated backup provides an epoch floor, not authenticated generation evidence.
  if (!Number.isSafeInteger(minimumEpoch) || minimumEpoch < 0) throw new Error("Invalid security generation epoch floor.");
  let maximumEpoch = minimumEpoch;
  for (const value of knownGenerations) {
    const known = authenticateSecurityGeneration(value, masterKey);
    if (known.environment !== config.environment || known.instanceId !== config.instanceId) {
      throw new Error("Known generation belongs to another instance.");
    }
    maximumEpoch = Math.max(maximumEpoch, known.epoch);
  }
  if (maximumEpoch === Number.MAX_SAFE_INTEGER) throw new Error("Security generation epoch exhausted.");
  const payload: GenerationPayload = {
    version: 1,
    environment: config.environment,
    instanceId: config.instanceId,
    databaseInstanceId,
    generationId: generateSecurityIdentifier(),
    epoch: maximumEpoch + 1,
    createdAt: new Date().toISOString(),
  };
  const key = deriveStableKey(masterKey, "shophub/security-generation/v1");
  const document = { ...payload, mac: hmacSha256(key, authenticatedBytes(payload)).toString("hex") };
  if (knownGenerations.some((known) => known.generationId === document.generationId)) throw new Error("Security generation identifier collision.");
  assertDocument(document);
  return Object.freeze(document);
}

export function assertSecurityGenerationPair(
  config: Pick<GeneralConfig, "environment" | "instanceId">,
  state: SystemState,
  value: SecurityGeneration,
  masterKey: string,
): SecurityGeneration {
  const document = authenticateSecurityGeneration(value, masterKey);
  if (state.id !== 1 || state.environment !== config.environment || state.instanceId !== config.instanceId ||
    state.masterKeyId !== computeMasterKeyId(masterKey) || document.environment !== config.environment ||
    document.instanceId !== config.instanceId || document.databaseInstanceId !== state.databaseInstanceId ||
    document.generationId !== state.activeGenerationId || document.epoch !== state.activeGenerationEpoch) {
    throw new Error("Database and authenticated security generation do not form a valid pair.");
  }
  return document;
}

export function authenticateSecurityGeneration(value: unknown, masterKey: string): SecurityGeneration {
  if (value === null || typeof value !== "object" || Array.isArray(value)) {
    throw new Error("Security generation must be an object.");
  }
  const document = { ...value };
  assertDocument(document);
  const key = deriveStableKey(masterKey, "shophub/security-generation/v1");
  if (!verifyHmacSha256(key, authenticatedBytes(document), Buffer.from(document.mac, "hex"))) {
    throw new Error("Security generation authentication failed.");
  }
  return Object.freeze(document);
}

function inspectEntry(file: string): Stats | undefined {
  try {
    return lstatSync(file);
  } catch (error) {
    if (error !== null && typeof error === "object" && "code" in error && error.code === "ENOENT") {
      return undefined;
    }
    throw new Error("The security generation filesystem entry could not be inspected.");
  }
}

function resolveGenerationContext(config: GeneralConfig) {
  const instance = validateInstanceDataPath(config.dataDir);
  validateOperationalDirectory(instance, "root");
  const paths = resolveOperationalBundlePaths(instance);
  if (inspectEntry(paths.stateDir) !== undefined) validateOperationalDirectory(instance, "state");
  return { instance, paths };
}

function assertSameFile(expected: Stats, actual: Stats): void {
  if (
    !expected.isFile() || expected.isSymbolicLink() || !actual.isFile() || actual.isSymbolicLink() ||
    expected.dev !== actual.dev || expected.ino !== actual.ino || expected.birthtimeMs !== actual.birthtimeMs ||
    expected.size !== actual.size || expected.mtimeMs !== actual.mtimeMs
  ) {
    throw new Error("The security generation file changed or is not a regular file.");
  }
}

export function persistInitialSecurityGeneration(
  config: GeneralConfig,
  value: SecurityGeneration,
  masterKey: string,
): void {
  const document = authenticateSecurityGeneration(value, masterKey);
  if (document.epoch !== 1 || document.environment !== config.environment || document.instanceId !== config.instanceId) {
    throw new Error("Initial security generation does not match the configured instance.");
  }
  try {
    const { instance, paths } = resolveGenerationContext(config);
    ensureOperationalDirectory(instance, "state");
    validateOperationalDirectory(instance, "state");
    const descriptor = openSync(paths.securityGenerationFile, "wx", 0o600);
    try {
      writeFileSync(descriptor, `${JSON.stringify(document)}\n`, "utf8");
      fsyncSync(descriptor);
      validateOperationalDirectory(instance, "state");
      assertSameFile(fstatSync(descriptor), lstatSync(paths.securityGenerationFile));
    } finally {
      closeSync(descriptor);
    }
  } catch {
    // Preserve any partial file as fail-closed evidence; never overwrite or repair it.
    throw new Error("Initial security generation persistence failed; existing or incomplete state was preserved.");
  }
}

export function readSecurityGeneration(config: GeneralConfig, masterKey: string): SecurityGeneration {
  try {
    const { instance, paths } = resolveGenerationContext(config);
    validateOperationalDirectory(instance, "state");
    const before = lstatSync(paths.securityGenerationFile);
    if (!before.isFile() || before.isSymbolicLink() || before.size === 0 || before.size > MAX_FILE_BYTES) {
      throw new Error("The security generation file is incompatible.");
    }
    // O_NOFOLLOW is used where supported; identity and path rechecks also cover Windows.
    const descriptor = openSync(paths.securityGenerationFile, constants.O_RDONLY | (constants.O_NOFOLLOW ?? 0));
    let contents: string;
    try {
      assertSameFile(before, fstatSync(descriptor));
      contents = readFileSync(descriptor, "utf8");
      assertSameFile(before, fstatSync(descriptor));
      validateOperationalDirectory(instance, "state");
      assertSameFile(before, lstatSync(paths.securityGenerationFile));
    } finally {
      closeSync(descriptor);
    }
    if (Buffer.byteLength(contents, "utf8") > MAX_FILE_BYTES) throw new Error("Security generation is too large.");
    return authenticateSecurityGeneration(JSON.parse(contents) as unknown, masterKey);
  } catch {
    throw new Error("Security generation could not be read and authenticated.");
  }
}

export function verifyDatabaseSecurityGeneration(
  config: GeneralConfig,
  state: SystemState,
  masterKey?: string,
): SecurityGeneration | undefined {
  if (state.id !== 1 || state.environment !== config.environment || state.instanceId !== config.instanceId) {
    throw new Error("Database identity does not match the configured instance.");
  }
  const metadata = [state.masterKeyId, state.activeGenerationId, state.activeGenerationEpoch];
  if (metadata.every((value) => value === null)) {
    const { paths } = resolveGenerationContext(config);
    if (
      state.initializationStatus !== "REQUIRED" || state.baselineVersion !== null ||
      state.initializationCompletedAt !== null || inspectEntry(paths.securityGenerationFile) !== undefined
    ) {
      throw new Error("Uninitialized database security state is inconsistent.");
    }
    return undefined;
  }
  if (metadata.some((value) => value === null) || typeof masterKey !== "string") {
    throw new Error("Database security metadata or master key is missing.");
  }
  if (computeMasterKeyId(masterKey) !== state.masterKeyId) {
    throw new Error("The configured master key does not match the database.");
  }
  const document = readSecurityGeneration(config, masterKey);
  return assertSecurityGenerationPair(config, state, document, masterKey);
}
