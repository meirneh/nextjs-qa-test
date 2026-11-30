import "server-only";

import type { InventoryRecord } from "../catalog/product.repository.ts";

export type InventoryItem = Readonly<{
  productId: string;
  productName: string;
  categoryId: string;
  archived: boolean;
  stockQuantity: number;
  inStock: boolean;
  returnableQuantity: number;
  maximumAllowedStock: number;
  version: number;
}>;

export type SetInventory = Readonly<{
  stockQuantity: number;
  expectedVersion: number;
}>;

export function toInventoryItem(
  record: InventoryRecord,
  returnableQuantity: number,
): InventoryItem {
  return {
    productId: record.id,
    productName: record.name,
    categoryId: record.categoryId,
    archived: record.archivedAt !== null,
    stockQuantity: record.stockQuantity,
    inStock: record.stockQuantity > 0,
    returnableQuantity,
    maximumAllowedStock: 10_000 - returnableQuantity,
    version: record.version,
  };
}
