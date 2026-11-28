import "server-only";

import { and, eq, gte, inArray, isNull, lt, sql } from "drizzle-orm";
import type { SQL } from "drizzle-orm";

import { withReadExecutor, withWriteExecutor } from "../../database/repository-context.ts";
import type { ReadContext, TransactionContext } from "../../database/repository-context.ts";
import type { ConditionalWrite, OffsetWindow } from "../../database/repository-types.ts";
import { orders } from "../../database/schema/orders.ts";
import { orderItems } from "../../database/schema/order-items.ts";
import { payments } from "../../database/schema/payments.ts";

type O = typeof orders.$inferSelect;
type OI = typeof orderItems.$inferSelect;
type Pay = typeof payments.$inferSelect;

export type OrderRecord = Readonly<Omit<
  O,
  "checkoutKey" | "checkoutSubjectHash" | "checkoutRequestHash" |
  "checkoutCartIdSnapshot" | "checkoutCartVersion"
>>;

export type OrderAccessRecord = Readonly<Pick<
  O,
  "id" | "userId" | "checkoutSubjectHash" | "guestAccessExpiresAt"
>>;

export type OrderItemRecord = Readonly<OI>;
export type PaymentRecord = Readonly<Pay>;

export type NewOrder = Readonly<
  Pick<
    O,
    "id" | "orderNumber" |
    "checkoutKey" | "checkoutSubjectHash" | "checkoutRequestHash" |
    "checkoutCartIdSnapshot" | "checkoutCartVersion" |
    "customerFirstName" | "customerLastName" |
    "customerEmail" | "customerPhone" |
    "shippingAddressLine" | "shippingCity" |
    "shippingState" | "shippingPostalCode" |
    "currency" | "subtotalMinor" | "taxRateBps" |
    "taxMinor" | "shippingMinor" | "totalMinor" | "createdAt"
  >
  & {
    status: "CONFIRMED" | "PAYMENT_FAILED";
    currency: "USD";
    taxRateBps: 1000;
    shippingMinor: 0;
  }
  & (
    | { userId: string; guestAccessExpiresAt: null }
    | { userId: null; guestAccessExpiresAt: number }
  )
>;

export type NewOrderItem = Readonly<Pick<
  OI,
  "productId" | "productNameSnapshot" | "categoryNameSnapshot" |
  "quantity" | "unitPriceMinor" | "lineTotalMinor"
>>;

export type NewPayment = Readonly<
  Pick<
    Pay,
    "orderId" | "simulationReference" |
    "amountMinor" | "currency" | "processedAt"
  >
  & { currency: "USD" }
  & (
    | { result: "APPROVED"; rejectionCode: null }
    | { result: "REJECTED"; rejectionCode: string }
  )
>;

export type OrderHistoryRecord = Readonly<Pick<
  O,
  "id" | "orderNumber" | "userId" | "status" |
  "createdAt" | "totalMinor" | "currency"
> & {
  itemCount: number;
  paymentResult: Pay["result"] | null;
  paymentVoidedAt: Pay["voidedAt"];
}>;

export type CheckoutRecord = Readonly<Pick<
  O,
  "id" | "orderNumber" | "userId" |
  "checkoutSubjectHash" | "checkoutRequestHash" |
  "createdAt" | "currency" | "subtotalMinor" | "taxRateBps" |
  "taxMinor" | "shippingMinor" | "totalMinor" | "guestAccessExpiresAt"
> & {
  originalPayment: Readonly<Omit<Pay, "voidedAt">> | undefined;
}>;

export type OrderStatus = O["status"];
export type OrderSort = "createdAt" | "-createdAt";

export type OrderSelection =
  | Readonly<{ kind: "USER"; userId: string }>
  | Readonly<{ kind: "ALL" }>;

export type OrderFilters = Readonly<{
  selection: OrderSelection;
  status?: OrderStatus;
  createdFrom?: number;
  createdTo?: number;
}>;

export type OrderQuery = OrderFilters & Readonly<{
  sort: OrderSort;
  window: OffsetWindow;
}>;

export type OrderTransitionRecord = Readonly<Pick<
  O,
  "id" | "status" | "completedAt" | "completedByUserId" |
  "cancelledAt" | "cancelledByUserId"
>>;

export type PaymentVoidRecord =
  Readonly<Pick<Pay, "orderId" | "result" | "voidedAt">>;

export type OrderTransition = Readonly<{
  to: "CANCELLED" | "COMPLETED";
  actorUserId: string;
  at: number;
}>;

const orderFields = {
  id: orders.id,
  orderNumber: orders.orderNumber,
  userId: orders.userId,
  status: orders.status,
  customerFirstName: orders.customerFirstName,
  customerLastName: orders.customerLastName,
  customerEmail: orders.customerEmail,
  customerPhone: orders.customerPhone,
  shippingAddressLine: orders.shippingAddressLine,
  shippingCity: orders.shippingCity,
  shippingState: orders.shippingState,
  shippingPostalCode: orders.shippingPostalCode,
  currency: orders.currency,
  subtotalMinor: orders.subtotalMinor,
  taxRateBps: orders.taxRateBps,
  taxMinor: orders.taxMinor,
  shippingMinor: orders.shippingMinor,
  totalMinor: orders.totalMinor,
  guestAccessExpiresAt: orders.guestAccessExpiresAt,
  createdAt: orders.createdAt,
  completedAt: orders.completedAt,
  completedByUserId: orders.completedByUserId,
  cancelledAt: orders.cancelledAt,
  cancelledByUserId: orders.cancelledByUserId,
};

const orderAccessFields = {
  id: orders.id,
  userId: orders.userId,
  checkoutSubjectHash: orders.checkoutSubjectHash,
  guestAccessExpiresAt: orders.guestAccessExpiresAt,
};

const orderItemFields = {
  orderId: orderItems.orderId,
  productId: orderItems.productId,
  productNameSnapshot: orderItems.productNameSnapshot,
  categoryNameSnapshot: orderItems.categoryNameSnapshot,
  quantity: orderItems.quantity,
  unitPriceMinor: orderItems.unitPriceMinor,
  lineTotalMinor: orderItems.lineTotalMinor,
};

const paymentFields = {
  orderId: payments.orderId,
  simulationReference: payments.simulationReference,
  result: payments.result,
  amountMinor: payments.amountMinor,
  currency: payments.currency,
  rejectionCode: payments.rejectionCode,
  processedAt: payments.processedAt,
  voidedAt: payments.voidedAt,
};

function assertIdentifier(id: string): void {
  if (
    typeof id !== "string" || id.length < 1 || id.length > 128 ||
    /[^a-zA-Z0-9_-]/.test(id)
  ) {
    throw new TypeError("A schema-compatible order identifier is required.");
  }
}

export function findOrderById(
  ctx: ReadContext,
  id: string,
): OrderRecord | undefined {
  return withReadExecutor(ctx, (executor) => {
    assertIdentifier(id);
    return executor.select(orderFields).from(orders).where(eq(orders.id, id)).get();
  });
}

export function findOrderAccessById(
  ctx: ReadContext,
  id: string,
): OrderAccessRecord | undefined {
  return withReadExecutor(ctx, (executor) => {
    assertIdentifier(id);
    return executor.select(orderAccessFields).from(orders).where(eq(orders.id, id)).get();
  });
}

export function listOrderItems(
  ctx: ReadContext,
  orderId: string,
): readonly OrderItemRecord[] {
  return withReadExecutor(ctx, (executor) => {
    assertIdentifier(orderId);
    return executor.select(orderItemFields).from(orderItems)
      .where(eq(orderItems.orderId, orderId)).all();
  });
}

export function findPayment(
  ctx: ReadContext,
  orderId: string,
): PaymentRecord | undefined {
  return withReadExecutor(ctx, (executor) => {
    assertIdentifier(orderId);
    return executor.select(paymentFields).from(payments)
      .where(eq(payments.orderId, orderId)).get();
  });
}

function assertWriteObject(value: unknown): void {
  if (value === null || typeof value !== "object" || Array.isArray(value)) {
    throw new TypeError("An order repository write object is required.");
  }
}

function assertText(value: string, maxLength?: number): void {
  // Match SQLite length() and trim(): code points and ASCII spaces only.
  if (
    typeof value !== "string" || value.includes("\0") ||
    value.replaceAll(" ", "").length === 0 ||
    (maxLength !== undefined && Array.from(value).length > maxLength)
  ) {
    throw new TypeError("A schema-compatible historical text value is required.");
  }
}

function assertInteger(
  value: number,
  min: number,
  max = Number.MAX_SAFE_INTEGER,
): void {
  if (!Number.isSafeInteger(value) || value < min || value > max) {
    throw new TypeError("A safe integer within the schema range is required.");
  }
}

function assertTimestamp(at: number): void {
  assertInteger(at, 0, 8_640_000_000_000_000);
}

function assertHash(hash: string): void {
  if (
    typeof hash !== "string" || hash.length !== 64 ||
    /[^a-f0-9]/.test(hash)
  ) {
    throw new TypeError("A lowercase hexadecimal checkout hash is required.");
  }
}

export function insertOrder(
  ctx: TransactionContext,
  input: NewOrder,
): OrderRecord {
  return withWriteExecutor(ctx, (executor) => {
    assertWriteObject(input);
    assertIdentifier(input.id);
    assertText(input.orderNumber);
    if (input.status !== "CONFIRMED" && input.status !== "PAYMENT_FAILED") {
      throw new TypeError("A CONFIRMED or PAYMENT_FAILED initial order status is required.");
    }
    if (
      typeof input.checkoutKey !== "string" || input.checkoutKey.length !== 36 ||
      !/^[a-f0-9]{8}-[a-f0-9]{4}-[a-f0-9]{4}-[a-f0-9]{4}-[a-f0-9]{12}$/.test(input.checkoutKey)
    ) {
      throw new TypeError("A schema-compatible checkout key is required.");
    }
    assertHash(input.checkoutSubjectHash);
    assertHash(input.checkoutRequestHash);
    assertIdentifier(input.checkoutCartIdSnapshot);
    assertInteger(input.checkoutCartVersion, 0);
    assertTimestamp(input.createdAt);
    if (input.userId === null) {
      assertTimestamp(input.guestAccessExpiresAt);
      if (input.guestAccessExpiresAt <= input.createdAt) {
        throw new TypeError("Guest order access must expire after order creation.");
      }
    } else {
      assertIdentifier(input.userId);
      if (input.guestAccessExpiresAt !== null) {
        throw new TypeError("A registered user order cannot have guest access expiry.");
      }
    }
    assertText(input.customerFirstName, 80);
    assertText(input.customerLastName, 80);
    assertText(input.customerEmail, 254);
    // SQLite trim() removes ASCII spaces and lower() folds ASCII letters.
    if (
      input.customerEmail !== input.customerEmail.replace(/^ +| +$/g, "") ||
      /[A-Z]/.test(input.customerEmail)
    ) {
      throw new TypeError("A schema-compatible normalized customer email is required.");
    }
    if (
      typeof input.customerPhone !== "string" || input.customerPhone.length !== 10 ||
      /[^0-9]/.test(input.customerPhone)
    ) {
      throw new TypeError("A ten-digit customer phone is required.");
    }
    assertText(input.shippingAddressLine, 200);
    assertText(input.shippingCity, 100);
    assertText(input.shippingState, 100);
    if (
      typeof input.shippingPostalCode !== "string" || input.shippingPostalCode.length !== 5 ||
      /[^0-9]/.test(input.shippingPostalCode)
    ) {
      throw new TypeError("A five-digit shipping postal code is required.");
    }
    if (input.currency !== "USD" || input.taxRateBps !== 1000 || input.shippingMinor !== 0) {
      throw new TypeError("The approved order currency, tax rate and shipping amount are required.");
    }
    assertInteger(input.subtotalMinor, 1);
    assertInteger(input.taxMinor, 0);
    assertInteger(input.totalMinor, 1);

    const row = executor.insert(orders).values({
      id: input.id,
      orderNumber: input.orderNumber,
      userId: input.userId,
      status: input.status,
      checkoutKey: input.checkoutKey,
      checkoutSubjectHash: input.checkoutSubjectHash,
      checkoutRequestHash: input.checkoutRequestHash,
      checkoutCartIdSnapshot: input.checkoutCartIdSnapshot,
      checkoutCartVersion: input.checkoutCartVersion,
      customerFirstName: input.customerFirstName,
      customerLastName: input.customerLastName,
      customerEmail: input.customerEmail,
      customerPhone: input.customerPhone,
      shippingAddressLine: input.shippingAddressLine,
      shippingCity: input.shippingCity,
      shippingState: input.shippingState,
      shippingPostalCode: input.shippingPostalCode,
      currency: input.currency,
      subtotalMinor: input.subtotalMinor,
      taxRateBps: input.taxRateBps,
      taxMinor: input.taxMinor,
      shippingMinor: input.shippingMinor,
      totalMinor: input.totalMinor,
      guestAccessExpiresAt: input.guestAccessExpiresAt,
      createdAt: input.createdAt,
      completedAt: null,
      completedByUserId: null,
      cancelledAt: null,
      cancelledByUserId: null,
    }).returning(orderFields).all()[0];
    if (row === undefined) {
      throw new Error("The order insert returned no persisted record.");
    }
    return row;
  });
}

export function insertOrderItems(
  ctx: TransactionContext,
  orderId: string,
  items: readonly NewOrderItem[],
): void {
  return withWriteExecutor(ctx, (executor) => {
    assertIdentifier(orderId);
    if (!Array.isArray(items)) {
      throw new TypeError("An array of historical order items is required.");
    }
    for (const item of items) {
      assertWriteObject(item);
      assertIdentifier(item.productId);
      assertText(item.productNameSnapshot, 160);
      assertText(item.categoryNameSnapshot, 160);
      assertInteger(item.quantity, 1, 100);
      assertInteger(item.unitPriceMinor, 1);
      assertInteger(item.lineTotalMinor, 1);
      executor.insert(orderItems).values({
        orderId,
        productId: item.productId,
        productNameSnapshot: item.productNameSnapshot,
        categoryNameSnapshot: item.categoryNameSnapshot,
        quantity: item.quantity,
        unitPriceMinor: item.unitPriceMinor,
        lineTotalMinor: item.lineTotalMinor,
      }).run();
    }
  });
}

export function insertPayment(
  ctx: TransactionContext,
  input: NewPayment,
): PaymentRecord {
  return withWriteExecutor(ctx, (executor) => {
    assertWriteObject(input);
    assertIdentifier(input.orderId);
    assertText(input.simulationReference);
    if (input.result === "APPROVED") {
      if (input.rejectionCode !== null) {
        throw new TypeError("An approved payment must have a null rejection code.");
      }
    } else if (input.result === "REJECTED") {
      assertText(input.rejectionCode);
    } else {
      throw new TypeError("An APPROVED or REJECTED payment result is required.");
    }
    if (input.currency !== "USD") {
      throw new TypeError("The approved payment currency is required.");
    }
    assertInteger(input.amountMinor, 1);
    assertTimestamp(input.processedAt);
    const row = executor.insert(payments).values({
      orderId: input.orderId,
      simulationReference: input.simulationReference,
      result: input.result,
      amountMinor: input.amountMinor,
      currency: input.currency,
      rejectionCode: input.rejectionCode,
      processedAt: input.processedAt,
      voidedAt: null,
    }).returning(paymentFields).all()[0];
    if (row === undefined) {
      throw new Error("The payment insert returned no persisted record.");
    }
    return row;
  });
}

const orderSort = {
  createdAt: sql`${orders.createdAt} ASC`,
  "-createdAt": sql`${orders.createdAt} DESC`,
} as const;

function orderPredicate(filters: OrderFilters): SQL | undefined {
  if (filters === null || typeof filters !== "object" || Array.isArray(filters)) {
    throw new TypeError("An order filters object is required.");
  }
  const selection = filters.selection;
  if (selection === null || typeof selection !== "object" || Array.isArray(selection)) {
    throw new TypeError("An order selection object is required.");
  }
  let selectionPredicate: SQL | undefined;
  if (selection.kind === "USER") {
    assertIdentifier(selection.userId);
    selectionPredicate = eq(orders.userId, selection.userId);
  } else if (selection.kind !== "ALL") {
    throw new TypeError("A USER or ALL order selection is required.");
  }
  const status = filters.status;
  if (
    status !== undefined && status !== "CONFIRMED" && status !== "PAYMENT_FAILED" &&
    status !== "COMPLETED" && status !== "CANCELLED"
  ) {
    throw new TypeError("An allowed order status is required.");
  }
  if (filters.createdFrom !== undefined) assertTimestamp(filters.createdFrom);
  if (filters.createdTo !== undefined) assertTimestamp(filters.createdTo);
  if (
    filters.createdFrom !== undefined && filters.createdTo !== undefined &&
    filters.createdFrom >= filters.createdTo
  ) {
    throw new TypeError("The order creation range must have an exclusive upper bound greater than its lower bound.");
  }
  return and(
    selectionPredicate,
    status === undefined ? undefined : eq(orders.status, status),
    filters.createdFrom === undefined ? undefined : gte(orders.createdAt, filters.createdFrom),
    filters.createdTo === undefined ? undefined : lt(orders.createdAt, filters.createdTo),
  );
}

function assertWindow(window: OffsetWindow): void {
  if (
    window === null || typeof window !== "object" || Array.isArray(window) ||
    !Number.isSafeInteger(window.offset) || window.offset < 0 ||
    !Number.isSafeInteger(window.limit) || window.limit <= 0
  ) {
    throw new TypeError("A safe non-negative offset and positive limit are required.");
  }
}

export function findCheckoutByKey(
  ctx: ReadContext,
  checkoutKey: string,
): CheckoutRecord | undefined {
  return withReadExecutor(ctx, (executor) => {
    if (
      typeof checkoutKey !== "string" || checkoutKey.length !== 36 ||
      !/^[a-f0-9]{8}-[a-f0-9]{4}-[a-f0-9]{4}-[a-f0-9]{4}-[a-f0-9]{12}$/.test(checkoutKey)
    ) {
      throw new TypeError("A schema-compatible checkout key is required.");
    }
    const row = executor.select({
      checkout: {
        id: orders.id,
        orderNumber: orders.orderNumber,
        userId: orders.userId,
        checkoutSubjectHash: orders.checkoutSubjectHash,
        checkoutRequestHash: orders.checkoutRequestHash,
        createdAt: orders.createdAt,
        currency: orders.currency,
        subtotalMinor: orders.subtotalMinor,
        taxRateBps: orders.taxRateBps,
        taxMinor: orders.taxMinor,
        shippingMinor: orders.shippingMinor,
        totalMinor: orders.totalMinor,
        guestAccessExpiresAt: orders.guestAccessExpiresAt,
      },
      originalPayment: {
        orderId: payments.orderId,
        simulationReference: payments.simulationReference,
        result: payments.result,
        amountMinor: payments.amountMinor,
        currency: payments.currency,
        rejectionCode: payments.rejectionCode,
        processedAt: payments.processedAt,
      },
    }).from(orders)
      .leftJoin(payments, eq(payments.orderId, orders.id))
      .where(eq(orders.checkoutKey, checkoutKey)).get();
    if (row === undefined) return undefined;
    return {
      ...row.checkout,
      originalPayment: row.originalPayment === null ? undefined : row.originalPayment,
    };
  });
}

export function listOrders(
  ctx: ReadContext,
  query: OrderQuery,
): readonly OrderHistoryRecord[] {
  return withReadExecutor(ctx, (executor) => {
    const predicate = orderPredicate(query);
    const sort = query.sort;
    if (sort !== "createdAt" && sort !== "-createdAt") {
      throw new TypeError("An allowed order sort is required.");
    }
    assertWindow(query.window);
    const rows = executor.select({
      id: orders.id,
      orderNumber: orders.orderNumber,
      userId: orders.userId,
      status: orders.status,
      createdAt: orders.createdAt,
      totalMinor: orders.totalMinor,
      currency: orders.currency,
      itemCount: sql<number>`coalesce((
        select sum(${orderItems.quantity}) from ${orderItems}
        where ${orderItems.orderId} = ${orders.id}
      ), 0)`,
      paymentResult: payments.result,
      paymentVoidedAt: payments.voidedAt,
    }).from(orders)
      .leftJoin(payments, eq(payments.orderId, orders.id))
      .where(predicate)
      .orderBy(orderSort[sort], sql`${orders.id} COLLATE BINARY ASC`)
      .offset(query.window.offset).limit(query.window.limit).all();
    for (const row of rows) assertInteger(row.itemCount, 0);
    return rows;
  });
}

export function countOrders(ctx: ReadContext, filters: OrderFilters): number {
  return withReadExecutor(ctx, (executor) => {
    const predicate = orderPredicate(filters);
    const row = executor.select({ count: sql<number>`count(*)` })
      .from(orders).where(predicate).get();
    if (row === undefined) {
      throw new Error("The order count query returned no result.");
    }
    assertInteger(row.count, 0);
    return row.count;
  });
}

const orderTransitionFields = {
  id: orders.id,
  status: orders.status,
  completedAt: orders.completedAt,
  completedByUserId: orders.completedByUserId,
  cancelledAt: orders.cancelledAt,
  cancelledByUserId: orders.cancelledByUserId,
};

const paymentVoidFields = {
  orderId: payments.orderId,
  result: payments.result,
  voidedAt: payments.voidedAt,
};

export function transitionOrder(
  ctx: TransactionContext,
  id: string,
  transition: OrderTransition,
): ConditionalWrite<OrderTransitionRecord> {
  return withWriteExecutor<ConditionalWrite<OrderTransitionRecord>>(ctx, (executor) => {
    assertIdentifier(id);
    assertWriteObject(transition);
    if (transition.to !== "CANCELLED" && transition.to !== "COMPLETED") {
      throw new TypeError("A CANCELLED or COMPLETED order transition is required.");
    }
    assertIdentifier(transition.actorUserId);
    assertTimestamp(transition.at);

    const persisted = executor.select(orderTransitionFields).from(orders)
      .where(eq(orders.id, id)).get();
    if (persisted === undefined) return { kind: "NOT_APPLIED" };
    if (transition.to === "CANCELLED" && persisted.status === "CANCELLED") {
      return { kind: "UNCHANGED", value: persisted };
    }
    if (persisted.status !== "CONFIRMED") return { kind: "NOT_APPLIED" };

    const row = executor.update(orders).set(transition.to === "CANCELLED" ? {
      status: transition.to,
      cancelledAt: transition.at,
      cancelledByUserId: transition.actorUserId,
    } : {
      status: transition.to,
      completedAt: transition.at,
      completedByUserId: transition.actorUserId,
    }).where(and(
      eq(orders.id, id),
      eq(orders.status, "CONFIRMED"),
    )).returning(orderTransitionFields).all()[0];
    return row === undefined ? { kind: "NOT_APPLIED" } : { kind: "APPLIED", value: row };
  });
}

export function voidApprovedPayment(
  ctx: TransactionContext,
  orderId: string,
  at: number,
): ConditionalWrite<PaymentVoidRecord> {
  return withWriteExecutor<ConditionalWrite<PaymentVoidRecord>>(ctx, (executor) => {
    assertIdentifier(orderId);
    assertTimestamp(at);

    const persisted = executor.select(paymentVoidFields).from(payments)
      .where(eq(payments.orderId, orderId)).get();
    if (persisted === undefined || persisted.result !== "APPROVED") {
      return { kind: "NOT_APPLIED" };
    }
    if (persisted.voidedAt !== null) return { kind: "UNCHANGED", value: persisted };

    const row = executor.update(payments).set({ voidedAt: at }).where(and(
      eq(payments.orderId, orderId),
      eq(payments.result, "APPROVED"),
      isNull(payments.voidedAt),
    )).returning(paymentVoidFields).all()[0];
    return row === undefined ? { kind: "NOT_APPLIED" } : { kind: "APPLIED", value: row };
  });
}

export function getReturnableQuantities(
  ctx: ReadContext,
  productIds: readonly string[],
): ReadonlyMap<string, number> {
  return withReadExecutor(ctx, (executor) => {
    if (!Array.isArray(productIds)) {
      throw new TypeError("An array of product identifiers is required.");
    }
    for (const id of productIds) assertIdentifier(id);
    const uniqueIds = [...new Set(productIds)];
    const quantities = new Map<string, number>(uniqueIds.map((id) => [id, 0]));
    if (uniqueIds.length === 0) return quantities;

    const rows = executor.select({
      productId: orderItems.productId,
      quantity: sql<number>`sum(${orderItems.quantity})`,
    }).from(orderItems)
      .innerJoin(orders, eq(orders.id, orderItems.orderId))
      .where(and(
        inArray(orderItems.productId, uniqueIds),
        eq(orders.status, "CONFIRMED"),
      ))
      .groupBy(orderItems.productId).all();
    for (const row of rows) {
      assertInteger(row.quantity, 0);
      quantities.set(row.productId, row.quantity);
    }
    return quantities;
  });
}
