import "server-only";

import { parsePagination, paginationWindow } from "../../http/pagination.ts";
import type { PaginationInput } from "../../http/pagination.ts";
import { parseQueryInteger, readQueryParameters } from "../../http/query-parameters.ts";
import {
  assertBodyFields, assertEditablePatch, hasField, requireField, requireJsonObject,
  requireOpaqueIdentifier, requireSafeInteger, requireString, validationError,
} from "../../http/validation.ts";
import type { ValidationTarget } from "../../http/validation.ts";
import type { CreateProduct, ExpectedVersion, UpdateProduct } from "./product.dto.ts";
import type { ProductFilters, ProductSort } from "./product.repository.ts";

export type ProductListQuery = PaginationInput & ProductFilters & Readonly<{ sort: ProductSort }>;

const editableFields = ["name", "description", "priceMinor", "categoryId", "imageUrl", "rating", "reviewsCount"] as const;
const immutableFields = ["id", "category", "currency", "stockQuantity", "returnableQuantity", "maximumAllowedStock", "inStock", "version", "archivedAt", "createdAt", "updatedAt"];

export function validateProductId(value: unknown): string {
  return requireOpaqueIdentifier(value, { location: "path", path: "/productId" });
}

function productText(value: unknown, field: "name" | "description", maximum: number): string {
  const target = { location: "body", path: `/${field}` } as const;
  const text = requireString(value, target).trim();
  const length = Array.from(text).length;
  if (text.includes("\0") || length < 1 || length > maximum) {
    throw validationError(target, `Expected 1-${maximum} Unicode code points and no null characters.`);
  }
  return text;
}

export function validateProductImageUrl(value: unknown): string {
  const target = { location: "body", path: "/imageUrl" } as const;
  const text = requireString(value, target);
  if (Array.from(text).length > 2048 || /[\s\u0000-\u001f\u007f\\]/u.test(text)) {
    throw validationError(target, "Expected an HTTPS image URL of at most 2048 characters.");
  }
  let url: URL;
  try {
    url = new URL(text);
  } catch {
    throw validationError(target, "Expected an absolute HTTPS image URL.");
  }
  if (
    !/^https:\/\//i.test(text) || url.protocol !== "https:" ||
    url.hostname !== "images.unsplash.com" || url.port !== "" ||
    url.username !== "" || url.password !== "" || text.includes("#")
  ) {
    throw validationError(target, "Expected HTTPS on images.unsplash.com without credentials, a nondefault port or a fragment.");
  }
  if (!/^\/photo-[^/]*$/.test(url.pathname)) {
    throw validationError(target, "Expected a single-segment image path matching /photo-*.");
  }
  if (url.search !== "?w=500&h=500&fit=crop") {
    throw validationError(target, "Expected the exact image query ?w=500&h=500&fit=crop.");
  }
  return text;
}

function catalogFields(body: Record<string, unknown>, creating: boolean): Partial<CreateProduct> {
  const values: Partial<{ -readonly [K in keyof CreateProduct]: CreateProduct[K] }> = {};
  if (creating || hasField(body, "name")) values.name = productText(requireField(body, "name"), "name", 160);
  if (creating || hasField(body, "description")) values.description = productText(requireField(body, "description"), "description", 5000);
  if (creating || hasField(body, "categoryId")) {
    values.categoryId = requireOpaqueIdentifier(requireField(body, "categoryId"), { location: "body", path: "/categoryId" });
  }
  if (creating || hasField(body, "imageUrl")) values.imageUrl = validateProductImageUrl(requireField(body, "imageUrl"));
  if (creating || hasField(body, "priceMinor")) {
    values.priceMinor = requireSafeInteger(requireField(body, "priceMinor"), { location: "body", path: "/priceMinor" }, 1);
  }
  if (hasField(body, "rating")) {
    const rating = body.rating;
    const target = { location: "body", path: "/rating" } as const;
    if (typeof rating !== "number") throw validationError(target, "Expected a number.", "INVALID_TYPE");
    if (!Number.isFinite(rating) || rating < 0 || rating > 5) {
      throw validationError(target, "Expected a finite rating between zero and five.", "OUT_OF_RANGE");
    }
    values.rating = rating;
  } else if (creating) values.rating = 0;
  if (hasField(body, "reviewsCount")) {
    values.reviewsCount = requireSafeInteger(body.reviewsCount, { location: "body", path: "/reviewsCount" }, 0);
  } else if (creating) values.reviewsCount = 0;
  return values;
}

export function validateCreateProduct(value: unknown): CreateProduct & Required<Pick<CreateProduct, "rating" | "reviewsCount">> {
  const body = requireJsonObject(value);
  assertBodyFields(body, editableFields, immutableFields);
  // catalogFields requires every mandatory field and supplies both numeric defaults.
  return catalogFields(body, true) as CreateProduct & Required<Pick<CreateProduct, "rating" | "reviewsCount">>;
}

export function validateUpdateProduct(value: unknown): UpdateProduct {
  const body = requireJsonObject(value);
  assertBodyFields(body, [...editableFields, "expectedVersion"], immutableFields);
  assertEditablePatch(body, editableFields);
  return { ...catalogFields(body, false), expectedVersion: requireSafeInteger(requireField(body, "expectedVersion"), { location: "body", path: "/expectedVersion" }, 0) };
}

export function validateExpectedVersion(value: unknown): ExpectedVersion {
  const body = requireJsonObject(value);
  assertBodyFields(body, ["expectedVersion"], immutableFields);
  return { expectedVersion: requireSafeInteger(requireField(body, "expectedVersion"), { location: "body", path: "/expectedVersion" }, 0) };
}

export function parseDeleteProductQuery(parameters: URLSearchParams): ExpectedVersion {
  const values = readQueryParameters(parameters, ["expectedVersion"]);
  const target = { location: "query", path: "/expectedVersion" } as const;
  const value = values.get("expectedVersion");
  if (value === undefined) throw validationError(target, "This query parameter is required.");
  return { expectedVersion: parseQueryInteger(value, target, 0) };
}

export function parseProductQuery(parameters: URLSearchParams): ProductListQuery {
  const values = readQueryParameters(parameters, ["page", "pageSize", "search", "categoryId", "minPriceMinor", "maxPriceMinor", "availability", "visibility", "sort"]);
  const pagination = parsePagination(values);
  paginationWindow(pagination);
  const sort = values.get("sort") ?? "name";
  if (sort !== "name" && sort !== "-name" && sort !== "priceMinor" && sort !== "-priceMinor" && sort !== "-rating") {
    throw validationError({ location: "query", path: "/sort" }, "Unsupported product sort.");
  }
  const visibility = values.get("visibility") ?? "ACTIVE";
  if (visibility !== "ACTIVE" && visibility !== "ARCHIVED" && visibility !== "ALL") {
    throw validationError({ location: "query", path: "/visibility" }, "Expected ACTIVE, ARCHIVED or ALL.");
  }
  const availability = values.get("availability");
  if (availability !== undefined && availability !== "IN_STOCK" && availability !== "OUT_OF_STOCK") {
    throw validationError({ location: "query", path: "/availability" }, "Expected IN_STOCK or OUT_OF_STOCK.");
  }
  const categoryId = values.has("categoryId")
    ? requireOpaqueIdentifier(values.get("categoryId"), { location: "query", path: "/categoryId" }) : undefined;
  const search = values.get("search")?.trim();
  if (search !== undefined && (Array.from(search).length < 1 || Array.from(search).length > 200)) {
    throw validationError({ location: "query", path: "/search" }, "Search must contain 1-200 Unicode code points.");
  }
  const priceBound = (field: "minPriceMinor" | "maxPriceMinor"): number | undefined => {
    const value = values.get(field);
    const target: ValidationTarget = { location: "query", path: `/${field}` };
    return value === undefined ? undefined : parseQueryInteger(value, target, 0);
  };
  const minPriceMinor = priceBound("minPriceMinor");
  const maxPriceMinor = priceBound("maxPriceMinor");
  if (minPriceMinor !== undefined && maxPriceMinor !== undefined && minPriceMinor > maxPriceMinor) {
    throw validationError({ location: "query", path: "/minPriceMinor" }, "Minimum price must not exceed maximum price.");
  }
  return { ...pagination, sort, visibility, availability, categoryId, search, minPriceMinor, maxPriceMinor };
}
