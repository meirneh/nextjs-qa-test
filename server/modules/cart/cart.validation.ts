import "server-only";

import { parseQueryInteger, readQueryParameters } from "../../http/query-parameters.ts";
import {
  assertBodyFields,
  jsonPointer,
  requireField,
  requireJsonObject,
  requireOpaqueIdentifier,
  requireSafeInteger,
  validationError,
} from "../../http/validation.ts";
import type {
  AddCartItem,
  ExpectedCartVersion,
  SetCartItemQuantity,
} from "./cart.dto.ts";

function expectedVersionFromBody(body: Readonly<Record<string, unknown>>): number {
  return requireSafeInteger(
    requireField(body, "expectedVersion"),
    { location: "body", path: jsonPointer("expectedVersion") },
    0,
  );
}

export function validateAddCartItem(value: unknown): AddCartItem {
  const body = requireJsonObject(value);
  assertBodyFields(body, ["productId", "quantity", "expectedVersion"]);
  return {
    productId: requireOpaqueIdentifier(
      requireField(body, "productId"),
      { location: "body", path: jsonPointer("productId") },
    ),
    quantity: requireSafeInteger(
      requireField(body, "quantity"),
      { location: "body", path: jsonPointer("quantity") },
      1,
      100,
    ),
    expectedVersion: expectedVersionFromBody(body),
  };
}

export function validateSetCartItemQuantity(value: unknown): SetCartItemQuantity {
  const body = requireJsonObject(value);
  assertBodyFields(body, ["quantity", "expectedVersion"]);
  return {
    quantity: requireSafeInteger(
      requireField(body, "quantity"),
      { location: "body", path: jsonPointer("quantity") },
      0,
      100,
    ),
    expectedVersion: expectedVersionFromBody(body),
  };
}

export function validateExpectedCartVersion(value: unknown): ExpectedCartVersion {
  const body = requireJsonObject(value);
  assertBodyFields(body, ["expectedVersion"]);
  return { expectedVersion: expectedVersionFromBody(body) };
}

export function validateCartProductId(value: unknown): string {
  return requireOpaqueIdentifier(value, { location: "path", path: jsonPointer("productId") });
}

export function parseExpectedCartVersion(
  parameters: URLSearchParams,
): ExpectedCartVersion {
  const values = readQueryParameters(parameters, ["expectedVersion"]);
  const value = values.get("expectedVersion");
  const target = { location: "query", path: jsonPointer("expectedVersion") } as const;
  if (value === undefined) {
    throw validationError(target, "This query parameter is required.");
  }
  return { expectedVersion: parseQueryInteger(value, target, 0) };
}
