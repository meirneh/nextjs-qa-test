import "server-only";

import type { CategoryRecord } from "./category.repository.ts";

export type CategoryPublic = Readonly<{ id: string; name: string }>;
export type CategoryAdmin = CategoryPublic & Readonly<{
  archivedAt: string | null;
  createdAt: string;
  updatedAt: string;
}>;
export type CreateCategory = Readonly<{ name: string }>;
export type UpdateCategory = Readonly<{ name: string }>;

export function toCategoryPublic(record: CategoryRecord): CategoryPublic {
  return { id: record.id, name: record.name };
}

export function toCategoryAdmin(record: CategoryRecord): CategoryAdmin {
  return {
    ...toCategoryPublic(record),
    archivedAt: record.archivedAt === null ? null : new Date(record.archivedAt).toISOString(),
    createdAt: new Date(record.createdAt).toISOString(),
    updatedAt: new Date(record.updatedAt).toISOString(),
  };
}
