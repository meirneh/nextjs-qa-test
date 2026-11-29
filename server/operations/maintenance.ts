import { closeSync, constants, fstatSync, lstatSync, openSync, readFileSync } from "node:fs";
import { isDeepStrictEqual } from "node:util";
import type { RuntimeConfig } from "../config/index.ts";
import { resolveOperationalBundlePaths } from "../paths/operational-bundle-paths.ts";
import { validateOperationalDirectory } from "../paths/operational-directory-management.ts";
import { generateSecurityIdentifier } from "../security/cryptography.ts";
import { authenticateSecurityGeneration } from "../security/security-generation.ts";
import type { SecurityGeneration } from "../security/security-generation.ts";
import { assertOperationalLock } from "./operational-lock.ts";
import type { OperationalLock } from "./operational-lock.ts";
import { assertOperationConfig, createOperationDirectories, inspectOperationPath, moveOperationFile, readOperationDocument,
  resolveOperationContext, writeOperationDocument } from "./operation-context.ts";
import type { OperationContext, OperationPhase, OperationType } from "./operation-context.ts";

export interface ReplacementTarget {
  readonly generation: SecurityGeneration;
  readonly expectedStatus: "REQUIRED" | "READY";
}
export interface RecoveryDecision {
  readonly source: "ACTIVE" | "QUARANTINE";
  readonly sourceGeneration: SecurityGeneration;
  readonly target: ReplacementTarget;
}
export interface MaintenanceMarker {
  readonly version: 1;
  readonly operationId: string;
  readonly operationType: OperationType;
  readonly phase: OperationPhase;
  readonly startedAt: string;
  // Persist identities, not just phases: renames and SQLite commits are independent.
  readonly target?: ReplacementTarget;
  // Once committed, recovery must never resume the abandoned original candidate.
  readonly recovery?: RecoveryDecision;
}

function objectWithFields(value: unknown, required: string[], optional: string[] = []): Record<string, unknown> {
  if (value === null || typeof value !== "object" || Array.isArray(value)) throw new Error("Invalid maintenance document.");
  const record = value as Record<string, unknown>;
  if (required.some((key) => !Object.hasOwn(record, key)) || Object.keys(record).some((key) => !required.includes(key) && !optional.includes(key))) {
    throw new Error("Invalid maintenance document fields.");
  }
  return record;
}

export function authenticateOperationGeneration(value: unknown, runtime: RuntimeConfig): SecurityGeneration {
  const document = authenticateSecurityGeneration(value, runtime.authMasterKey);
  if (document.environment !== runtime.general.environment || document.instanceId !== runtime.general.instanceId) {
    throw new Error("Operational generation belongs to another instance.");
  }
  return document;
}

function parseTarget(value: unknown, runtime: RuntimeConfig): ReplacementTarget {
  const record = objectWithFields(value, ["generation", "expectedStatus"]);
  if (record.expectedStatus !== "REQUIRED" && record.expectedStatus !== "READY") throw new Error("Invalid target status.");
  return Object.freeze({ generation: authenticateOperationGeneration(record.generation, runtime), expectedStatus: record.expectedStatus });
}

export function parseMaintenanceMarker(value: unknown, runtime: RuntimeConfig): MaintenanceMarker {
  const record = objectWithFields(value, ["version", "operationId", "operationType", "phase", "startedAt"], ["target", "recovery"]);
  if (record.version !== 1 || typeof record.operationId !== "string" ||
    !/^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/.test(record.operationId) ||
    !["RESET", "RESTORE_BASELINE", "RESTORE"].includes(record.operationType as string) ||
    !["PREPARING", "REPLACING", "PROMOTING", "VERIFYING"].includes(record.phase as string) ||
    typeof record.startedAt !== "string" || !Number.isFinite(Date.parse(record.startedAt)) || new Date(record.startedAt).toISOString() !== record.startedAt) {
    throw new Error("Invalid maintenance marker values.");
  }
  const target = Object.hasOwn(record, "target") ? parseTarget(record.target, runtime) : undefined;
  if (record.phase !== "PREPARING" && target === undefined && !Object.hasOwn(record, "recovery")) throw new Error("An advanced maintenance phase requires target identity evidence.");
  if (target !== undefined && target.expectedStatus !== (record.operationType === "RESET" ? "REQUIRED" : "READY")) {
    throw new Error("Original target status contradicts the operation.");
  }
  let recovery: RecoveryDecision | undefined;
  if (Object.hasOwn(record, "recovery")) {
    const decision = objectWithFields(record.recovery, ["source", "sourceGeneration", "target"]);
    if (decision.source !== "ACTIVE" && decision.source !== "QUARANTINE") throw new Error("Invalid recovery source.");
    const sourceGeneration = authenticateOperationGeneration(decision.sourceGeneration, runtime);
    const recoveryTarget = parseTarget(decision.target, runtime);
    if (recoveryTarget.generation.databaseInstanceId !== sourceGeneration.databaseInstanceId ||
      recoveryTarget.generation.epoch <= Math.max(sourceGeneration.epoch, target?.generation.epoch ?? 0) ||
      recoveryTarget.generation.generationId === sourceGeneration.generationId ||
      recoveryTarget.generation.generationId === target?.generation.generationId) throw new Error("Recovery must use a strictly newer generation.");
    recovery = Object.freeze({ source: decision.source, sourceGeneration, target: recoveryTarget });
  }
  return Object.freeze({ version: 1, operationId: record.operationId, operationType: record.operationType as OperationType,
    phase: record.phase as OperationPhase, startedAt: record.startedAt,
    ...(target === undefined ? {} : { target }), ...(recovery === undefined ? {} : { recovery }) });
}

export function readMaintenanceMarker(lock: OperationalLock, runtime: RuntimeConfig, confirmPreviousOperation?: string): { context: OperationContext; marker: MaintenanceMarker } {
  const instance = assertOperationalLock(lock, true);
  validateOperationalDirectory(instance, "state");
  const markerFile = resolveOperationalBundlePaths(instance).maintenanceMarkerFile;
  let file = markerFile;
  try { lstatSync(file); } catch (error) {
    if (error === null || typeof error !== "object" || !("code" in error) || error.code !== "ENOENT") throw error;
    file = `${markerFile}.next`;
  }
  const before = lstatSync(file);
  if (!before.isFile() || before.isSymbolicLink() || before.nlink !== 1 || before.size < 1 || before.size > 16384) throw new Error("Invalid maintenance marker file.");
  const descriptor = openSync(file, constants.O_RDONLY | (constants.O_NOFOLLOW ?? 0));
  let value: unknown;
  try {
    const opened = fstatSync(descriptor);
    if (opened.dev !== before.dev || opened.ino !== before.ino || opened.size !== before.size) throw new Error("Maintenance marker changed.");
    value = JSON.parse(readFileSync(descriptor, "utf8")) as unknown;
  } finally { closeSync(descriptor); }
  let marker = parseMaintenanceMarker(value, runtime);
  const context = resolveOperationContext(lock, marker.operationId, marker.operationType);
  assertOperationConfig(context, runtime.general);
  if (!isDeepStrictEqual(parseMaintenanceMarker(readOperationDocument(context, file), runtime), marker)) throw new Error("Maintenance marker changed.");
  if (confirmPreviousOperation !== undefined && confirmPreviousOperation !== marker.operationId) throw new Error("Recovery confirmation targets another operation.");
  if (file !== markerFile) {
    // An interrupted initial marker write precedes every destructive action.
    if (marker.phase !== "PREPARING" || marker.target !== undefined || marker.recovery !== undefined) throw new Error("Uncommitted maintenance state is uncertain.");
    moveOperationFile(context, file, markerFile);
  } else if (inspectOperationPath(context, `${markerFile}.next`) !== undefined) {
    let staged: MaintenanceMarker | undefined;
    try { staged = parseMaintenanceMarker(readOperationDocument(context, `${markerFile}.next`), runtime); }
    catch {
      // A partial update could contain a new recovery choice. Never silently resume
      // the original operation in that case; require the explicit previous-data choice.
      if (marker.recovery === undefined && confirmPreviousOperation === undefined) throw new Error("An interrupted maintenance decision requires explicit recovery confirmation.");
    }
    if (staged !== undefined) {
      if (staged.operationId !== marker.operationId || staged.operationType !== marker.operationType || staged.startedAt !== marker.startedAt ||
        (marker.target !== undefined && !isDeepStrictEqual(staged.target, marker.target)) ||
        (marker.recovery !== undefined && !isDeepStrictEqual(staged.recovery, marker.recovery))) throw new Error("Staged maintenance decision contradicts committed state.");
      if (marker.recovery === undefined && staged.recovery !== undefined) {
        // Preserve a fully written recovery intent even if its final rename was interrupted.
        marker = writeMaintenanceMarker(context, staged, runtime);
      }
    }
  }
  return { context, marker };
}

export function writeMaintenanceMarker(context: OperationContext, marker: MaintenanceMarker, runtime: RuntimeConfig, initial = false): MaintenanceMarker {
  assertOperationConfig(context, runtime.general);
  const validated = parseMaintenanceMarker(marker, runtime);
  if (validated.operationId !== context.operationId || validated.operationType !== context.operationType) throw new Error("Marker targets another operation.");
  if (!initial) {
    const current = parseMaintenanceMarker(readOperationDocument(context, context.markerPath), runtime);
    if (current.operationId !== marker.operationId || current.operationType !== marker.operationType || current.startedAt !== marker.startedAt ||
      (current.target !== undefined && !isDeepStrictEqual(current.target, marker.target)) ||
      (current.recovery !== undefined && !isDeepStrictEqual(current.recovery, marker.recovery))) throw new Error("Maintenance identity or committed recovery decision changed.");
  }
  writeOperationDocument(context, context.markerPath, validated, !initial);
  return validated;
}

export function beginMaintenance(lock: OperationalLock, runtime: RuntimeConfig, operationType: OperationType, backupId?: string): OperationContext {
  const context = resolveOperationContext(lock, generateSecurityIdentifier(), operationType, backupId);
  assertOperationConfig(context, runtime.general);
  if (inspectOperationPath(context, context.markerPath) !== undefined || inspectOperationPath(context, `${context.markerPath}.next`) !== undefined) {
    throw new Error("An existing maintenance operation requires explicit recovery.");
  }
  createOperationDirectories(context);
  writeMaintenanceMarker(context, { version: 1, operationId: context.operationId, operationType,
    phase: "PREPARING", startedAt: new Date().toISOString() }, runtime, true);
  return context;
}

export function readOperationGeneration(context: OperationContext, file: string, runtime: RuntimeConfig): SecurityGeneration {
  return authenticateOperationGeneration(readOperationDocument(context, file), runtime);
}
