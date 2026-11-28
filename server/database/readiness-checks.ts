import { and, eq, isNull } from "drizzle-orm";
import { BASELINE_VERSION } from "./baseline.ts";
import { assertEmptyDomainTables } from "./baseline-checks.ts";
import type { ShopHubDatabase } from "./orm.ts";
import type { SystemState } from "./system-state.ts";
import { users } from "./schema/users.ts";

export function assertInitializationState(database: ShopHubDatabase, state: SystemState, expected: "REQUIRED" | "READY"): void {
  if (state.initializationStatus !== expected) throw new Error("Unexpected database initialization status.");
  if (expected === "REQUIRED") {
    if (state.baselineVersion !== null || state.initializationCompletedAt !== null) throw new Error("REQUIRED metadata is inconsistent.");
    assertEmptyDomainTables(database);
    return;
  }
  assertReadyMetadata(state);
  assertActiveAdministrator(database);
}

export function assertReadyMetadata(state: SystemState): void {
  if (state.initializationStatus !== "READY" || state.baselineVersion !== BASELINE_VERSION || state.initializationCompletedAt === null || state.initializationCompletedAt > Date.now()) {
    throw new Error("Database initialization metadata is not operationally ready.");
  }
}

export function assertActiveAdministrator(database: ShopHubDatabase): void {
  const admin = database.select({ id: users.id }).from(users).where(and(eq(users.role, "ADMIN"), isNull(users.deactivatedAt))).limit(1).get();
  if (admin === undefined) throw new Error("An active ADMIN is required.");
}
