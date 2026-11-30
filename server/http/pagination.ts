import "server-only";

import { parseQueryInteger } from "./query-parameters.ts";
import { requireSafeInteger, validationError } from "./validation.ts";

export type PaginationInput = Readonly<{ page: number; pageSize: number }>;
export type Pagination = PaginationInput & Readonly<{ totalItems: number; totalPages: number }>;
export type Page<T> = Readonly<{ items: readonly T[]; pagination: Pagination }>;

export function parsePagination(values: ReadonlyMap<string, string>): PaginationInput {
  return {
    page: parseQueryInteger(values.get("page") ?? "1", { location: "query", path: "/page" }, 1),
    pageSize: parseQueryInteger(values.get("pageSize") ?? "20", { location: "query", path: "/pageSize" }, 1, 100),
  };
}

export function paginationWindow(input: PaginationInput): Readonly<{ offset: number; limit: number }> {
  const page = requireSafeInteger(input.page, { location: "query", path: "/page" }, 1);
  const limit = requireSafeInteger(input.pageSize, { location: "query", path: "/pageSize" }, 1, 100);
  const offset = (BigInt(page) - BigInt(1)) * BigInt(limit);
  if (offset > BigInt(Number.MAX_SAFE_INTEGER)) {
    throw validationError({ location: "query", path: "/page" }, "Page offset exceeds the safe integer range.", "OUT_OF_RANGE");
  }
  return { offset: Number(offset), limit };
}

export function pageResponse<T>(items: readonly T[], input: PaginationInput, totalItems: number): Page<T> {
  if (!Number.isSafeInteger(totalItems) || totalItems < 0) {
    throw new RangeError("The total item count must be a non-negative safe integer.");
  }
  const totalPages = Number((BigInt(totalItems) + BigInt(input.pageSize) - BigInt(1)) / BigInt(input.pageSize));
  return { items, pagination: { page: input.page, pageSize: input.pageSize, totalItems, totalPages } };
}
