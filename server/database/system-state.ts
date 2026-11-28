import { and, eq, isNull, sql } from "drizzle-orm";
import { getTableConfig } from "drizzle-orm/sqlite-core";

// Node-only technical state access; application consumers use ./index.ts.
import type { GeneralConfig } from "../config/environment.ts";
import { generateSecurityIdentifier } from "../security/cryptography.ts";
import type { ShopHubDatabase } from "./orm.ts";
import { shophubSystemState } from "./schema/shophub-system-state.ts";

export type SystemState = Readonly<typeof shophubSystemState.$inferSelect>;
type InstanceIdentity = Pick<GeneralConfig, "environment" | "instanceId">;
type SystemStateTransaction = Parameters<Parameters<ShopHubDatabase["transaction"]>[0]>[0];

export function readSystemState(database: ShopHubDatabase): SystemState | undefined {
  const rows = database.select().from(shophubSystemState).all();
  if (rows.length === 0) return undefined;
  if (rows.length !== 1) throw new Error("Technical system state must contain exactly one row.");

  // Reuse the approved constraints rather than duplicating their validation rules.
  const predicates = getTableConfig(shophubSystemState).checks.map((check) => check.value);
  const result = database.select({
    valid: sql<number>`CASE WHEN ${sql.join(predicates, sql` AND `)} THEN 1 ELSE 0 END`,
  }).from(shophubSystemState).get();
  if (result?.valid !== 1) throw new Error("Technical system state is inconsistent.");
  return Object.freeze(rows[0]);
}

// Caller must have exclusively created a recognized new database in this operation.
// An absent row in an existing database never authorizes initialization.
export function initializeSystemState(
  database: ShopHubDatabase,
  identity: InstanceIdentity,
): void {
  database.transaction((transaction) => {
    if (transaction.select().from(shophubSystemState).all().length !== 0) {
      throw new Error("Technical system state already exists and must not be overwritten.");
    }
    transaction.insert(shophubSystemState).values({
      id: 1,
      environment: identity.environment,
      instanceId: identity.instanceId,
      databaseInstanceId: generateSecurityIdentifier(),
      masterKeyId: null,
      activeGenerationId: null,
      activeGenerationEpoch: null,
      baselineVersion: null,
      initializationStatus: "REQUIRED",
      initializationCompletedAt: null,
    }).run();
  }, { behavior: "exclusive" });
}

export function initializeSecurityMetadata(
  database: ShopHubDatabase,
  expected: SystemState,
  masterKeyId: string,
  generationId: string,
): void {
  if (
    expected.id !== 1 || expected.initializationStatus !== "REQUIRED" ||
    expected.masterKeyId !== null || expected.activeGenerationId !== null ||
    expected.activeGenerationEpoch !== null || expected.baselineVersion !== null ||
    expected.initializationCompletedAt !== null
  ) {
    throw new Error("Initial security metadata requires an uninitialized database state.");
  }
  database.transaction((transaction) => {
    const result = transaction.update(shophubSystemState).set({
      masterKeyId,
      activeGenerationId: generationId,
      activeGenerationEpoch: 1,
    }).where(and(
      eq(shophubSystemState.id, 1),
      eq(shophubSystemState.environment, expected.environment),
      eq(shophubSystemState.instanceId, expected.instanceId),
      eq(shophubSystemState.databaseInstanceId, expected.databaseInstanceId),
      eq(shophubSystemState.initializationStatus, "REQUIRED"),
      isNull(shophubSystemState.masterKeyId),
      isNull(shophubSystemState.activeGenerationId),
      isNull(shophubSystemState.activeGenerationEpoch),
      isNull(shophubSystemState.baselineVersion),
      isNull(shophubSystemState.initializationCompletedAt),
    )).run();
    if (result.changes !== 1) {
      throw new Error("Initial security metadata update did not affect exactly one expected row.");
    }
  }, { behavior: "exclusive" });
}

// The caller owns the transaction containing both baseline inserts and this transition.
export function completeBaselineInitialization(
  transaction: SystemStateTransaction,
  expected: SystemState,
  baselineVersion: string,
  completedAt: number,
): void {
  if (
    expected.id !== 1 || expected.initializationStatus !== "REQUIRED" ||
    expected.baselineVersion !== null || expected.initializationCompletedAt !== null ||
    expected.masterKeyId === null || expected.activeGenerationId === null ||
    expected.activeGenerationEpoch === null
  ) {
    throw new Error("Baseline initialization requires consistent initialized security and REQUIRED state.");
  }
  const result = transaction.update(shophubSystemState).set({
    baselineVersion,
    initializationStatus: "READY",
    initializationCompletedAt: completedAt,
  }).where(and(
    eq(shophubSystemState.id, 1),
    eq(shophubSystemState.environment, expected.environment),
    eq(shophubSystemState.instanceId, expected.instanceId),
    eq(shophubSystemState.databaseInstanceId, expected.databaseInstanceId),
    eq(shophubSystemState.masterKeyId, expected.masterKeyId),
    eq(shophubSystemState.activeGenerationId, expected.activeGenerationId),
    eq(shophubSystemState.activeGenerationEpoch, expected.activeGenerationEpoch),
    eq(shophubSystemState.initializationStatus, "REQUIRED"),
    isNull(shophubSystemState.baselineVersion),
    isNull(shophubSystemState.initializationCompletedAt),
  )).run();
  if (result.changes !== 1) {
    throw new Error("Baseline initialization did not affect exactly one expected system state row.");
  }
}
