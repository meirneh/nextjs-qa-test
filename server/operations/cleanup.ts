import { and, inArray, isNotNull, isNull, lte, or } from "drizzle-orm";

import type { ShopHubDatabase } from "../database/orm.ts";
import { carts } from "../database/schema/carts.ts";
import { sessions } from "../database/schema/sessions.ts";

export type CleanupTarget = "sessions" | "guest-carts";
export type CleanupScope = CleanupTarget | "all";
export type CleanupCounts = Readonly<Record<CleanupTarget, number>>;

const BATCH_SIZE = 100;
const MAX_BATCHES_PER_SCOPE = 10;
const SESSION_RETENTION_MS = 24 * 60 * 60 * 1000;

export class CleanupBatchError extends Error {
  readonly scope: CleanupTarget;
  readonly counts: CleanupCounts;

  constructor(scope: CleanupTarget, counts: CleanupCounts) {
    super("Cleanup batch failed; earlier committed batches were preserved.");
    this.name = "CleanupBatchError";
    this.scope = scope;
    this.counts = Object.freeze({ ...counts });
  }
}

function deleteSessionsBatch(database: ShopHubDatabase, cutoff: number): number {
  // Either timestamp reaching the cutoff means the earliest applicable one did.
  const eligible = or(lte(sessions.expiresAt, cutoff), and(isNotNull(sessions.revokedAt), lte(sessions.revokedAt, cutoff)));
  return database.transaction((transaction) => {
    const selected = transaction.select({ id: sessions.id }).from(sessions).where(eligible).orderBy(sessions.id).limit(BATCH_SIZE).all();
    if (selected.length === 0) return 0;
    const deleted = transaction.delete(sessions).where(and(eligible, inArray(sessions.id, selected.map(({ id }) => id)))).run().changes;
    if (deleted !== selected.length) throw new Error("Session cleanup eligibility changed within the batch.");
    return deleted;
  }, { behavior: "immediate" });
}

function deleteGuestCartsBatch(database: ShopHubDatabase, cutoff: number): number {
  const eligible = and(isNull(carts.userId), lte(carts.guestExpiresAt, cutoff));
  return database.transaction((transaction) => {
    const selected = transaction.select({ id: carts.id }).from(carts).where(eligible).orderBy(carts.id).limit(BATCH_SIZE).all();
    if (selected.length === 0) return 0;
    // Foreign-key cascade removes associated items; changes counts primary carts only.
    const deleted = transaction.delete(carts).where(and(eligible, inArray(carts.id, selected.map(({ id }) => id)))).run().changes;
    if (deleted !== selected.length) throw new Error("Guest cart cleanup eligibility changed within the batch.");
    return deleted;
  }, { behavior: "immediate" });
}

export function cleanupDatabase(database: ShopHubDatabase, scope: CleanupScope, now: number): CleanupCounts {
  if (!Number.isSafeInteger(now) || now < SESSION_RETENTION_MS) throw new Error("Cleanup requires a valid reference timestamp.");
  const counts = { sessions: 0, "guest-carts": 0 };
  const targets: CleanupTarget[] = scope === "all" ? ["sessions", "guest-carts"] : [scope];
  const sessionCutoff = now - SESSION_RETENTION_MS;
  for (const target of targets) {
    try {
      for (let batch = 0; batch < MAX_BATCHES_PER_SCOPE; batch++) {
        const deleted = target === "sessions" ? deleteSessionsBatch(database, sessionCutoff) : deleteGuestCartsBatch(database, now);
        counts[target] += deleted;
        if (deleted < BATCH_SIZE) break;
      }
    } catch {
      throw new CleanupBatchError(target, counts);
    }
  }
  return Object.freeze(counts);
}
