import "server-only";

import { ApplicationError } from "./application-error.ts";
import type { ValidationError } from "./contracts.ts";

export type ValidationTarget = Readonly<{
  location: "body" | "path" | "query";
  path: ValidationError["path"];
}>;

type ValidationCode = "VALIDATION_ERROR" | "INVALID_TYPE" | "OUT_OF_RANGE";

export function jsonPointer(...segments: readonly (string | number)[]): ValidationError["path"] {
  if (segments.length === 0) return "";
  return `/${segments.map((segment) => String(segment).replace(/~/g, "~0").replace(/\//g, "~1")).join("/")}`;
}

export function validationError(
  target: ValidationTarget,
  message: string,
  code: ValidationCode = "VALIDATION_ERROR",
): ApplicationError {
  return new ApplicationError({
    status: 422,
    code: "VALIDATION_ERROR",
    publicDetail: "Request validation failed.",
    extensions: { errors: [{ location: target.location, path: target.path, code, message }] },
  });
}

export function requireJsonObject(value: unknown): Record<string, unknown> {
  if (value === null || typeof value !== "object" || Array.isArray(value)) {
    throw validationError({ location: "body", path: "" }, "Expected a JSON object.", "INVALID_TYPE");
  }
  return value as Record<string, unknown>;
}

export function hasField(body: Readonly<Record<string, unknown>>, field: string): boolean {
  return Object.hasOwn(body, field);
}

export function requireField(body: Readonly<Record<string, unknown>>, field: string): unknown {
  if (!hasField(body, field)) {
    throw validationError({ location: "body", path: jsonPointer(field) }, "This field is required.");
  }
  return body[field];
}

export function assertBodyFields(
  body: Readonly<Record<string, unknown>>,
  allowedFields: readonly string[],
  immutableFields: readonly string[] = [],
): void {
  for (const field of Object.keys(body)) {
    const target = { location: "body", path: jsonPointer(field) } as const;
    if (immutableFields.includes(field)) {
      throw validationError(target, "This field cannot be modified.");
    }
    if (!allowedFields.includes(field)) {
      throw validationError(target, "Unknown field.");
    }
  }
}

export function assertEditablePatch(
  body: Readonly<Record<string, unknown>>,
  editableFields: readonly string[],
): void {
  if (!editableFields.some((field) => hasField(body, field))) {
    throw validationError({ location: "body", path: "" }, "At least one editable field is required.");
  }
}

export function requireString(value: unknown, target: ValidationTarget): string {
  if (typeof value !== "string") {
    throw validationError(target, "Expected a string.", "INVALID_TYPE");
  }
  return value;
}

export function requireBoolean(value: unknown, target: ValidationTarget): boolean {
  if (typeof value !== "boolean") {
    throw validationError(target, "Expected a boolean.", "INVALID_TYPE");
  }
  return value;
}

export function requireSafeInteger(
  value: unknown,
  target: ValidationTarget,
  minimum = Number.MIN_SAFE_INTEGER,
  maximum = Number.MAX_SAFE_INTEGER,
): number {
  if (!Number.isSafeInteger(minimum) || !Number.isSafeInteger(maximum) || minimum > maximum) {
    throw new TypeError("Integer bounds must be ordered safe integers.");
  }
  if (typeof value !== "number" || (Number.isFinite(value) && !Number.isInteger(value))) {
    throw validationError(target, "Expected an integer.", "INVALID_TYPE");
  }
  if (!Number.isSafeInteger(value) || value < minimum || value > maximum) {
    throw validationError(target, "Integer is outside the allowed range.", "OUT_OF_RANGE");
  }
  return value;
}

export function requireOpaqueIdentifier(value: unknown, target: ValidationTarget): string {
  const identifier = requireString(value, target);
  if (identifier.length < 1 || identifier.length > 128 || /[^A-Za-z0-9_-]/.test(identifier)) {
    throw validationError(target, "Expected 1-128 alphanumeric, underscore or hyphen characters.");
  }
  return identifier;
}
