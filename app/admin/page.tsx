"use client";

import { useEffect, useState } from "react";
import Link from "next/link";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { apiClient } from "@/lib/api-client/client";
import { RequestAbortedError, RestApiError } from "@/lib/api-client/errors";

type PageResponse = Readonly<{
  pagination: Readonly<{
    totalItems: number;
  }>;
}>;

type IndicatorState = Readonly<{
  status: "loading" | "success" | "error";
  totalItems: number | null;
  errorCode: string | null;
}>;

type Indicator = Readonly<{
  id: string;
  label: string;
  href: string;
  path: string;
  query: Readonly<Record<string, string | number>>;
}>;

const indicators: readonly Indicator[] = [
  {
    id: "active-products",
    label: "Active Products",
    href: "/admin/products?visibility=ACTIVE",
    path: "/products",
    query: { visibility: "ACTIVE", page: 1, pageSize: 1 },
  },
  {
    id: "active-categories",
    label: "Active Categories",
    href: "/admin/categories?visibility=ACTIVE",
    path: "/categories",
    query: { visibility: "ACTIVE", page: 1, pageSize: 1 },
  },
  {
    id: "out-of-stock-products",
    label: "Out-of-Stock Active Products",
    href: "/admin/products?visibility=ACTIVE&availability=OUT_OF_STOCK",
    path: "/products",
    query: { visibility: "ACTIVE", availability: "OUT_OF_STOCK", page: 1, pageSize: 1 },
  },
  {
    id: "active-users",
    label: "Active Users",
    href: "/admin/users?status=ACTIVE",
    path: "/users",
    query: { status: "ACTIVE", page: 1, pageSize: 1 },
  },
  {
    id: "confirmed-orders",
    label: "Confirmed Orders",
    href: "/admin/orders?status=CONFIRMED",
    path: "/orders",
    query: { scope: "all", status: "CONFIRMED", page: 1, pageSize: 1 },
  },
  {
    id: "payment-failed-orders",
    label: "Payment Failed Orders",
    href: "/admin/orders?status=PAYMENT_FAILED",
    path: "/orders",
    query: { scope: "all", status: "PAYMENT_FAILED", page: 1, pageSize: 1 },
  },
  {
    id: "completed-orders",
    label: "Completed Orders",
    href: "/admin/orders?status=COMPLETED",
    path: "/orders",
    query: { scope: "all", status: "COMPLETED", page: 1, pageSize: 1 },
  },
  {
    id: "cancelled-orders",
    label: "Cancelled Orders",
    href: "/admin/orders?status=CANCELLED",
    path: "/orders",
    query: { scope: "all", status: "CANCELLED", page: 1, pageSize: 1 },
  },
];

const initialState: IndicatorState = {
  status: "loading",
  totalItems: null,
  errorCode: null,
};

function errorCode(error: unknown): string {
  if (error instanceof RestApiError) return error.problem?.code ?? `HTTP_${error.status}`;
  return "REQUEST_FAILED";
}

export default function AdminOverview() {
  const [states, setStates] = useState<Record<string, IndicatorState>>(() =>
    Object.fromEntries(indicators.map((indicator) => [indicator.id, initialState])),
  );
  const [accessErrorCode, setAccessErrorCode] = useState<string | null>(null);

  useEffect(() => {
    const controller = new AbortController();
    let active = true;

    void Promise.allSettled(
      indicators.map(async (indicator) => {
        try {
          const result = await apiClient.request<PageResponse>(indicator.path, {
            query: indicator.query,
            signal: controller.signal,
          });
          return { id: indicator.id, totalItems: result.pagination.totalItems };
        } catch (error) {
          if (
            active &&
            !controller.signal.aborted &&
            error instanceof RestApiError &&
            (error.status === 401 || error.status === 403)
          ) {
            setAccessErrorCode(errorCode(error));
            setStates(Object.fromEntries(indicators.map((item) => [item.id, initialState])));
            controller.abort();
          }
          throw error;
        }
      }),
    ).then((results) => {
      if (!active || controller.signal.aborted) return;

      setStates((current) => {
        const next = { ...current };
        results.forEach((result, index) => {
          const indicator = indicators[index];
          if (result.status === "fulfilled") {
            next[indicator.id] = {
              status: "success",
              totalItems: result.value.totalItems,
              errorCode: null,
            };
          } else if (!(result.reason instanceof RequestAbortedError)) {
            next[indicator.id] = {
              status: "error",
              totalItems: null,
              errorCode: errorCode(result.reason),
            };
          }
        });
        return next;
      });
    });

    return () => {
      active = false;
      controller.abort();
    };
  }, []);

  if (accessErrorCode !== null) {
    return (
      <main data-testid="admin-access-unavailable" aria-labelledby="admin-access-title">
        <Card>
          <CardHeader>
            <CardTitle id="admin-access-title">Admin access is unavailable</CardTitle>
          </CardHeader>
          <CardContent>
            <p className="text-sm text-muted-foreground">
              ShopHub could not confirm the required administrative access.
            </p>
            <p className="mt-2 text-sm text-destructive" role="alert">
              Error code: <span data-testid="admin-error-code">{accessErrorCode}</span>
            </p>
            <Link className="mt-4 inline-flex text-sm font-medium text-primary hover:underline" data-testid="admin-back-to-store" href="/">
              Back to Store
            </Link>
          </CardContent>
        </Card>
      </main>
    );
  }

  return (
    <main data-testid="admin-overview" aria-labelledby="admin-overview-title">
      <div className="mb-6">
        <h1 id="admin-overview-title" className="text-3xl font-bold tracking-tight">Overview</h1>
        <p className="mt-1 text-muted-foreground">Current ShopHub administration indicators.</p>
      </div>

      <section aria-label="Administration indicators" className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
        {indicators.map((indicator) => {
          const state = states[indicator.id] ?? initialState;
          return (
            <Link href={indicator.href} key={indicator.id}>
              <Card data-testid={`admin-overview-${indicator.id}`} className="h-full transition-colors hover:bg-muted/50">
                <CardHeader>
                  <CardTitle className="text-base">{indicator.label}</CardTitle>
                </CardHeader>
                <CardContent>
                  {state.status === "loading" && <p className="text-2xl font-semibold">Loading...</p>}
                  {state.status === "success" && <p className="text-2xl font-semibold">{state.totalItems}</p>}
                  {state.status === "error" && (
                    <p className="text-sm text-destructive" role="alert">
                      Request failed. <span data-testid="admin-error-code">{state.errorCode}</span>
                    </p>
                  )}
                </CardContent>
              </Card>
            </Link>
          );
        })}
      </section>
    </main>
  );
}
