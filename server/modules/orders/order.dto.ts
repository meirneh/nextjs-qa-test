import "server-only";

import type { PaginationInput } from "../../http/pagination.ts";
import type { OrderFilters, OrderHistoryRecord, OrderSort } from "./order.repository.ts";

export type OrderSummary = Readonly<{
  id: string;
  orderNumber: string;
  status: OrderHistoryRecord["status"];
  createdAt: string;
  totalMinor: number;
  currency: "USD";
  itemCount: number;
  paymentStatus: "APPROVED" | "REJECTED" | "VOIDED";
}>;

export type Order = Readonly<{
  id: string;
  orderNumber: string;
  userId: string | null;
  status: OrderHistoryRecord["status"];
  customer: Readonly<{ firstName: string; lastName: string; email: string; phone: string }>;
  shipping: Readonly<{ address: string; city: string; state: string; zipCode: string }>;
  items: readonly Readonly<{
    productId: string;
    name: string;
    quantity: number;
    unitPriceMinor: number;
    lineTotalMinor: number;
  }>[];
  totals: Readonly<{
    subtotalMinor: number;
    taxRateBps: number;
    taxMinor: number;
    shippingMinor: number;
    totalMinor: number;
    currency: "USD";
  }>;
  payment: Readonly<{
    reference: string;
    result: "APPROVED" | "REJECTED";
    status: "APPROVED" | "REJECTED" | "VOIDED";
    amountMinor: number;
    currency: "USD";
    rejectionCode: string | null;
    processedAt: string;
    voidedAt: string | null;
  }>;
  createdAt: string;
  completedAt: string | null;
  cancelledAt: string | null;
}>;

export type OrderListQuery = PaginationInput & Readonly<{
  scope: "mine" | "all";
  userId?: string;
  status?: OrderFilters["status"];
  createdFrom?: number;
  createdTo?: number;
  sort: OrderSort;
}>;

