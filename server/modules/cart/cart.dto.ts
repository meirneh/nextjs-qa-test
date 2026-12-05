import "server-only";

import type { CartRecord, CurrentCartLine } from "./cart.repository.ts";

export type CartItemIssue =
  | "PRODUCT_ARCHIVED"
  | "CATEGORY_ARCHIVED"
  | "STOCK_INSUFFICIENT"
  | "MONEY_LIMIT_EXCEEDED";

export type CartItem = Readonly<{
  product: Readonly<{
    id: string;
    name: string;
    imageUrl: string;
    archived: boolean;
    category: Readonly<{
      id: string;
      name: string;
      archived: boolean;
    }>;
  }>;
  quantity: number;
  priceMinor: number;
  currency: "USD";
  availableQuantity: number;
  lineTotal: number | null;
  issues: readonly CartItemIssue[];
}>;

export type Cart = Readonly<{
  id: string | null;
  version: number;
  items: readonly CartItem[];
  updatedAt: string | null;
}>;

export type AddCartItem = Readonly<{
  productId: string;
  quantity: number;
  expectedVersion: number;
}>;

export type SetCartItemQuantity = Readonly<{
  quantity: number;
  expectedVersion: number;
}>;

export type ExpectedCartVersion = Readonly<{
  expectedVersion: number;
}>;

function toCartItem(line: CurrentCartLine): CartItem {
  const issues: CartItemIssue[] = [];
  if (line.product.archivedAt !== null) issues.push("PRODUCT_ARCHIVED");
  if (line.category.archivedAt !== null) issues.push("CATEGORY_ARCHIVED");
  if (line.item.quantity > line.product.stockQuantity) issues.push("STOCK_INSUFFICIENT");

  const calculatedLineTotal = line.product.priceMinor * line.item.quantity;
  const lineTotal = Number.isSafeInteger(calculatedLineTotal)
    ? calculatedLineTotal
    : null;
  if (lineTotal === null) issues.push("MONEY_LIMIT_EXCEEDED");

  return {
    product: {
      id: line.product.id,
      name: line.product.name,
      imageUrl: line.product.imageUrl,
      archived: line.product.archivedAt !== null,
      category: {
        id: line.category.id,
        name: line.category.name,
        archived: line.category.archivedAt !== null,
      },
    },
    quantity: line.item.quantity,
    priceMinor: line.product.priceMinor,
    currency: line.product.currency,
    availableQuantity: Math.min(line.product.stockQuantity, 100),
    lineTotal,
    issues,
  };
}

export function toCart(
  record: CartRecord | undefined,
  lines: readonly CurrentCartLine[] = [],
): Cart {
  if (record === undefined) {
    return { id: null, version: 0, items: [], updatedAt: null };
  }

  const items = [...lines]
    .sort((left, right) => left.product.id < right.product.id
      ? -1
      : left.product.id > right.product.id ? 1 : 0)
    .map(toCartItem);
  return {
    id: record.id,
    version: record.version,
    items,
    updatedAt: new Date(record.updatedAt).toISOString(),
  };
}
