"use client";

import { useEffect, useRef, useState } from "react";
import Link from "next/link";
import { useParams, useRouter } from "next/navigation";
import { useAuth } from "@/context/AuthContext";
import { safeReturnTo } from "@/lib/auth-navigation";
import { apiClient } from "@/lib/api-client/client";
import { NetworkError, RequestAbortedError, RestApiError } from "@/lib/api-client/errors";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import type { OrderDetail } from "@/app/account/_components/order-types";

function formatDate(value: string | null): string {
  if (value === null) return "—";
  const date = new Date(value);
  return Number.isNaN(date.getTime()) ? value : date.toLocaleString();
}

function formatMinor(value: number, currency: string): string {
  return `${(value / 100).toFixed(2)} ${currency}`;
}

function errorMessage(error: unknown): string {
  if (error instanceof RestApiError) {
    if (error.status === 401) return "Your session could not be verified. Please sign in again.";
    if (error.status === 403 || error.status === 404) return "Order not found or unavailable.";
    return error.problem?.detail ?? "Unable to load this order.";
  }
  if (error instanceof NetworkError) return "Unable to reach the order service.";
  return "Unable to load this order.";
}

function canRetry(error: unknown): boolean {
  return error instanceof NetworkError || (error instanceof RestApiError && error.status >= 500);
}

function cancellationErrorMessage(error: unknown): string {
  if (error instanceof RestApiError) {
    if (error.status === 401) return "Your session could not be verified. Please sign in again.";
    if (error.status === 403 || error.status === 404) return "Order not found or unavailable.";
    if (error.status === 409) return error.problem?.detail ?? "This order is not eligible for cancellation.";
    if (error.status >= 500) return "The cancellation result is uncertain. Refresh the order status before trying again.";
    return error.problem?.detail ?? "Unable to cancel this order.";
  }
  if (error instanceof NetworkError) return "The cancellation result is uncertain. Refresh the order status before trying again.";
  return "Unable to cancel this order.";
}

function hasUncertainCancellationOutcome(error: unknown): boolean {
  return error instanceof NetworkError || (error instanceof RestApiError && error.status >= 500);
}

type CancellationLock = Readonly<{
  operationKey: string;
  orderIdentityKey: string;
}>;

export default function OrderDetailPage() {
  const router = useRouter();
  const params = useParams<{ orderId: string }>();
  const rawOrderId = params.orderId;
  const orderId = Array.isArray(rawOrderId) ? rawOrderId[0] ?? "" : rawOrderId;
  const {
    status,
    user,
    identityRevision,
    recoveryPending,
    recoveryError,
    refreshIdentity,
    recoverSession,
    retryRecovery,
  } = useAuth();
  const actorKey = status === "AUTHENTICATED" && user?.role === "CUSTOMER"
    ? `${identityRevision}:account:${user.id}`
    : undefined;
  const [order, setOrder] = useState<OrderDetail>();
  const [orderContextKey, setOrderContextKey] = useState<string>();
  const [error, setError] = useState<string>();
  const [errorContextKey, setErrorContextKey] = useState<string>();
  const [retryable, setRetryable] = useState(false);
  const [reloadToken, setReloadToken] = useState(0);
  const [cancelDialogOpen, setCancelDialogOpen] = useState(false);
  const [cancelDialogContextKey, setCancelDialogContextKey] = useState<string>();
  const [cancellationBusy, setCancellationBusy] = useState(false);
  const [cancellationError, setCancellationError] = useState<string>();
  const [cancellationErrorContextKey, setCancellationErrorContextKey] = useState<string>();
  const [cancellationSuccess, setCancellationSuccess] = useState<string>();
  const [cancellationSuccessContextKey, setCancellationSuccessContextKey] = useState<string>();
  const [cancellationUncertain, setCancellationUncertain] = useState(false);
  const [cancellationUncertainContextKey, setCancellationUncertainContextKey] = useState<string>();
  const cancellationLockRef = useRef<CancellationLock | undefined>(undefined);
  const activeContextKeyRef = useRef<string | undefined>(undefined);
  const mountedRef = useRef(false);
  const orderIdentityKey = actorKey === undefined ? undefined : `${actorKey}:order:${orderId}`;
  const queryKey = actorKey === undefined ? undefined : `${actorKey}:order:${orderId}:reload:${reloadToken}`;
  activeContextKeyRef.current = queryKey;

  useEffect(() => {
    setCancelDialogOpen(false);
    setCancelDialogContextKey(undefined);
    setCancellationError(undefined);
    setCancellationErrorContextKey(undefined);
    setCancellationSuccess(undefined);
    setCancellationSuccessContextKey(undefined);
    setCancellationUncertain(false);
    setCancellationUncertainContextKey(undefined);
  }, [orderIdentityKey]);

  useEffect(() => {
    if (status !== "AUTHENTICATED" || user?.role !== "CUSTOMER" || queryKey === undefined || orderId === "") {
      setOrder(undefined);
      setOrderContextKey(undefined);
      setError(undefined);
      setErrorContextKey(undefined);
      setRetryable(false);
      return;
    }

    const controller = new AbortController();
    let active = true;
    mountedRef.current = true;
    setCancellationBusy(false);
    setOrder(undefined);
    setOrderContextKey(undefined);
    setError(undefined);
    setErrorContextKey(undefined);
    setRetryable(false);

    void apiClient.request<OrderDetail>(`/orders/${encodeURIComponent(orderId)}`, { signal: controller.signal })
      .then((value) => {
        if (active && !controller.signal.aborted) {
          setOrder(value);
          setOrderContextKey(queryKey);
          setCancellationUncertain(false);
          setCancellationUncertainContextKey(undefined);
          setCancellationError(undefined);
          setCancellationErrorContextKey(undefined);
        }
      })
      .catch((reason) => {
        if (!active || controller.signal.aborted || reason instanceof RequestAbortedError) return;
        if (reason instanceof RestApiError && reason.status === 401) void recoverSession();
        if (active) {
          setError(errorMessage(reason));
          setErrorContextKey(queryKey);
          setRetryable(canRetry(reason));
        }
      });

    return () => {
      active = false;
      mountedRef.current = false;
      controller.abort();
    };
  }, [queryKey, orderId, recoverSession, status, user?.role]);

  async function confirmCancellation(): Promise<void> {
    const currentOrder = orderContextKey === queryKey ? order : undefined;
    const uncertainForCurrentOrder = cancellationUncertainContextKey === orderIdentityKey && cancellationUncertain;
    if (
      queryKey === undefined ||
      orderIdentityKey === undefined ||
      cancelDialogContextKey !== orderIdentityKey ||
      currentOrder?.status !== "CONFIRMED" ||
      uncertainForCurrentOrder ||
      cancellationLockRef.current?.orderIdentityKey === orderIdentityKey
    ) return;

    const operationKey = queryKey;
    const operationLock: CancellationLock = { operationKey, orderIdentityKey };
    cancellationLockRef.current = operationLock;
    setCancellationBusy(true);
    setCancellationError(undefined);
    setCancellationErrorContextKey(undefined);

    try {
      const value = await apiClient.request<OrderDetail>(`/orders/${encodeURIComponent(orderId)}/cancel`, { method: "POST" });
      if (!mountedRef.current || activeContextKeyRef.current !== operationKey) return;
      setOrder(value);
      setOrderContextKey(operationKey);
      setCancelDialogOpen(false);
      setCancelDialogContextKey(undefined);
      setCancellationSuccess("Order cancelled successfully.");
      setCancellationSuccessContextKey(orderIdentityKey);
    } catch (reason) {
      if (!mountedRef.current || activeContextKeyRef.current !== operationKey) return;
      if (reason instanceof RestApiError && reason.status === 401) void recoverSession();
      setCancellationError(cancellationErrorMessage(reason));
      setCancellationErrorContextKey(orderIdentityKey);
      if (hasUncertainCancellationOutcome(reason)) {
        setCancelDialogOpen(false);
        setCancelDialogContextKey(undefined);
        setCancellationUncertain(true);
        setCancellationUncertainContextKey(orderIdentityKey);
      }
    } finally {
      if (cancellationLockRef.current === operationLock) {
        cancellationLockRef.current = undefined;
        if (mountedRef.current && activeContextKeyRef.current === operationKey) setCancellationBusy(false);
      }
    }
  }

  const returnTo = safeReturnTo(`/account/orders/${encodeURIComponent(orderId)}`);
  const activeOrder = orderContextKey === queryKey ? order : undefined;
  const activeError = errorContextKey === queryKey ? error : undefined;
  const activeCancellationError = cancellationErrorContextKey === orderIdentityKey ? cancellationError : undefined;
  const activeCancellationSuccess = cancellationSuccessContextKey === orderIdentityKey ? cancellationSuccess : undefined;
  const uncertainForCurrentOrder = cancellationUncertainContextKey === orderIdentityKey && cancellationUncertain;

  useEffect(() => {
    if (status === "GUEST") router.replace(`/login?returnTo=${encodeURIComponent(returnTo)}`);
  }, [returnTo, router, status]);

  if (status === "INITIALIZING") {
    return <main className="container mx-auto px-4 py-16" data-testid="order-detail-initializing"><p role="status">Checking session...</p></main>;
  }

  if (status === "GUEST") {
    return <main className="container mx-auto px-4 py-16" data-testid="order-detail-redirecting"><p role="status">Redirecting to login...</p></main>;
  }

  if (status === "UNAVAILABLE") {
    return (
      <main className="container mx-auto px-4 py-16" data-testid="order-detail-unavailable">
        <Card className="mx-auto max-w-lg">
          <CardHeader>
            <CardTitle>Order Details</CardTitle>
            <CardDescription>Authentication is currently unavailable.</CardDescription>
          </CardHeader>
          <CardContent>
            {recoveryPending ? <p role="status">Recovering session...</p> : (
              <Button type="button" data-testid={recoveryError !== undefined ? "order-detail-retry-recovery" : "order-detail-retry-identity"} onClick={() => void (recoveryError !== undefined ? retryRecovery() : refreshIdentity())}>
                Try again
              </Button>
            )}
          </CardContent>
        </Card>
      </main>
    );
  }

  if (status === "AUTHENTICATED" && user?.role === "ADMIN") {
    return (
      <main className="container mx-auto px-4 py-16" data-testid="order-detail-admin-forbidden">
        <Card className="mx-auto max-w-lg"><CardHeader><CardTitle>Order Details</CardTitle><CardDescription>Customer Account access is not available for administrator users.</CardDescription></CardHeader></Card>
      </main>
    );
  }

  if (status !== "AUTHENTICATED" || user?.role !== "CUSTOMER") {
    return <main className="container mx-auto px-4 py-16" data-testid="order-detail-unavailable"><p role="alert">Order information is unavailable.</p></main>;
  }

  return (
    <main className="container mx-auto px-4 py-16" data-testid="order-detail-page">
      <div className="mx-auto max-w-3xl space-y-4">
        <Link className="text-sm underline" data-testid="order-detail-back-to-account" href="/account">Back to My Account</Link>
        <Card>
          <CardHeader>
            <CardTitle>Order Details</CardTitle>
            <CardDescription>Order {orderId}</CardDescription>
          </CardHeader>
          <CardContent>
            {activeError !== undefined ? (
              <div className="space-y-3">
                <p className="text-sm text-destructive" role="alert" data-testid="order-detail-error">{activeError}</p>
                {retryable && <Button type="button" variant="outline" data-testid="order-detail-retry" onClick={() => setReloadToken((current) => current + 1)}>Try again</Button>}
              </div>
            ) : activeOrder === undefined ? (
              <p role="status" data-testid="order-detail-loading">Loading order details...</p>
            ) : (
              <div className="space-y-6">
                <dl className="grid gap-3 sm:grid-cols-2">
                  <div><dt className="text-sm text-muted-foreground">Order ID</dt><dd data-testid="order-detail-id">{activeOrder.id}</dd></div>
                  <div><dt className="text-sm text-muted-foreground">Order Number</dt><dd data-testid="order-detail-number">{activeOrder.orderNumber}</dd></div>
                  <div><dt className="text-sm text-muted-foreground">Order Date</dt><dd data-testid="order-detail-date">{formatDate(activeOrder.createdAt)}</dd></div>
                  <div><dt className="text-sm text-muted-foreground">Status</dt><dd data-testid="order-detail-status">{activeOrder.status}</dd></div>
                </dl>

                {activeCancellationSuccess !== undefined && (
                  <p className="text-sm text-green-700" role="status" data-testid="order-cancellation-success">{activeCancellationSuccess}</p>
                )}

                {activeCancellationError !== undefined && (
                  <div className="space-y-3">
                    <p className="text-sm text-destructive" role="alert" data-testid="order-cancellation-error">{activeCancellationError}</p>
                    {uncertainForCurrentOrder && (
                      <Button type="button" variant="outline" data-testid="order-cancellation-refresh" onClick={() => setReloadToken((current) => current + 1)}>
                        Refresh Order Status
                      </Button>
                    )}
                  </div>
                )}

                {activeOrder.status === "CONFIRMED" && !uncertainForCurrentOrder && (
                  <Button
                    type="button"
                    variant="destructive"
                    data-testid="order-cancel-button"
                    disabled={cancellationBusy}
                    onClick={() => {
                      setCancellationError(undefined);
                      setCancellationErrorContextKey(undefined);
                      setCancelDialogContextKey(orderIdentityKey);
                      setCancelDialogOpen(true);
                    }}
                  >
                    Cancel Order
                  </Button>
                )}

                <section aria-labelledby="order-items-title">
                  <h2 id="order-items-title" className="mb-3 font-semibold">Order Items</h2>
                  <div className="overflow-x-auto rounded-md border">
                    <table data-testid="order-detail-items" className="w-full text-left text-sm">
                      <thead><tr className="border-b bg-muted/40"><th className="p-3">Product ID</th><th className="p-3">Product</th><th className="p-3">Quantity</th><th className="p-3">Unit Price</th><th className="p-3">Line Total</th></tr></thead>
                      <tbody>{activeOrder.items.map((item) => <tr key={item.productId} data-testid={`order-detail-item-${item.productId}`} className="border-b"><td className="p-3">{item.productId}</td><td className="p-3">{item.name}</td><td className="p-3">{item.quantity}</td><td className="p-3">{formatMinor(item.unitPriceMinor, activeOrder.totals.currency)}</td><td className="p-3">{formatMinor(item.lineTotalMinor, activeOrder.totals.currency)}</td></tr>)}</tbody>
                    </table>
                  </div>
                </section>

                <section aria-labelledby="order-totals-title">
                  <h2 id="order-totals-title" className="mb-3 font-semibold">Order Totals</h2>
                  <dl className="space-y-2 text-sm">
                    <div className="flex justify-between"><dt>Subtotal</dt><dd>{formatMinor(activeOrder.totals.subtotalMinor, activeOrder.totals.currency)}</dd></div>
                    <div className="flex justify-between"><dt>Tax</dt><dd>{formatMinor(activeOrder.totals.taxMinor, activeOrder.totals.currency)}</dd></div>
                    <div className="flex justify-between"><dt>Shipping</dt><dd>{formatMinor(activeOrder.totals.shippingMinor, activeOrder.totals.currency)}</dd></div>
                    <div className="flex justify-between border-t pt-2 font-semibold"><dt>Total</dt><dd data-testid="order-detail-total">{formatMinor(activeOrder.totals.totalMinor, activeOrder.totals.currency)}</dd></div>
                  </dl>
                </section>

                <section aria-labelledby="order-shipping-title">
                  <h2 id="order-shipping-title" className="mb-3 font-semibold">Shipping Information</h2>
                  <address className="text-sm not-italic" data-testid="order-detail-shipping">
                    {activeOrder.customer.firstName} {activeOrder.customer.lastName}<br />
                    {activeOrder.shipping.address}<br />
                    {activeOrder.shipping.city}, {activeOrder.shipping.state} {activeOrder.shipping.zipCode}
                  </address>
                </section>
              </div>
            )}
          </CardContent>
        </Card>
      </div>
      {cancelDialogOpen && cancelDialogContextKey === orderIdentityKey && activeOrder?.status === "CONFIRMED" && !uncertainForCurrentOrder && (
        <dialog open aria-labelledby="order-cancellation-title" data-testid="order-cancellation-confirmation" className="fixed inset-0 z-50 m-auto w-[min(32rem,calc(100%-2rem))] rounded-xl border bg-background p-0 shadow-lg">
          <div className="p-6">
            <h2 id="order-cancellation-title" className="text-lg font-semibold">Cancel Order?</h2>
            <p className="mt-2 text-sm text-muted-foreground">Are you sure you want to cancel this order? This action cannot be undone.</p>
            <div className="mt-6 flex justify-end gap-3">
              <button type="button" data-testid="order-cancellation-keep" disabled={cancellationBusy} onClick={() => setCancelDialogOpen(false)} className="rounded-md border px-4 py-2 text-sm">
                Keep Order
              </button>
              <button type="button" data-testid="order-cancellation-confirm" disabled={cancellationBusy} onClick={() => void confirmCancellation()} className="rounded-md bg-destructive px-4 py-2 text-sm text-destructive-foreground">
                {cancellationBusy ? "Cancelling..." : "Confirm Cancellation"}
              </button>
            </div>
          </div>
        </dialog>
      )}
    </main>
  );
}
