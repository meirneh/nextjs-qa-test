import { isDeepStrictEqual } from "node:util";
import type { RuntimeConfig } from "../config/index.ts";
import { closeAllDatabaseConnections } from "../database/connection.ts";
import { readSystemState } from "../database/system-state.ts";
import type { SystemState } from "../database/system-state.ts";
import { createNextSecurityGeneration } from "../security/security-generation.ts";
import type { SecurityGeneration } from "../security/security-generation.ts";
import { readMaintenanceMarker, readOperationGeneration, writeMaintenanceMarker } from "./maintenance.ts";
import type { MaintenanceMarker, RecoveryDecision } from "./maintenance.ts";
import { copyOperationFile, discardPendingScratch, discardRecoveryScratch, inspectOperationPath, moveOperationFile, writeOperationDocument } from "./operation-context.ts";
import type { OperationContext } from "./operation-context.ts";
import type { OperationalLock } from "./operational-lock.ts";
import { bindDatabaseGeneration, checkpointDatabase, inspectDatabase, withOperationalDatabase } from "./operational-database.ts";
import { replaceStagedDatabase } from "./replacement.ts";

function knownGenerations(context: OperationContext, runtime: RuntimeConfig, marker: MaintenanceMarker): SecurityGeneration[] {
  const known = [marker.target?.generation, marker.recovery?.sourceGeneration, marker.recovery?.target.generation]
    .filter((document): document is SecurityGeneration => document !== undefined);
  for (const file of [context.generationPath, context.pendingGenerationPath, context.previousGenerationPath, context.abandonedGenerationPath]) {
    if (inspectOperationPath(context, file) !== undefined) known.push(readOperationGeneration(context, file, runtime));
  }
  return known;
}

function selectPrevious(context: OperationContext, runtime: RuntimeConfig, marker: MaintenanceMarker): MaintenanceMarker {
  const quarantined = inspectOperationPath(context, context.previousDatabasePath) !== undefined;
  const file = quarantined ? context.previousDatabasePath : context.databasePath;
  const sourceGeneration = readOperationGeneration(context, quarantined ? context.previousGenerationPath : context.generationPath, runtime);
  if (sourceGeneration.generationId === marker.target?.generation.generationId) throw new Error("The original replacement is not a previous database.");
  const state = inspectDatabase(context, file, runtime, sourceGeneration);
  const generation = createNextSecurityGeneration(runtime.general, state.databaseInstanceId, runtime.authMasterKey, knownGenerations(context, runtime, marker));
  const recovery: RecoveryDecision = { source: quarantined ? "QUARANTINE" : "ACTIVE", sourceGeneration,
    target: { generation, expectedStatus: state.initializationStatus } };
  // Persist the decision before touching original candidate, pending generation or database.
  return writeMaintenanceMarker(context, { ...marker, phase: "PREPARING", recovery }, runtime);
}

function preparePreviousCandidate(context: OperationContext, runtime: RuntimeConfig, marker: MaintenanceMarker): void {
  const decision = marker.recovery;
  if (decision === undefined) throw new Error("Previous-data recovery requires a committed decision.");
  const target = decision.target;
  // After an interrupted install, the active DB may already contain the recovery target.
  if (inspectOperationPath(context, context.databasePath) !== undefined) {
    const active = withOperationalDatabase(context, context.databasePath, runtime, (database) => readSystemState(database));
    if (active?.activeGenerationId === target.generation.generationId && active.activeGenerationEpoch === target.generation.epoch) {
      inspectDatabase(context, context.databasePath, runtime, target.generation, target.expectedStatus, true);
      ensureRecoveryPending(context, runtime, decision);
      return;
    }
  }
  if (inspectOperationPath(context, context.candidateDatabasePath) !== undefined) {
    let state: SystemState | undefined;
    try { state = withOperationalDatabase(context, context.candidateDatabasePath, runtime, (database) => readSystemState(database)); }
    catch {
      // Explicit previous-data recovery may quarantine an unusable original candidate.
      // This does not repair it; all of its SQLite files are preserved below.
    }
    if (state?.activeGenerationId === target.generation.generationId && state.activeGenerationEpoch === target.generation.epoch) {
      inspectDatabase(context, context.candidateDatabasePath, runtime, target.generation, target.expectedStatus, true);
      ensureRecoveryPending(context, runtime, decision);
      return;
    }
    moveOperationFile(context, context.candidateDatabasePath, context.abandonedDatabasePath);
  }
  if (inspectOperationPath(context, context.abandonedDatabasePath) !== undefined) {
    // Resume a partially completed quarantine move without dropping WAL contents.
    for (const suffix of ["-wal", "-shm", "-journal"]) {
      if (inspectOperationPath(context, `${context.candidateDatabasePath}${suffix}`) !== undefined) {
        moveOperationFile(context, `${context.candidateDatabasePath}${suffix}`, `${context.abandonedDatabasePath}${suffix}`);
      }
    }
  }
  ensureRecoveryPending(context, runtime, decision);
  // The source may have moved from active to quarantine during an interrupted recovery install.
  const source = inspectOperationPath(context, context.previousDatabasePath) !== undefined ? context.previousDatabasePath : context.databasePath;
  if (decision.source === "QUARANTINE" && source !== context.previousDatabasePath) throw new Error("The committed recovery source disappeared.");
  const state = inspectDatabase(context, source, runtime, decision.sourceGeneration, target.expectedStatus);
  checkpointDatabase(context, source, runtime);
  // A partial copy is disposable only because the immutable source and decision remain intact.
  discardRecoveryScratch(context);
  copyOperationFile(context, source, context.recoveryDatabasePath);
  bindDatabaseGeneration(context, context.recoveryDatabasePath, runtime, state, target.generation, true);
  inspectDatabase(context, context.recoveryDatabasePath, runtime, target.generation, target.expectedStatus, true);
  checkpointDatabase(context, context.recoveryDatabasePath, runtime);
  moveOperationFile(context, context.recoveryDatabasePath, context.candidateDatabasePath);
}

function ensureRecoveryPending(context: OperationContext, runtime: RuntimeConfig, decision: RecoveryDecision): void {
  if (inspectOperationPath(context, context.pendingGenerationPath) !== undefined) {
    const pending = readOperationGeneration(context, context.pendingGenerationPath, runtime);
    if (isDeepStrictEqual(pending, decision.target.generation)) return;
    if (pending.epoch >= decision.target.generation.epoch) throw new Error("Recovery pending generation is not newer.");
    moveOperationFile(context, context.pendingGenerationPath, context.abandonedGenerationPath);
  }
  discardPendingScratch(context);
  writeOperationDocument(context, context.pendingGenerationPath, decision.target.generation, false);
}

function completePendingBinding(context: OperationContext, runtime: RuntimeConfig, marker: MaintenanceMarker): void {
  if (marker.target !== undefined || inspectOperationPath(context, context.candidateDatabasePath) === undefined) return;
  const pending = readOperationGeneration(context, context.pendingGenerationPath, runtime);
  const state = withOperationalDatabase(context, context.candidateDatabasePath, runtime, (database) => readSystemState(database));
  if (state === undefined || state.databaseInstanceId !== pending.databaseInstanceId) throw new Error("Pending generation does not identify the candidate.");
  if (state.activeGenerationId === pending.generationId && state.activeGenerationEpoch === pending.epoch) return;
  const active = readOperationGeneration(context, context.generationPath, runtime);
  if (pending.epoch <= Math.max(active.epoch, state.activeGenerationEpoch ?? 0)) throw new Error("Pending generation is not newer than known database generations.");
  bindDatabaseGeneration(context, context.candidateDatabasePath, runtime, state, pending, true);
}

export function recoverMaintenance(lock: OperationalLock, runtime: RuntimeConfig, confirmPreviousOperation?: string): void {
  closeAllDatabaseConnections();
  const operation = readMaintenanceMarker(lock, runtime, confirmPreviousOperation);
  const context = operation.context;
  let marker = operation.marker;
  if (confirmPreviousOperation !== undefined && confirmPreviousOperation !== marker.operationId) throw new Error("Explicit recovery confirmation does not match the operation.");
  if (confirmPreviousOperation !== undefined && marker.recovery === undefined) marker = selectPrevious(context, runtime, marker);
  if (marker.recovery !== undefined) preparePreviousCandidate(context, runtime, marker);
  else completePendingBinding(context, runtime, marker);
  // Default recovery always moves forward. Previous data requires the durable confirmed decision.
  replaceStagedDatabase(context, runtime);
}
