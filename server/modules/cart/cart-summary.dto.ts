import "server-only";

import type { CartItemIssue } from "./cart.dto.ts";

export type CartTotals = Readonly<{
  subtotalMinor: number;
  taxRateBps: 1000;
  taxMinor: number;
  shippingMinor: 0;
  totalMinor: number;
  currency: "USD";
}>;

export type CartSummaryIssue = Readonly<{
  code: CartItemIssue | "CART_EMPTY";
  productId: string | null;
}>;

export type CartSummary = Readonly<{
  totals: CartTotals | null;
  checkoutEligible: boolean;
  issues: readonly CartSummaryIssue[];
  summaryToken: string | null;
  expiresAt: string | null;
}>;

export type ConfirmCheckout = Readonly<{
  summaryToken: string;
  idempotencyKey: string;
}>;

export type CheckoutConfirmation = Readonly<{
  confirmationToken: string;
  expiresAt: string;
}>;
