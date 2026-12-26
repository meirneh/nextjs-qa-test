"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import Link from "next/link";
import { useParams } from "next/navigation";
import { apiClient } from "@/lib/api-client/client";
import { RequestAbortedError, RestApiError } from "@/lib/api-client/errors";
import { useAdminAuthorization } from "@/app/admin/_components/AdminAuthorizationRecovery";
import { ConfirmationDialog } from "@/app/admin/_components/ConfirmationDialog";

type OrderStatus = "CONFIRMED" | "PAYMENT_FAILED" | "COMPLETED" | "CANCELLED";
type PaymentStatus = "APPROVED" | "REJECTED" | "VOIDED";
type Order = Readonly<{
  id: string;
  orderNumber: string;
  userId: string | null;
  status: OrderStatus;
  customer: { firstName: string; lastName: string; email: string; phone: string };
  shipping: { address: string; city: string; state: string; zipCode: string };
  items: { productId: string; name: string; quantity: number; unitPriceMinor: number; lineTotalMinor: number }[];
  totals: { subtotalMinor: number; taxRateBps: number; taxMinor: number; shippingMinor: number; totalMinor: number; currency: "USD" };
  payment: { reference: string; result: "APPROVED" | "REJECTED"; status: PaymentStatus; amountMinor: number; currency: "USD"; rejectionCode: string | null; processedAt: string; voidedAt: string | null };
  createdAt: string;
  completedAt: string | null;
  cancelledAt: string | null;
}>;
type DialogAction = "cancel" | "complete";

function errorText(error: unknown): string {
  return error instanceof RestApiError ? error.problem?.detail ?? error.message : "The request could not be completed.";
}

function accessCode(error: unknown): string | null {
  return error instanceof RestApiError && (error.status === 401 || error.status === 403) ? error.problem?.code ?? `HTTP_${error.status}` : null;
}

function isOrder(value: unknown): value is Order {
  if (value === null || typeof value !== "object") return false;
  const order = value as Record<string, unknown>;
  return typeof order.id === "string" && typeof order.orderNumber === "string" &&
    ["CONFIRMED", "PAYMENT_FAILED", "COMPLETED", "CANCELLED"].includes(order.status as string) &&
    typeof order.customer === "object" && order.customer !== null &&
    typeof order.shipping === "object" && order.shipping !== null &&
    Array.isArray(order.items) && typeof order.totals === "object" && order.totals !== null &&
    typeof order.payment === "object" && order.payment !== null &&
    typeof order.createdAt === "string";
}

function formatMinor(value: number, currency: string): string {
  return `${(value / 100).toFixed(2)} ${currency}`;
}

function OrderDetailsContent() {
  const params = useParams<{ orderId: string }>();
  const orderId = params.orderId;
  const [order, setOrder] = useState<Order | null>(null);
  const [loading, setLoading] = useState(true);
  const [notFound, setNotFound] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const { reportAuthorizationError } = useAdminAuthorization();
  const [success, setSuccess] = useState<string | null>(null);
  const [dialog, setDialog] = useState<DialogAction | null>(null);
  const [dialogError, setDialogError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [needsReload, setNeedsReload] = useState(false);
  const mutationLockRef = useRef(false);
  const readControllerRef = useRef<AbortController | null>(null);

  const loadOrder = useCallback(() => {
    const controller = new AbortController();
    let active = true;
    readControllerRef.current?.abort();
    readControllerRef.current = controller;
    setLoading(true); setOrder(null); setNotFound(false); setError(null); setSuccess(null); setDialog(null); setDialogError(null);
    void apiClient.request<Order>(`/orders/${encodeURIComponent(orderId)}`, { signal: controller.signal })
      .then((value) => {
        if (!active || controller.signal.aborted) return;
        if (isOrder(value)) { setOrder(value); setNeedsReload(false); } else { setError("The server returned an invalid order representation."); setNeedsReload(true); }
      })
      .catch((reason) => {
        if (!active || controller.signal.aborted || reason instanceof RequestAbortedError) return;
        const code = accessCode(reason);
        if (code) { reportAuthorizationError(reason); setError(errorText(reason)); }
        else if (reason instanceof RestApiError && reason.status === 404) setNotFound(true);
        else { setError(errorText(reason)); setNeedsReload(true); }
      })
      .finally(() => { if (active && !controller.signal.aborted) setLoading(false); });
    return () => { active = false; controller.abort(); };
  }, [orderId, reportAuthorizationError]);

  useEffect(() => loadOrder(), [loadOrder]);
  useEffect(() => () => { readControllerRef.current?.abort(); }, []);

  function handleAccessFailure(reason: unknown): boolean {
    const code = accessCode(reason);
    if (!code) return false;
    reportAuthorizationError(reason); readControllerRef.current?.abort(); setDialog(null); setDialogError(null); return true;
  }

  async function confirmAction() {
    if (!order || !dialog || mutationLockRef.current || needsReload || order.status !== "CONFIRMED") return;
    mutationLockRef.current = true; setBusy(true); setDialogError(null); setError(null); setSuccess(null);
    try {
      const value = await apiClient.request<Order>(`/orders/${encodeURIComponent(order.id)}/${dialog}`, { method: "POST" });
      if (!isOrder(value)) throw new Error("The server returned an invalid order representation.");
      setOrder(value); setDialog(null); setSuccess(dialog === "cancel" ? "Order cancelled successfully." : "Order completed successfully.");
    } catch (reason) {
      if (!handleAccessFailure(reason)) { setDialogError(`${errorText(reason)} Close this dialog and reload the order before attempting another action.`); setNeedsReload(true); }
    } finally { mutationLockRef.current = false; setBusy(false); }
  }

  if (loading) return <main><p role="status">Loading order...</p></main>;
  if (notFound) return <main><p role="alert">Order not found.</p><Link className="mt-4 inline-flex underline" href="/admin/orders">Back to Orders List</Link></main>;
  if (error && !order) return <main><p role="alert" className="text-sm text-destructive"><span data-testid="admin-error-code">{error}</span></p><button type="button" className="mt-4 rounded-md border px-4 py-2 text-sm" onClick={loadOrder}>Reload Order</button><Link className="ml-3 inline-flex underline" href="/admin/orders">Back to Orders List</Link></main>;
  if (!order) return <main><p role="alert">The administrative order representation is unavailable.</p></main>;

  const canMutate = order.status === "CONFIRMED" && !busy && !needsReload;
  return (
    <main aria-labelledby="admin-order-title">
      <Link className="mb-6 inline-flex underline" href="/admin/orders">Back to Orders List</Link>
      <h1 id="admin-order-title" className="mb-6 text-3xl font-bold">Order details</h1>
      {success && <p data-testid="admin-success-message" role="status" className="mb-4 text-sm text-green-700">{success}</p>}
      {error && <p role="alert" className="mb-4 text-sm text-destructive"><span data-testid="admin-error-code">{error}</span></p>}
      <section className="mb-6 rounded-xl border p-6"><h2 className="text-lg font-semibold">Order Information</h2><dl className="mt-4 grid gap-3 md:grid-cols-2"><div><dt className="font-medium">Order ID</dt><dd>{order.id}</dd></div><div><dt className="font-medium">Order Number</dt><dd>{order.orderNumber}</dd></div><div><dt className="font-medium">Status</dt><dd data-testid="admin-order-status">{order.status}</dd></div><div><dt className="font-medium">Created At</dt><dd>{order.createdAt}</dd></div>{order.completedAt && <div><dt className="font-medium">Completed At</dt><dd>{order.completedAt}</dd></div>}{order.cancelledAt && <div><dt className="font-medium">Cancelled At</dt><dd>{order.cancelledAt}</dd></div>}</dl></section>
      <section className="mb-6 rounded-xl border p-6"><h2 className="text-lg font-semibold">Customer Information</h2><dl className="mt-4 grid gap-3 md:grid-cols-2"><div><dt className="font-medium">Customer Type</dt><dd>{order.userId === null ? "Guest Customer" : "Registered Customer"}</dd></div>{order.userId && <div><dt className="font-medium">User ID</dt><dd>{order.userId}</dd></div>}<div><dt className="font-medium">Name</dt><dd>{order.customer.firstName} {order.customer.lastName}</dd></div><div><dt className="font-medium">Email</dt><dd>{order.customer.email}</dd></div><div><dt className="font-medium">Phone</dt><dd>{order.customer.phone}</dd></div></dl></section>
      <section className="mb-6 rounded-xl border p-6"><h2 className="text-lg font-semibold">Shipping Information</h2><address className="mt-4 not-italic">{order.shipping.address}<br />{order.shipping.city}, {order.shipping.state} {order.shipping.zipCode}</address></section>
      <section className="mb-6 rounded-xl border p-6"><h2 className="text-lg font-semibold">Order Items</h2><div className="mt-4 overflow-x-auto"><table data-testid="admin-order-items-table" className="w-full text-left text-sm"><thead><tr className="border-b"><th className="p-3">Product</th><th className="p-3">Quantity</th><th className="p-3">Unit Price</th><th className="p-3">Line Total</th></tr></thead><tbody>{order.items.map((item) => <tr key={item.productId} className="border-b"><td className="p-3">{item.name}</td><td className="p-3">{item.quantity}</td><td className="p-3">{formatMinor(item.unitPriceMinor, order.totals.currency)}</td><td className="p-3">{formatMinor(item.lineTotalMinor, order.totals.currency)}</td></tr>)}</tbody></table></div></section>
      <section className="mb-6 rounded-xl border p-6"><h2 className="text-lg font-semibold">Order Totals</h2><dl className="mt-4 grid gap-3 md:grid-cols-2"><div><dt className="font-medium">Subtotal</dt><dd>{formatMinor(order.totals.subtotalMinor, order.totals.currency)}</dd></div><div><dt className="font-medium">Tax</dt><dd>{formatMinor(order.totals.taxMinor, order.totals.currency)}</dd></div><div><dt className="font-medium">Shipping</dt><dd>{formatMinor(order.totals.shippingMinor, order.totals.currency)}</dd></div><div><dt className="font-medium">Total</dt><dd>{formatMinor(order.totals.totalMinor, order.totals.currency)}</dd></div><div><dt className="font-medium">Currency</dt><dd>{order.totals.currency}</dd></div></dl></section>
      <section className="mb-6 rounded-xl border p-6"><h2 className="text-lg font-semibold">Payment Information</h2><dl className="mt-4 grid gap-3 md:grid-cols-2"><div><dt className="font-medium">Payment Status</dt><dd data-testid="admin-order-payment-status">{order.payment.status}</dd></div><div><dt className="font-medium">Payment Reference</dt><dd>{order.payment.reference}</dd></div><div><dt className="font-medium">Payment Result</dt><dd>{order.payment.result}</dd></div><div><dt className="font-medium">Amount</dt><dd>{formatMinor(order.payment.amountMinor, order.payment.currency)}</dd></div>{order.payment.rejectionCode && <div><dt className="font-medium">Rejection Code</dt><dd>{order.payment.rejectionCode}</dd></div>}<div><dt className="font-medium">Processed At</dt><dd>{order.payment.processedAt}</dd></div>{order.payment.voidedAt && <div><dt className="font-medium">Voided At</dt><dd>{order.payment.voidedAt}</dd></div>}</dl></section>
      {needsReload && <div className="mb-4 rounded-md border border-amber-500/50 bg-amber-50 p-4 text-sm"><p className="text-amber-900">The order may have changed and must be reloaded before another action.</p><button type="button" className="mt-3 rounded-md border px-4 py-2 text-sm" disabled={loading} onClick={loadOrder}>Reload Order</button></div>}
      <div className="flex gap-3"><button data-testid="admin-order-cancel" type="button" disabled={!canMutate} onClick={() => { setDialogError(null); setDialog("cancel"); }} className="rounded-md border px-4 py-2 text-sm disabled:opacity-50 disabled:cursor-not-allowed">Cancel Order</button><button data-testid="admin-order-complete" type="button" disabled={!canMutate} onClick={() => { setDialogError(null); setDialog("complete"); }} className="rounded-md bg-primary px-4 py-2 text-sm text-primary-foreground disabled:opacity-50 disabled:cursor-not-allowed">Complete Order</button></div>
      <ConfirmationDialog open={dialog !== null} title={dialog === "cancel" ? "Cancel order" : "Complete order"} message={dialog === "cancel" ? `Cancel order ${order.orderNumber} while it is ${order.status}? The backend will cancel the order and apply its defined inventory and payment adjustments.` : `Complete order ${order.orderNumber} from ${order.status} to COMPLETED?`} confirmLabel={dialog === "cancel" ? "Cancel Order" : "Complete Order"} busy={busy} error={dialogError} onConfirm={confirmAction} onCancel={() => { if (!busy) setDialog(null); }} />
    </main>
  );
}

export default function OrderDetailsPage() {
  const params = useParams<{ orderId: string }>();
  return <OrderDetailsContent key={params.orderId} />;
}
