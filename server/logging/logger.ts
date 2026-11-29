import "server-only";

import { getGeneralConfig } from "../config/index.ts";
import type { LogLevel } from "../config/index.ts";

export type TransactionOutcome = "COMMIT" | "ROLLBACK";

export type LogEvent = Readonly<{
  level: LogLevel;
  event: string;
  requestId?: string;
  operationId?: string;
  // Use only a non-sensitive opaque actor reference, never a credential.
  actorRef?: string;
  code?: string;
  durationMs?: number;
  retries?: number;
  transactionOutcome?: TransactionOutcome;
}>;

type LogRecord = Readonly<{
  timestamp: string;
  level: LogLevel;
  event: string;
  requestId?: string;
  operationId?: string;
  actorRef?: string;
  code?: string;
  durationMs?: number;
  retries?: number;
  transactionOutcome?: TransactionOutcome;
}>;

const levelPriority: Readonly<Record<LogLevel, number>> = Object.freeze({
  debug: 0,
  info: 1,
  warn: 2,
  error: 3,
});

function requireLevel(value: unknown): LogLevel {
  switch (value) {
    case "debug":
    case "info":
    case "warn":
    case "error":
      return value;
    default:
      throw new TypeError("An allowed log level is required.");
  }
}

function requireEvent(value: unknown): string {
  if (
    typeof value !== "string" || value.length > 128 ||
    !/^[a-z][a-zA-Z0-9]*(?:\.[a-z][a-zA-Z0-9]*)*$/.test(value)
  ) {
    throw new TypeError("A dot-separated event name is required.");
  }
  return value;
}

function optionalSafeString(value: unknown, field: string): string | undefined {
  if (value === undefined) return undefined;
  if (
    typeof value !== "string" || value.length === 0 || value.length > 256 ||
    /[\u0000-\u001f\u007f]/.test(value)
  ) {
    throw new TypeError(`${field} must be a non-empty safe string.`);
  }
  return value;
}

function optionalDuration(value: unknown): number | undefined {
  if (value === undefined) return undefined;
  if (typeof value !== "number" || !Number.isFinite(value) || value < 0) {
    throw new TypeError("durationMs must be a non-negative finite number.");
  }
  return value;
}

function optionalRetries(value: unknown): number | undefined {
  if (value === undefined) return undefined;
  if (typeof value !== "number" || !Number.isSafeInteger(value) || value < 0) {
    throw new TypeError("retries must be a non-negative safe integer.");
  }
  return value;
}

function optionalTransactionOutcome(value: unknown): TransactionOutcome | undefined {
  if (value === undefined) return undefined;
  if (value !== "COMMIT" && value !== "ROLLBACK") {
    throw new TypeError("An allowed transaction outcome is required.");
  }
  return value;
}

export function logEvent(input: LogEvent): void {
  if (input === null || typeof input !== "object" || Array.isArray(input)) {
    throw new TypeError("A structured log event is required.");
  }

  const level = requireLevel(input.level);
  if (levelPriority[level] < levelPriority[getGeneralConfig().logLevel]) return;

  const requestId = optionalSafeString(input.requestId, "requestId");
  const operationId = optionalSafeString(input.operationId, "operationId");
  const actorRef = optionalSafeString(input.actorRef, "actorRef");
  const code = optionalSafeString(input.code, "code");
  const durationMs = optionalDuration(input.durationMs);
  const retries = optionalRetries(input.retries);
  const transactionOutcome = optionalTransactionOutcome(input.transactionOutcome);
  const record: LogRecord = {
    timestamp: new Date().toISOString(),
    level,
    event: requireEvent(input.event),
    ...(requestId === undefined ? {} : { requestId }),
    ...(operationId === undefined ? {} : { operationId }),
    ...(actorRef === undefined ? {} : { actorRef }),
    ...(code === undefined ? {} : { code }),
    ...(durationMs === undefined ? {} : { durationMs }),
    ...(retries === undefined ? {} : { retries }),
    ...(transactionOutcome === undefined ? {} : { transactionOutcome }),
  };

  const line = `${JSON.stringify(record)}\n`;
  if (level === "error") {
    process.stderr.write(line);
  } else {
    process.stdout.write(line);
  }
}
