import "server-only";

import type { SQLiteTransactionConfig } from "drizzle-orm/sqlite-core";

import { runRepositoryTransaction } from "../database/repository-context.ts";
import type { TransactionContext } from "../database/repository-context.ts";
import type { ShopHubDatabase } from "../database/orm.ts";
import {
  classifyPersistenceError,
  createContentionUnavailableError,
} from "./persistence-errors.ts";

type TransactionBehavior = Required<Pick<SQLiteTransactionConfig, "behavior">>;
type Synchronous<T> = T extends PromiseLike<unknown> ? never : T;

export type ServiceTransactionWork<T> =
  (context: TransactionContext) => T & Synchronous<T>;

export type SafeTransactionRetryPolicy = Readonly<{
  // The service confirms that the complete callback has no nontransactional effects.
  safeToRepeat: true;
  // One entry per retry; total attempts equal delaysMilliseconds.length + 1.
  delaysMilliseconds: readonly number[];
  retryAfterSeconds: number;
}>;

function validateRetryPolicy(policy: SafeTransactionRetryPolicy): void {
  if (policy?.safeToRepeat !== true || !Array.isArray(policy.delaysMilliseconds)) {
    throw new TypeError("An explicit safe whole-transaction retry policy is required.");
  }
  for (const delay of policy.delaysMilliseconds) {
    if (!Number.isSafeInteger(delay) || delay < 0 || delay > 2_147_483_647) {
      throw new TypeError("Retry delays must be non-negative timer-compatible integer milliseconds.");
    }
  }
  if (!Number.isSafeInteger(policy.retryAfterSeconds) || policy.retryAfterSeconds < 0) {
    throw new TypeError("Retry-After must be a non-negative safe integer in seconds.");
  }
}

function waitOutsideTransaction(milliseconds: number): Promise<void> {
  return new Promise((resolve) => setTimeout(resolve, milliseconds));
}

export function executeServiceTransaction<T>(
  database: ShopHubDatabase,
  options: TransactionBehavior,
  work: ServiceTransactionWork<T>,
): T {
  return runRepositoryTransaction<T>(database, options, work);
}

export async function executeRetryableServiceTransaction<T>(
  database: ShopHubDatabase,
  options: TransactionBehavior,
  policy: SafeTransactionRetryPolicy,
  work: ServiceTransactionWork<T>,
): Promise<T> {
  validateRetryPolicy(policy);
  const delaysMilliseconds = Object.freeze([...policy.delaysMilliseconds]);
  const retryAfterSeconds = policy.retryAfterSeconds;

  for (let attempt = 0; ; attempt += 1) {
    let workStarted = false;
    let workCompleted = false;
    let retryableWorkContention: Readonly<{ error: unknown }> | undefined;
    try {
      return runRepositoryTransaction<T>(database, options, (context) => {
        workStarted = true;
        try {
          const result = work(context);
          workCompleted = true;
          return result;
        } catch (error) {
          if (classifyPersistenceError(error).kind === "SQLITE_BUSY") {
            retryableWorkContention = { error };
          }
          throw error;
        }
      });
    } catch (error) {
      let contention: unknown;
      if (
        retryableWorkContention !== undefined &&
        Object.is(error, retryableWorkContention.error)
      ) {
        // The pinned synchronous driver rethrows a callback error only after
        // its rollback statement completes. A distinct finalization failure is
        // surfaced by the repository foundation as AggregateError instead.
        contention = retryableWorkContention.error;
      } else if (
        !workStarted &&
        classifyPersistenceError(error).kind === "SQLITE_BUSY"
      ) {
        // The transaction callback never began, so no transaction work ran.
        contention = error;
      } else {
        // This includes SQLITE_LOCKED, AggregateError and any failure observed
        // after work completed, where commit outcome cannot be inferred safely.
        throw error;
      }

      if (workCompleted) throw error;
      if (attempt >= delaysMilliseconds.length) {
        throw createContentionUnavailableError(contention, retryAfterSeconds);
      }
      await waitOutsideTransaction(delaysMilliseconds[attempt]);
    }
  }
}
