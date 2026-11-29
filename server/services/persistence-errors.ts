import "server-only";

import Database from "better-sqlite3";

import { ApplicationError } from "../http/application-error.ts";

export type PersistenceErrorClassification =
  | Readonly<{ kind: "APPLICATION_ERROR"; error: ApplicationError }>
  | Readonly<{ kind: "SQLITE_BUSY"; code: string; error: unknown }>
  | Readonly<{ kind: "SQLITE_LOCKED"; code: string; error: unknown }>
  | Readonly<{ kind: "SQLITE_CONSTRAINT"; code: string; error: unknown }>
  | Readonly<{ kind: "TRANSACTION_FINALIZATION"; error: AggregateError }>
  | Readonly<{ kind: "TECHNICAL"; error: unknown }>;

function sqliteCode(error: unknown): string | undefined {
  const visited = new Set<object>();
  let current = error;
  while (current !== null && typeof current === "object") {
    if (visited.has(current)) return undefined;
    visited.add(current);
    if (current instanceof Database.SqliteError) return current.code;
    if (current instanceof AggregateError) return undefined;
    current = "cause" in current ? current.cause : undefined;
  }
  return undefined;
}

function belongsToCodeFamily(code: string, family: string): boolean {
  return code === family || code.startsWith(`${family}_`);
}

export function classifyPersistenceError(error: unknown): PersistenceErrorClassification {
  if (error instanceof ApplicationError) {
    return Object.freeze({ kind: "APPLICATION_ERROR", error });
  }
  // The repository foundation uses AggregateError only when it observes a
  // distinct transaction finalization failure. Its outcome must not be retried.
  if (error instanceof AggregateError) {
    return Object.freeze({ kind: "TRANSACTION_FINALIZATION", error });
  }
  const code = sqliteCode(error);
  if (code !== undefined) {
    if (belongsToCodeFamily(code, "SQLITE_BUSY")) {
      return Object.freeze({ kind: "SQLITE_BUSY", code, error });
    }
    if (belongsToCodeFamily(code, "SQLITE_LOCKED")) {
      return Object.freeze({ kind: "SQLITE_LOCKED", code, error });
    }
    if (belongsToCodeFamily(code, "SQLITE_CONSTRAINT")) {
      return Object.freeze({ kind: "SQLITE_CONSTRAINT", code, error });
    }
  }
  return Object.freeze({ kind: "TECHNICAL", error });
}

export function createContentionUnavailableError(
  cause: unknown,
  retryAfterSeconds: number,
): ApplicationError {
  const error = new ApplicationError({
    status: 503,
    code: "SERVICE_UNAVAILABLE",
    publicDetail: "The service is temporarily unavailable due to database contention.",
    retryAfter: retryAfterSeconds,
  });
  // Retain the original failure for internal diagnostics; HTTP mapping never serializes it.
  Object.defineProperty(error, "cause", { value: cause, enumerable: false });
  return error;
}
