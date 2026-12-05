import "server-only";

import {
  assertBodyFields,
  jsonPointer,
  requireField,
  requireJsonObject,
  requireSafeInteger,
} from "../../http/validation.ts";
import { validateCartProductId, parseExpectedCartVersion } from "./cart.validation.ts";
import type { ExpectedCartVersion } from "./cart.dto.ts";
import type { ReduceMergeItem, RetryMerge } from "./cart-merge.dto.ts";

function version(
  body: Readonly<Record<string, unknown>>,
  field: "expectedVersion" | "expectedSourceVersion" | "expectedTargetVersion",
): number {
  return requireSafeInteger(
    requireField(body, field),
    { location: "body", path: jsonPointer(field) },
    0,
  );
}

export function validateReduceMergeItem(value: unknown): ReduceMergeItem {
  const body = requireJsonObject(value);
  assertBodyFields(body, ["quantity", "expectedVersion"]);
  return {
    quantity: requireSafeInteger(
      requireField(body, "quantity"),
      { location: "body", path: jsonPointer("quantity") },
      0,
      100,
    ),
    expectedVersion: version(body, "expectedVersion"),
  };
}

export function validateRetryMerge(value: unknown): RetryMerge {
  const body = requireJsonObject(value);
  assertBodyFields(body, ["expectedSourceVersion", "expectedTargetVersion"]);
  return {
    expectedSourceVersion: version(body, "expectedSourceVersion"),
    expectedTargetVersion: version(body, "expectedTargetVersion"),
  };
}

export function validateMergeProductId(value: unknown): string {
  return validateCartProductId(value);
}

export function parseMergeExpectedVersion(parameters: URLSearchParams): ExpectedCartVersion {
  return parseExpectedCartVersion(parameters);
}
