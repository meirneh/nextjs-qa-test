import "server-only";

import { parsePagination, paginationWindow } from "../../http/pagination.ts";
import type { PaginationInput } from "../../http/pagination.ts";
import { readQueryParameters } from "../../http/query-parameters.ts";
import {
  assertBodyFields,
  requireField,
  requireJsonObject,
  requireOpaqueIdentifier,
  requireSafeInteger,
  validationError,
} from "../../http/validation.ts";
import type { InventoryFilters, InventorySort } from "../catalog/product.repository.ts";
import type { SetInventory } from "./inventory.dto.ts";

export type InventoryListQuery = PaginationInput & InventoryFilters & Readonly<{
  sort: InventorySort;
}>;

export function validateInventoryProductId(value: unknown): string {
  return requireOpaqueIdentifier(value, { location: "path", path: "/productId" });
}

export function validateSetInventory(value: unknown): SetInventory {
  const body = requireJsonObject(value);
  assertBodyFields(body, ["stockQuantity", "expectedVersion"]);
  return {
    stockQuantity: requireSafeInteger(
      requireField(body, "stockQuantity"),
      { location: "body", path: "/stockQuantity" },
      0,
      10_000,
    ),
    expectedVersion: requireSafeInteger(
      requireField(body, "expectedVersion"),
      { location: "body", path: "/expectedVersion" },
      0,
    ),
  };
}

export function parseInventoryQuery(parameters: URLSearchParams): InventoryListQuery {
  const values = readQueryParameters(parameters, [
    "search",
    "categoryId",
    "availability",
    "visibility",
    "sort",
    "page",
    "pageSize",
  ]);
  const pagination = parsePagination(values);
  paginationWindow(pagination);

  const sort = values.get("sort") ?? "name";
  if (sort !== "name" && sort !== "stockQuantity" && sort !== "-stockQuantity") {
    throw validationError({ location: "query", path: "/sort" }, "Unsupported inventory sort.");
  }

  const visibility = values.get("visibility") ?? "ALL";
  if (visibility !== "ACTIVE" && visibility !== "ARCHIVED" && visibility !== "ALL") {
    throw validationError(
      { location: "query", path: "/visibility" },
      "Expected ACTIVE, ARCHIVED or ALL.",
    );
  }

  const availability = values.get("availability");
  if (availability !== undefined && availability !== "IN_STOCK" && availability !== "OUT_OF_STOCK") {
    throw validationError(
      { location: "query", path: "/availability" },
      "Expected IN_STOCK or OUT_OF_STOCK.",
    );
  }

  const categoryId = values.has("categoryId")
    ? requireOpaqueIdentifier(values.get("categoryId"), { location: "query", path: "/categoryId" })
    : undefined;
  const search = values.get("search")?.trim();
  if (search !== undefined && (Array.from(search).length < 1 || Array.from(search).length > 200)) {
    throw validationError(
      { location: "query", path: "/search" },
      "Search must contain 1-200 Unicode code points.",
    );
  }

  return { ...pagination, search, categoryId, availability, visibility, sort };
}
