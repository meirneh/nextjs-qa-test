import "server-only";

import type { CartTotals } from "../cart/cart-summary.dto.ts";

export type CheckoutRequest = Readonly<{
  confirmationToken: string;
  customer: Readonly<{ firstName: string; lastName: string; email: string; phone: string }>;
  shipping: Readonly<{ address: string; city: string; state: string; zipCode: string }>;
  payment: Readonly<{ scenario: "APPROVED" | "REJECTED" }>;
}>;

export type CheckoutResult = Readonly<{
  orderId: string;
  orderNumber: string;
  status: "CONFIRMED" | "PAYMENT_FAILED";
  createdAt: string;
  totals: CartTotals;
  payment: Readonly<{
    reference: string;
    result: "APPROVED" | "REJECTED";
    amountMinor: number;
    currency: "USD";
    rejectionCode: string | null;
    processedAt: string;
  }>;
}>;
