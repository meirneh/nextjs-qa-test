import "server-only";

import { getDatabase } from "../../database/index.ts";
import type { ReadContext } from "../../database/repository-context.ts";
import { ApplicationError } from "../../http/application-error.ts";
import { pageResponse, paginationWindow } from "../../http/pagination.ts";
import type { Page } from "../../http/pagination.ts";
import { executeRetryableServiceTransaction, executeServiceTransaction } from "../../services/service-transaction.ts";
import type { SafeTransactionRetryPolicy } from "../../services/service-transaction.ts";
import { adjustProductStock, findProductsByIds } from "../catalog/product.repository.ts";
import { findSession } from "../identity/session.repository.ts";
import { findOrderAccessById, findOrderById, findPayment, getReturnableQuantities, listOrderItems, listOrders as listOrderRecords, countOrders, transitionOrder, voidApprovedPayment } from "./order.repository.ts";
import type { OrderAccessRecord, OrderHistoryRecord } from "./order.repository.ts";
import type { Order, OrderListQuery, OrderSummary } from "./order.dto.ts";
import { validateOrderId } from "./order.validation.ts";

export type OrderActorContext = Readonly<{
  session: Readonly<{ kind: "ABSENT" | "INVALID" }> | Readonly<{ kind: "VALID"; sessionId: string; userId: string; role: "CUSTOMER" | "ADMIN" }>;
  guest: Readonly<{ kind: "ABSENT" | "INVALID" }> | Readonly<{ kind: "VALID"; orderId: string; subjectHash: string; expiresAt: number }>;
}>;

function auth(): never { throw new ApplicationError({ status: 401, code: "AUTHENTICATION_REQUIRED", publicDetail: "Authentication is required." }); }
function forbidden(): never { throw new ApplicationError({ status: 403, code: "FORBIDDEN", publicDetail: "Access to this order is forbidden." }); }
function notFound(): never { throw new ApplicationError({ status: 404, code: "RESOURCE_NOT_FOUND", publicDetail: "Order not found." }); }
function invalidState(): never { throw new ApplicationError({ status: 409, code: "INVALID_ORDER_STATE", publicDetail: "The order is not in a state that permits this operation." }); }

const retryPolicy: SafeTransactionRetryPolicy = {
  safeToRepeat: true,
  delaysMilliseconds: [25, 75],
  retryAfterSeconds: 1,
};

function sessionUser(context: ReadContext, actor: OrderActorContext) {
  if (actor.session.kind !== "VALID") auth();
  const found = findSession(context, { id: actor.session.sessionId });
  if (found === undefined || found.user.id !== actor.session.userId || found.user.role !== actor.session.role || found.user.deactivatedAt !== null || found.session.revokedAt !== null || found.session.expiresAt <= Date.now()) auth();
  return found.user;
}

function paymentStatus(payment: Pick<NonNullable<ReturnType<typeof findPayment>>, "result" | "voidedAt">): "APPROVED" | "REJECTED" | "VOIDED" {
  if (payment.result === "REJECTED") return "REJECTED";
  return payment.voidedAt === null ? "APPROVED" : "VOIDED";
}

function toSummary(record: OrderHistoryRecord): OrderSummary {
  if (record.paymentResult === null) throw new Error("An order is missing its payment record.");
  return { id: record.id, orderNumber: record.orderNumber, status: record.status, createdAt: new Date(record.createdAt).toISOString(), totalMinor: record.totalMinor, currency: "USD", itemCount: record.itemCount, paymentStatus: paymentStatus({ result: record.paymentResult, voidedAt: record.paymentVoidedAt }) };
}

function hasScopedGuestAccess(access: OrderAccessRecord, actor: OrderActorContext, orderId: string, now: number): boolean {
  const guest = actor.guest;
  return guest.kind === "VALID" && guest.orderId === orderId && access.userId === null && guest.expiresAt > now && access.guestAccessExpiresAt !== null && access.guestAccessExpiresAt > now && guest.subjectHash === access.checkoutSubjectHash;
}

function canRead(access: OrderAccessRecord, actor: OrderActorContext, user: Readonly<{ id: string; role: "CUSTOMER" | "ADMIN" }>, orderId: string, now: number): boolean {
  if (user.role === "ADMIN" || access.userId === user.id) return true;
  return hasScopedGuestAccess(access, actor, orderId, now);
}

function orderDto(context: ReadContext, orderId: string): Order {
  const record = findOrderById(context, orderId);
  if (record === undefined) throw new Error("The order record is missing after its lifecycle transition.");
  const payment = findPayment(context, orderId);
  if (payment === undefined) throw new Error("An order is missing its payment record.");
  const items = listOrderItems(context, orderId);
  return { id: record.id, orderNumber: record.orderNumber, userId: record.userId, status: record.status,
    customer: { firstName: record.customerFirstName, lastName: record.customerLastName, email: record.customerEmail, phone: record.customerPhone },
    shipping: { address: record.shippingAddressLine, city: record.shippingCity, state: record.shippingState, zipCode: record.shippingPostalCode },
    items: items.map((item) => ({ productId: item.productId, name: item.productNameSnapshot, quantity: item.quantity, unitPriceMinor: item.unitPriceMinor, lineTotalMinor: item.lineTotalMinor })),
    totals: { subtotalMinor: record.subtotalMinor, taxRateBps: record.taxRateBps, taxMinor: record.taxMinor, shippingMinor: record.shippingMinor, totalMinor: record.totalMinor, currency: "USD" },
    payment: { reference: payment.simulationReference, result: payment.result, status: paymentStatus(payment), amountMinor: payment.amountMinor, currency: "USD", rejectionCode: payment.rejectionCode, processedAt: new Date(payment.processedAt).toISOString(), voidedAt: payment.voidedAt === null ? null : new Date(payment.voidedAt).toISOString() },
    createdAt: new Date(record.createdAt).toISOString(), completedAt: record.completedAt === null ? null : new Date(record.completedAt).toISOString(), cancelledAt: record.cancelledAt === null ? null : new Date(record.cancelledAt).toISOString() };
}

function requireOrderMutationAccess(context: ReadContext, actor: OrderActorContext, orderId: string): { user: Readonly<{ id: string; role: "CUSTOMER" | "ADMIN" }>; access: OrderAccessRecord } {
  const user = sessionUser(context, actor);
  const access = findOrderAccessById(context, orderId);
  if (access === undefined) notFound();
  if (user.role !== "ADMIN" && access.userId !== user.id) notFound();
  return { user, access };
}

export function listOrders(actor: OrderActorContext, query: OrderListQuery): Page<OrderSummary> {
  return executeServiceTransaction(getDatabase(), { behavior: "deferred" }, (context) => {
    const user = sessionUser(context, actor);
    if (query.scope === "all" && user.role !== "ADMIN") forbidden();
    const selection = query.scope === "mine" || query.userId !== undefined ? { kind: "USER", userId: query.scope === "mine" ? user.id : query.userId! } as const : { kind: "ALL" } as const;
    const filters = { selection, status: query.status, createdFrom: query.createdFrom, createdTo: query.createdTo };
    const records = listOrderRecords(context, { ...filters, sort: query.sort, window: paginationWindow(query) });
    return pageResponse(records.map(toSummary), query, countOrders(context, filters));
  });
}

export function getOrder(actor: OrderActorContext, orderIdInput: unknown): Order {
  const orderId = validateOrderId(orderIdInput);
  return executeServiceTransaction(getDatabase(), { behavior: "deferred" }, (context) => {
    const now = Date.now();
    const access = findOrderAccessById(context, orderId);
    if (access === undefined) notFound();
    let user: Readonly<{ id: string; role: "CUSTOMER" | "ADMIN" }> | undefined;
    if (actor.session.kind === "VALID") user = sessionUser(context, actor);
    if (user === undefined) {
      const guest = actor.guest;
      if (!hasScopedGuestAccess(access, actor, orderId, now)) notFound();
    } else if (!canRead(access, actor, user, orderId, now)) {
      notFound();
    }
    if (findOrderById(context, orderId) === undefined) notFound();
    return orderDto(context, orderId);
  });
}

export async function cancelOrder(actor: OrderActorContext, orderIdInput: unknown): Promise<Order> {
  const orderId = validateOrderId(orderIdInput);
  return executeRetryableServiceTransaction(getDatabase(), { behavior: "immediate" }, retryPolicy, (context) => {
    const { user } = requireOrderMutationAccess(context, actor, orderId);
    const order = findOrderById(context, orderId);
    if (order === undefined) notFound();
    if (order.status === "CANCELLED") return orderDto(context, orderId);
    if (order.status !== "CONFIRMED") invalidState();

    const items = listOrderItems(context, orderId);
    const payment = findPayment(context, orderId);
    if (payment === undefined || payment.result !== "APPROVED" || payment.voidedAt !== null) {
      throw new Error("A confirmed order must have an unvoided approved payment.");
    }
    const quantities = new Map<string, number>();
    for (const item of items) quantities.set(item.productId, (quantities.get(item.productId) ?? 0) + item.quantity);
    const productIds = [...quantities.keys()];
    const products = findProductsByIds(context, productIds);
    const returnables = getReturnableQuantities(context, productIds);
    const now = Date.now();
    for (const [productId, quantity] of quantities) {
      const product = products.get(productId);
      const returnable = returnables.get(productId) ?? 0;
      if (product === undefined || returnable < quantity || product.stockQuantity + quantity > 10_000 || product.stockQuantity + returnable > 10_000) {
        throw new Error("Inventory capacity or historical order data is inconsistent.");
      }
    }

    const transitioned = transitionOrder(context, orderId, { to: "CANCELLED", actorUserId: user.id, at: now });
    if (transitioned.kind !== "APPLIED") throw new Error("The order cancellation was not applied.");
    for (const [productId, quantity] of quantities) {
      const product = products.get(productId)!;
      const changed = adjustProductStock(context, { id: productId, expectedVersion: product.version, delta: quantity, at: Math.max(now, product.updatedAt) });
      if (changed.kind !== "APPLIED") throw new Error("The cancellation stock restoration was not applied.");
    }
    const voided = voidApprovedPayment(context, orderId, now);
    if (voided.kind !== "APPLIED") throw new Error("The approved payment void was not applied.");
    return orderDto(context, orderId);
  });
}

export async function completeOrder(actor: OrderActorContext, orderIdInput: unknown): Promise<Order> {
  const orderId = validateOrderId(orderIdInput);
  return executeRetryableServiceTransaction(getDatabase(), { behavior: "immediate" }, retryPolicy, (context) => {
    const user = sessionUser(context, actor);
    if (user.role !== "ADMIN") forbidden();
    const order = findOrderById(context, orderId);
    if (order === undefined) notFound();
    if (order.status !== "CONFIRMED") invalidState();
    const transitioned = transitionOrder(context, orderId, { to: "COMPLETED", actorUserId: user.id, at: Date.now() });
    if (transitioned.kind !== "APPLIED") throw new Error("The order completion was not applied.");
    return orderDto(context, orderId);
  });
}

