import "server-only";

import type { CategoryPublic } from "./category.dto.ts";
import type { CatalogProductRecord, ProductRecord } from "./product.repository.ts";

export type ProductPublic = Readonly<{
  id: string;
  name: string;
  description: string;
  priceMinor: number;
  currency: "USD";
  category: CategoryPublic;
  imageUrl: string;
  inStock: boolean;
  rating: number;
  reviewsCount: number;
}>;
export type ProductAdmin = ProductPublic & Readonly<{
  version: number;
  archivedAt: string | null;
  createdAt: string;
  updatedAt: string;
}>;
export type CreateProduct = Readonly<{
  name: string;
  description: string;
  priceMinor: number;
  categoryId: string;
  imageUrl: string;
  rating?: number;
  reviewsCount?: number;
}>;
export type UpdateProduct = Readonly<Partial<CreateProduct> & { expectedVersion: number }>;
export type ExpectedVersion = Readonly<{ expectedVersion: number }>;

export function toProductPublic(record: CatalogProductRecord | ProductRecord): ProductPublic {
  return {
    id: record.id,
    name: record.name,
    description: record.description,
    priceMinor: record.priceMinor,
    currency: record.currency,
    category: { id: record.category.id, name: record.category.name },
    imageUrl: record.imageUrl,
    inStock: "inStock" in record ? record.inStock : record.stockQuantity > 0,
    rating: record.rating,
    reviewsCount: record.reviewsCount,
  };
}

export function toProductAdmin(record: CatalogProductRecord | ProductRecord): ProductAdmin {
  return {
    ...toProductPublic(record),
    version: record.version,
    archivedAt: record.archivedAt === null ? null : new Date(record.archivedAt).toISOString(),
    createdAt: new Date(record.createdAt).toISOString(),
    updatedAt: new Date(record.updatedAt).toISOString(),
  };
}
