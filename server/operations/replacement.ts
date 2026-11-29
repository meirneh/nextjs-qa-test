import { isDeepStrictEqual } from "node:util";
import type { RuntimeConfig } from "../config/index.ts";
import { closeAllDatabaseConnections } from "../database/connection.ts";
import { createNextSecurityGeneration } from "../security/security-generation.ts";
import type { SecurityGeneration } from "../security/security-generation.ts";
import { authenticateOperationGeneration, parseMaintenanceMarker, readOperationGeneration, writeMaintenanceMarker } from "./maintenance.ts";
import type { MaintenanceMarker, ReplacementTarget } from "./maintenance.ts";
import { assertOperationConfig, inspectOperationPath, moveOperationFile, readOperationDocument, removeOperationMarker, writeOperationDocument } from "./operation-context.ts";
import type { OperationContext } from "./operation-context.ts";
import { bindDatabaseGeneration, checkpointDatabase, inspectDatabase, withOperationalDatabase } from "./operational-database.ts";
import { readSystemState } from "../database/system-state.ts";
import { computeMasterKeyId } from "../security/cryptography.ts";

function assertMarkerOwnership(context: OperationContext, marker: MaintenanceMarker): void {
  if (marker.operationId !== context.operationId || marker.operationType !== context.operationType) {
    throw new Error("Maintenance marker targets another operation.");
  }
}

export function preparePendingGeneration(context: OperationContext, runtime: RuntimeConfig, knownGenerations: readonly SecurityGeneration[] = []): SecurityGeneration {
  assertOperationConfig(context, runtime.general);
  const marker = parseMaintenanceMarker(readOperationDocument(context, context.markerPath), runtime);
  assertMarkerOwnership(context, marker);
  if (marker.phase !== "PREPARING" || marker.target !== undefined || marker.recovery !== undefined) throw new Error("Pending generation preparation is not authorized in this state.");
  const known = knownGenerations.map((document) => authenticateOperationGeneration(document, runtime));
  if (inspectOperationPath(context, context.generationPath) !== undefined) known.push(readOperationGeneration(context, context.generationPath, runtime));
  if (inspectOperationPath(context, context.pendingGenerationPath) !== undefined) throw new Error("A pending generation already exists; use explicit recovery.");
  const state = withOperationalDatabase(context, context.candidateDatabasePath, runtime, (database) => readSystemState(database));
  if (state === undefined || state.environment !== runtime.general.environment || state.instanceId !== runtime.general.instanceId ||
    (state.masterKeyId !== null && state.masterKeyId !== computeMasterKeyId(runtime.authMasterKey))) throw new Error("Candidate identity is incompatible.");
  const generation = createNextSecurityGeneration(runtime.general, state.databaseInstanceId, runtime.authMasterKey, known,
    context.operationType === "RESTORE" ? state.activeGenerationEpoch ?? 0 : 0);
  if (state.activeGenerationEpoch !== null && generation.epoch <= state.activeGenerationEpoch) throw new Error("Candidate generation history must be supplied and authenticated.");
  writeOperationDocument(context, context.pendingGenerationPath, generation, false);
  bindDatabaseGeneration(context, context.candidateDatabasePath, runtime, state, generation, true);
  return generation;
}

function sameGeneration(left: SecurityGeneration, right: SecurityGeneration): boolean {
  return isDeepStrictEqual(left, right);
}

function targetOf(marker: MaintenanceMarker): ReplacementTarget {
  const target = marker.recovery?.target ?? marker.target;
  if (target === undefined) throw new Error("A replacement target has not been committed.");
  return target;
}

export function replaceStagedDatabase(context: OperationContext, runtime: RuntimeConfig): void {
  assertOperationConfig(context, runtime.general);
  closeAllDatabaseConnections();
  let marker = parseMaintenanceMarker(readOperationDocument(context, context.markerPath), runtime);
  assertMarkerOwnership(context, marker);
  if (marker.target === undefined && marker.recovery === undefined) {
    const generation = readOperationGeneration(context, context.pendingGenerationPath, runtime);
    const expectedStatus = context.operationType === "RESET" ? "REQUIRED" : "READY";
    inspectDatabase(context, context.candidateDatabasePath, runtime, generation, expectedStatus, true);
    const previous = readOperationGeneration(context, context.generationPath, runtime);
    inspectDatabase(context, context.databasePath, runtime, previous);
    if (generation.epoch <= previous.epoch || generation.generationId === previous.generationId) throw new Error("Replacement generation is not newer.");
    marker = writeMaintenanceMarker(context, { ...marker, target: { generation, expectedStatus } }, runtime);
  }
  const target = targetOf(marker);
  const pending = readOperationGeneration(context, context.pendingGenerationPath, runtime);
  if (!sameGeneration(pending, target.generation)) throw new Error("Pending generation contradicts the committed target.");
  const candidateExists = inspectOperationPath(context, context.candidateDatabasePath) !== undefined;
  if (candidateExists) {
    inspectDatabase(context, context.candidateDatabasePath, runtime, target.generation, target.expectedStatus, true);
    checkpointDatabase(context, context.candidateDatabasePath, runtime);
    if (inspectOperationPath(context, context.databasePath) !== undefined) {
      const activeDocument = readOperationGeneration(context, context.generationPath, runtime);
      const activeState = withOperationalDatabase(context, context.databasePath, runtime, (database) => readSystemState(database));
      const activeGeneration = [activeDocument, marker.target?.generation, marker.recovery?.sourceGeneration].find((document) =>
        document !== undefined && document.generationId === activeState?.activeGenerationId && document.epoch === activeState?.activeGenerationEpoch);
      if (activeGeneration === undefined) throw new Error("The displaced database has no authenticated generation evidence.");
      inspectDatabase(context, context.databasePath, runtime, activeGeneration);
      if (activeGeneration.generationId === target.generation.generationId || activeGeneration.epoch >= target.generation.epoch) {
        throw new Error("Active and candidate replacement states are ambiguous.");
      }
      checkpointDatabase(context, context.databasePath, runtime);
      let destination = context.previousDatabasePath;
      if (inspectOperationPath(context, destination) !== undefined) {
        if (marker.recovery === undefined) throw new Error("Quarantine already contains a previous database.");
        destination = context.displacedDatabasePath;
      } else {
        if (inspectOperationPath(context, context.previousGenerationPath) === undefined) {
          writeOperationDocument(context, context.previousGenerationPath, activeGeneration, false);
        } else if (!sameGeneration(readOperationGeneration(context, context.previousGenerationPath, runtime), activeGeneration)) {
          throw new Error("Previous generation evidence is inconsistent.");
        }
      }
      marker = writeMaintenanceMarker(context, { ...marker, phase: "REPLACING" }, runtime);
      moveOperationFile(context, context.databasePath, destination);
    } else {
      const previous = readOperationGeneration(context, context.previousGenerationPath, runtime);
      inspectDatabase(context, context.previousDatabasePath, runtime, previous);
      marker = writeMaintenanceMarker(context, { ...marker, phase: "REPLACING" }, runtime);
    }
    moveOperationFile(context, context.candidateDatabasePath, context.databasePath);
  }
  // The candidate may already have been renamed before an interruption. Inspect the actual DB.
  inspectDatabase(context, context.databasePath, runtime, target.generation, target.expectedStatus, true);
  marker = writeMaintenanceMarker(context, { ...marker, phase: "PROMOTING" }, runtime);
  const active = readOperationGeneration(context, context.generationPath, runtime);
  if (!sameGeneration(active, target.generation)) {
    if (active.epoch >= target.generation.epoch) throw new Error("Promotion would reactivate an older generation.");
    writeOperationDocument(context, context.generationPath, pending, true);
  }
  writeMaintenanceMarker(context, { ...marker, phase: "VERIFYING" }, runtime);
  const finalGeneration = readOperationGeneration(context, context.generationPath, runtime);
  if (!sameGeneration(finalGeneration, target.generation)) throw new Error("Final generation differs from the committed target.");
  inspectDatabase(context, context.databasePath, runtime, finalGeneration, target.expectedStatus, true);
  checkpointDatabase(context, context.databasePath, runtime);
  // All owned connections are closed; keep quarantine and operation evidence for inspection.
  removeOperationMarker(context);
}
