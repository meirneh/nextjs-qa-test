import "server-only";

import type { Cart } from "./cart.dto.ts";

export type CartMergeConflict = Readonly<{
  productId: string;
  sourceQuantity: number;
  targetQuantity: number;
  combinedQuantity: number;
  maximumQuantity: 100;
}>;

export type PendingMerge =
  | Readonly<{
      status: "NONE";
      source: null;
      target: Cart;
      conflicts: readonly [];
    }>
  | Readonly<{
      status: "PENDING";
      source: Cart;
      target: Cart;
      conflicts: readonly CartMergeConflict[];
    }>;

export type ReduceMergeItem = Readonly<{
  quantity: number;
  expectedVersion: number;
}>;

export type RetryMerge = Readonly<{
  expectedSourceVersion: number;
  expectedTargetVersion: number;
}>;

export type MergeResult = Readonly<{
  status: "MERGED" | "NO_PENDING_SOURCE";
  cart: Cart;
}>;

