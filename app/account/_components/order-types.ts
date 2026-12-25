export type OrderStatus = "CONFIRMED" | "PAYMENT_FAILED" | "COMPLETED" | "CANCELLED";

export type OrderSummary = Readonly<{
  id: string;
  orderNumber: string;
  status: OrderStatus;
  createdAt: string;
  totalMinor: number;
  currency: "USD";
  itemCount: number;
  paymentStatus: "APPROVED" | "REJECTED" | "VOIDED";
}>;

export type OrderPage = Readonly<{
  items: OrderSummary[];
  pagination: Readonly<{
    page: number;
    pageSize: number;
    totalItems: number;
    totalPages: number;
  }>;
}>;

export type OrderDetail = Readonly<{
  id: string;
  orderNumber: string;
  userId: string | null;
  status: OrderStatus;
  customer: Readonly<{
    firstName: string;
    lastName: string;
    email: string;
    phone: string;
  }>;
  shipping: Readonly<{
    address: string;
    city: string;
    state: string;
    zipCode: string;
  }>;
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
    result: "APPROVED" | "REJECTED";
    status: "APPROVED" | "REJECTED" | "VOIDED";
    amountMinor: number;
    currency: "USD";
  }>;
  createdAt: string;
  completedAt: string | null;
  cancelledAt: string | null;
}>;
