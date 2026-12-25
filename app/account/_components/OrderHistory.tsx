"use client";

import { useEffect, useRef, useState } from "react";
import Link from "next/link";
import { useAuth } from "@/context/AuthContext";
import { apiClient } from "@/lib/api-client/client";
import { NetworkError, RequestAbortedError, RestApiError } from "@/lib/api-client/errors";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import type { OrderPage, OrderSummary } from "./order-types";

const PAGE_SIZE = 20;

function formatDate(value: string): string {
  const date = new Date(value);
  return Number.isNaN(date.getTime()) ? value : date.toLocaleString();
}

function formatMinor(value: number, currency: string): string {
  return `${(value / 100).toFixed(2)} ${currency}`;
}

function errorMessage(error: unknown): string {
  if (error instanceof RestApiError) {
    if (error.status === 401) return "Your session could not be verified. Please sign in again.";
    return error.problem?.detail ?? "Unable to load order history.";
  }
  if (error instanceof NetworkError) return "Unable to reach the order history service.";
  return "Unable to load order history.";
}

function canRetry(error: unknown): boolean {
  return error instanceof NetworkError || (error instanceof RestApiError && error.status >= 500);
}

export function OrderHistory() {
  const { status, user, identityRevision, recoverSession } = useAuth();
  const actorKey = status === "AUTHENTICATED" && user?.role === "CUSTOMER"
    ? `${identityRevision}:account:${user.id}`
    : undefined;
  const [result, setResult] = useState<OrderPage>();
  const [resultContextKey, setResultContextKey] = useState<string>();
  const [currentPage, setCurrentPage] = useState(1);
  const [error, setError] = useState<string>();
  const [errorContextKey, setErrorContextKey] = useState<string>();
  const [retryable, setRetryable] = useState(false);
  const [reloadToken, setReloadToken] = useState(0);
  const requestContextKeyRef = useRef<string | undefined>(undefined);
  const queryKey = actorKey === undefined ? undefined : `${actorKey}:page:${currentPage}:reload:${reloadToken}`;

  useEffect(() => {
    if (queryKey === undefined) {
      requestContextKeyRef.current = undefined;
      setResult(undefined);
      setResultContextKey(undefined);
      setCurrentPage(1);
      setError(undefined);
      setErrorContextKey(undefined);
      setRetryable(false);
      return;
    }

    const controller = new AbortController();
    let active = true;
    requestContextKeyRef.current = queryKey;
    setResult(undefined);
    setResultContextKey(undefined);
    setError(undefined);
    setErrorContextKey(undefined);
    setRetryable(false);

    void apiClient.request<OrderPage>("/orders", {
      query: { scope: "mine", page: currentPage, pageSize: PAGE_SIZE },
      signal: controller.signal,
    }).then((value) => {
      if (active && !controller.signal.aborted && requestContextKeyRef.current === queryKey) {
        setResult(value);
        setResultContextKey(queryKey);
      }
    }).catch((reason) => {
      if (!active || controller.signal.aborted || reason instanceof RequestAbortedError) return;
      if (reason instanceof RestApiError && reason.status === 401) void recoverSession();
      if (active && requestContextKeyRef.current === queryKey) {
        setError(errorMessage(reason));
        setErrorContextKey(queryKey);
        setRetryable(canRetry(reason));
      }
    });

    return () => {
      active = false;
      controller.abort();
    };
  }, [queryKey, recoverSession]);

  if (status !== "AUTHENTICATED" || user?.role !== "CUSTOMER") return null;

  const totalPages = Math.max(1, result?.pagination.totalPages ?? 1);
  const activeResult = resultContextKey === queryKey ? result : undefined;
  const activeError = errorContextKey === queryKey ? error : undefined;

  return (
    <Card data-testid="account-order-history">
      <CardHeader>
        <CardTitle>Order History</CardTitle>
        <CardDescription>Your ShopHub orders.</CardDescription>
      </CardHeader>
      <CardContent>
        {activeError !== undefined ? (
          <div className="space-y-3">
            <p className="text-sm text-destructive" role="alert" data-testid="account-orders-error">{activeError}</p>
            {retryable && (
              <Button type="button" variant="outline" data-testid="account-orders-retry" onClick={() => setReloadToken((current) => current + 1)}>
                Try again
              </Button>
            )}
          </div>
        ) : activeResult === undefined ? (
          <p role="status" data-testid="account-orders-loading">Loading order history...</p>
        ) : activeResult.items.length === 0 ? (
          <p role="status" data-testid="account-orders-empty">No orders found.</p>
        ) : (
          <>
            <div className="overflow-x-auto rounded-md border">
              <table data-testid="account-orders-table" className="w-full text-left text-sm">
                <caption className="sr-only">Order history</caption>
                <thead>
                  <tr className="border-b bg-muted/40">
                    <th className="p-3">Order ID</th>
                    <th className="p-3">Order Date</th>
                    <th className="p-3">Status</th>
                    <th className="p-3">Order Total</th>
                    <th className="p-3">Details</th>
                  </tr>
                </thead>
                <tbody>
                  {activeResult.items.map((order: OrderSummary) => (
                    <tr key={order.id} data-testid={`account-order-row-${order.id}`} className="border-b">
                      <td className="p-3">{order.id}</td>
                      <td className="p-3">{formatDate(order.createdAt)}</td>
                      <td className="p-3">{order.status}</td>
                      <td className="p-3">{formatMinor(order.totalMinor, order.currency)}</td>
                      <td className="p-3">
                        <Link className="underline" data-testid={`account-order-details-${order.id}`} href={`/account/orders/${encodeURIComponent(order.id)}`}>
                          View Details
                        </Link>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
            <nav aria-label="Order history pagination" className="mt-4 flex items-center justify-between">
              <Button
                type="button"
                variant="outline"
                data-testid="account-orders-previous"
                disabled={currentPage <= 1}
                onClick={() => setCurrentPage((current) => Math.max(1, current - 1))}
              >
                Previous
              </Button>
              <span className="text-sm text-muted-foreground" data-testid="account-orders-pagination-status">Page {currentPage} of {totalPages}</span>
              <Button
                type="button"
                variant="outline"
                data-testid="account-orders-next"
                disabled={currentPage >= totalPages}
                onClick={() => setCurrentPage((current) => Math.min(totalPages, current + 1))}
              >
                Next
              </Button>
            </nav>
          </>
        )}
      </CardContent>
    </Card>
  );
}
