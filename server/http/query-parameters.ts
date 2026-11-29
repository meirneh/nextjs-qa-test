import "server-only";

import { jsonPointer, requireSafeInteger, validationError } from "./validation.ts";
import type { ValidationTarget } from "./validation.ts";

// Missing keys remain absent; empty values remain empty for the consumer to validate.
export function readQueryParameters(
  parameters: URLSearchParams,
  allowedNames: readonly string[],
): ReadonlyMap<string, string> {
  const values = new Map<string, string>();
  for (const [name, value] of parameters) {
    const target = { location: "query", path: jsonPointer(name) } as const;
    if (!allowedNames.includes(name)) {
      throw validationError(target, "Unknown query parameter.");
    }
    if (values.has(name)) {
      throw validationError(target, "Query parameter must appear only once.");
    }
    values.set(name, value);
  }
  return values;
}

export function parseQueryInteger(
  value: string,
  target: ValidationTarget,
  minimum = Number.MIN_SAFE_INTEGER,
  maximum = Number.MAX_SAFE_INTEGER,
): number {
  // Canonical decimal integers only: no whitespace, plus sign, exponent or leading zeros.
  if (typeof value !== "string" || value.trim() !== value || !/^(?:0|-?[1-9][0-9]*)$/.test(value)) {
    throw validationError(target, "Expected a decimal integer.", "INVALID_TYPE");
  }
  return requireSafeInteger(Number(value), target, minimum, maximum);
}

export function parseQueryBoolean(value: string, target: ValidationTarget): boolean {
  if (value === "true") return true;
  if (value === "false") return false;
  throw validationError(target, "Expected true or false.", "INVALID_TYPE");
}
