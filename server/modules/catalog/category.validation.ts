import "server-only";

import { ApplicationError } from "../../http/application-error.ts";
import { parsePagination, paginationWindow } from "../../http/pagination.ts";
import type { PaginationInput } from "../../http/pagination.ts";
import { readQueryParameters } from "../../http/query-parameters.ts";
import {
  assertBodyFields, assertEditablePatch, requireField, requireJsonObject,
  requireOpaqueIdentifier, requireString, validationError,
} from "../../http/validation.ts";
import type { CategorySort, Visibility } from "./category.repository.ts";

export type CategoryListQuery = PaginationInput & Readonly<{ sort: CategorySort; visibility: Visibility }>;

export function validateCategoryId(value: unknown): string {
  return requireOpaqueIdentifier(value, { location: "path", path: "/categoryId" });
}

export function validateCategoryInput(value: unknown, patch = false): Readonly<{ name: string; nameKey: string }> {
  const body = requireJsonObject(value);
  assertBodyFields(body, ["name"], ["id", "nameKey", "archivedAt", "createdAt", "updatedAt"]);
  if (patch) assertEditablePatch(body, ["name"]);
  const target = { location: "body", path: "/name" } as const;
  const name = requireString(requireField(body, "name"), target).trim();
  if (name.includes("\0") || Array.from(name).length < 1 || Array.from(name).length > 160) {
    throw validationError(target, "Name must contain 1-160 Unicode code points and no null characters.");
  }
  const nameKey = name.toLowerCase();
  if (nameKey === "all") {
    throw new ApplicationError({
      status: 422, code: "RESERVED_CATEGORY_NAME", publicDetail: "This category name is reserved.",
      extensions: { errors: [{ ...target, code: "RESERVED_CATEGORY_NAME", message: "This category name is reserved." }] },
    });
  }
  return { name, nameKey };
}

export function parseCategoryQuery(parameters: URLSearchParams): CategoryListQuery {
  const values = readQueryParameters(parameters, ["page", "pageSize", "sort", "visibility"]);
  const pagination = parsePagination(values);
  paginationWindow(pagination);
  const sort = values.get("sort") ?? "name";
  if (sort !== "name" && sort !== "-name") {
    throw validationError({ location: "query", path: "/sort" }, "Expected name or -name.");
  }
  const visibility = values.get("visibility") ?? "ACTIVE";
  if (visibility !== "ACTIVE" && visibility !== "ARCHIVED" && visibility !== "ALL") {
    throw validationError({ location: "query", path: "/visibility" }, "Expected ACTIVE, ARCHIVED or ALL.");
  }
  return { ...pagination, sort, visibility };
}
