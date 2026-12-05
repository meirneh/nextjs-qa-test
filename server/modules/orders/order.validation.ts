import "server-only";

import { parsePagination, paginationWindow } from "../../http/pagination.ts";
import { readQueryParameters, parseQueryInteger } from "../../http/query-parameters.ts";
import { jsonPointer, requireOpaqueIdentifier, validationError } from "../../http/validation.ts";
import type { ValidationTarget } from "../../http/validation.ts";
import type { OrderListQuery } from "./order.dto.ts";

function parseDate(value: string, target: ValidationTarget): number {
  const match = /^(\d{4})-(\d{2})-(\d{2})T(\d{2}):(\d{2}):(\d{2})(?:\.\d+)?Z$/.exec(value);
  if (match === null) {
    throw validationError(target, "Expected a valid UTC date.");
  }
  const at = Date.parse(value);
  if (!Number.isSafeInteger(at) || at < 0) {
    throw validationError(target, "Expected a valid UTC date.");
  }
  const [, year, month, day, hour, minute, second] = match;
  if (new Date(at).toISOString().slice(0, 19) !== `${year}-${month}-${day}T${hour}:${minute}:${second}`) {
    throw validationError(target, "Expected a valid UTC date.");
  }
  return at;
}

export function parseOrderQuery(parameters: URLSearchParams): OrderListQuery {
  const values = readQueryParameters(parameters, [
    "scope", "userId", "status", "createdFrom", "createdTo", "sort", "page", "pageSize",
  ]);
  const pagination = parsePagination(values);
  const scope = values.get("scope") ?? "mine";
  if (scope !== "mine" && scope !== "all") {
    throw validationError({ location: "query", path: "/scope" }, "Expected mine or all.");
  }
  const userIdValue = values.get("userId");
  if (userIdValue !== undefined && scope !== "all") {
    throw validationError({ location: "query", path: "/userId" }, "userId is permitted only with scope=all.");
  }
  const userId = userIdValue === undefined ? undefined : requireOpaqueIdentifier(userIdValue, { location: "query", path: "/userId" });
  const status = values.get("status") as OrderListQuery["status"];
  if (status !== undefined && !["CONFIRMED", "PAYMENT_FAILED", "COMPLETED", "CANCELLED"].includes(status)) {
    throw validationError({ location: "query", path: "/status" }, "Expected a supported order status.");
  }
  const fromValue = values.get("createdFrom");
  const toValue = values.get("createdTo");
  const createdFrom = fromValue === undefined ? undefined : parseDate(fromValue, { location: "query", path: "/createdFrom" });
  const createdTo = toValue === undefined ? undefined : parseDate(toValue, { location: "query", path: "/createdTo" });
  if (createdFrom !== undefined && createdTo !== undefined && createdFrom >= createdTo) {
    throw validationError({ location: "query", path: jsonPointer("createdTo") }, "createdFrom must be earlier than createdTo.");
  }
  const sort = values.get("sort") ?? "-createdAt";
  if (sort !== "createdAt" && sort !== "-createdAt") {
    throw validationError({ location: "query", path: "/sort" }, "Expected createdAt or -createdAt.");
  }
  paginationWindow(pagination);
  return { ...pagination, scope, userId, status, createdFrom, createdTo, sort };
}

export function validateOrderId(value: unknown): string {
  return requireOpaqueIdentifier(value, { location: "path", path: "/orderId" });
}

