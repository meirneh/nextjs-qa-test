"use client";

import { Suspense, useEffect, useMemo, useState } from "react";
import Link from "next/link";
import { usePathname, useRouter, useSearchParams } from "next/navigation";
import { Input } from "@/components/ui/input";
import { Select } from "@/components/ui/select";
import { apiClient } from "@/lib/api-client/client";
import { RequestAbortedError, RestApiError } from "@/lib/api-client/errors";
import { AdminAccessUnavailable } from "@/app/admin/_components/AdminAccessUnavailable";
import { PaginationControls } from "@/app/admin/_components/PaginationControls";

type OrderStatus = "CONFIRMED" | "PAYMENT_FAILED" | "COMPLETED" | "CANCELLED";
type PaymentStatus = "APPROVED" | "REJECTED" | "VOIDED";
type OrderSummary = Readonly<{
  id: string;
  orderNumber: string;
  status: OrderStatus;
  createdAt: string;
  totalMinor: number;
  currency: "USD";
  itemCount: number;
  paymentStatus: PaymentStatus;
}>;
type OrderPage = Readonly<{
  items: OrderSummary[];
  pagination: { page: number; pageSize: number; totalItems: number; totalPages: number };
}>;

const statuses: OrderStatus[] = ["CONFIRMED", "PAYMENT_FAILED", "COMPLETED", "CANCELLED"];
const sorts = ["createdAt", "-createdAt"] as const;
type OrderSort = typeof sorts[number];

function validPage(value: string | null): number {
  const parsed = Number(value);
  return Number.isSafeInteger(parsed) && parsed >= 1 ? parsed : 1;
}

function validPageSize(value: string | null): number {
  const parsed = Number(value);
  return Number.isSafeInteger(parsed) && parsed >= 1 ? Math.min(parsed, 100) : 20;
}

function errorText(error: unknown): string {
  return error instanceof RestApiError
    ? error.problem?.detail ?? error.message
    : "The request could not be completed.";
}

function accessCode(error: unknown): string | null {
  return error instanceof RestApiError && (error.status === 401 || error.status === 403)
    ? error.problem?.code ?? `HTTP_${error.status}`
    : null;
}

function isSummary(value: unknown): value is OrderSummary {
  if (value === null || typeof value !== "object") return false;
  const order = value as Record<string, unknown>;
  return typeof order.id === "string" && typeof order.orderNumber === "string" &&
    statuses.includes(order.status as OrderStatus) && typeof order.createdAt === "string" &&
    typeof order.totalMinor === "number" && order.currency === "USD" &&
    typeof order.itemCount === "number" &&
    ["APPROVED", "REJECTED", "VOIDED"].includes(order.paymentStatus as string);
}

function isOrderPage(value: unknown): value is OrderPage {
  if (value === null || typeof value !== "object") return false;
  const page = value as Record<string, unknown>;
  const pagination = page.pagination;
  return Array.isArray(page.items) && page.items.every(isSummary) &&
    pagination !== null && typeof pagination === "object" &&
    ["page", "pageSize", "totalItems", "totalPages"].every((key) =>
      typeof (pagination as Record<string, unknown>)[key] === "number"
    );
}

function formatMinor(value: number, currency: string): string {
  return `${(value / 100).toFixed(2)} ${currency}`;
}

function toUtcDate(value: string): string | null {
  if (!value) return null;
  const date = new Date(value);
  return Number.isNaN(date.getTime()) ? null : date.toISOString();
}

function OrdersContent() {
  const router = useRouter();
  const pathname = usePathname();
  const searchParams = useSearchParams();
  const searchKey = searchParams.toString();
  const [result, setResult] = useState<OrderPage | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [accessError, setAccessError] = useState<string | null>(null);

  const filters = useMemo(() => {
    const params = new URLSearchParams(searchKey);
    const status = params.get("status");
    const sort = params.get("sort");
    return {
      page: validPage(params.get("page")),
      pageSize: validPageSize(params.get("pageSize")),
      userId: params.get("userId") ?? "",
      status: statuses.includes(status as OrderStatus) ? status as OrderStatus : "",
      createdFrom: params.get("createdFrom") ?? "",
      createdTo: params.get("createdTo") ?? "",
      sort: sorts.includes(sort as OrderSort) ? sort as OrderSort : "-createdAt" as OrderSort,
      invalidStatus: status !== null && !statuses.includes(status as OrderStatus),
      invalidSort: sort !== null && !sorts.includes(sort as OrderSort),
    };
  }, [searchKey]);

  useEffect(() => {
    const controller = new AbortController();
    let active = true;
    setResult(null);
    setError(null);
    if (filters.invalidStatus || filters.invalidSort) {
      setError("The requested filters are invalid.");
      return () => { active = false; controller.abort(); };
    }
    const createdFrom = filters.createdFrom ? toUtcDate(filters.createdFrom) : null;
    const createdTo = filters.createdTo ? toUtcDate(filters.createdTo) : null;
    if ((filters.createdFrom && !createdFrom) || (filters.createdTo && !createdTo)) {
      setError("The requested dates are invalid.");
      return () => { active = false; controller.abort(); };
    }
    if (createdFrom && createdTo && new Date(createdFrom) >= new Date(createdTo)) {
      setError("Created From must be earlier than Created To.");
      return () => { active = false; controller.abort(); };
    }
    const query: Record<string, string | number> = {
      scope: "all",
      page: filters.page,
      pageSize: filters.pageSize,
      sort: filters.sort,
    };
    if (filters.userId) query.userId = filters.userId;
    if (filters.status) query.status = filters.status;
    if (createdFrom) query.createdFrom = createdFrom;
    if (createdTo) query.createdTo = createdTo;
    void apiClient.request<OrderPage>("/orders", { query, signal: controller.signal })
      .then((value) => {
        if (active && !controller.signal.aborted && isOrderPage(value)) setResult(value);
        else if (active && !controller.signal.aborted) setError("The server returned an invalid order list.");
      })
      .catch((reason) => {
        if (!active || controller.signal.aborted || reason instanceof RequestAbortedError) return;
        const code = accessCode(reason);
        if (code) setAccessError(code);
        else setError(errorText(reason));
      });
    return () => { active = false; controller.abort(); };
  }, [filters]);

  function applyFilters(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const form = new FormData(event.currentTarget);
    const next = new URLSearchParams(searchKey);
    ["userId", "status", "createdFrom", "createdTo", "sort"].forEach((key) => {
      const value = String(form.get(key) ?? "");
      if (value) next.set(key, value); else next.delete(key);
    });
    next.set("page", "1");
    next.set("pageSize", "20");
    router.push(`${pathname}?${next.toString()}`);
  }

  if (accessError) return <main><AdminAccessUnavailable code={accessError} /></main>;

  return (
    <main aria-labelledby="admin-orders-title">
      <div className="mb-6">
        <h1 id="admin-orders-title" className="text-3xl font-bold">Orders</h1>
        <p className="mt-1 text-muted-foreground">Review all ShopHub orders.</p>
      </div>
      <form key={searchKey} className="mb-6 grid gap-3 rounded-xl border p-4 md:grid-cols-3" onSubmit={applyFilters}>
        <Input name="userId" defaultValue={filters.userId} placeholder="User ID" />
        <Select name="status" defaultValue={filters.status}>
          <option value="">All statuses</option>{statuses.map((status) => <option key={status} value={status}>{status}</option>)}
        </Select>
        <Select name="sort" defaultValue={filters.sort}><option value="-createdAt">Newest</option><option value="createdAt">Oldest</option></Select>
        <Input name="createdFrom" type="datetime-local" defaultValue={filters.createdFrom} aria-label="Created from" />
        <Input name="createdTo" type="datetime-local" defaultValue={filters.createdTo} aria-label="Created to" />
        <button type="submit" className="rounded-md border px-4 py-2 text-sm">Apply Filters</button>
      </form>
      {error && <p role="alert" className="mb-4 text-sm text-destructive"><span data-testid="admin-error-code">{error}</span></p>}
      {!result && !error && <p role="status">Loading orders...</p>}
      {result && <p className="mb-3 text-sm text-muted-foreground">{result.pagination.totalItems} total orders</p>}
      {result && result.items.length === 0 && <p role="status" data-testid="admin-orders-empty">No orders found.</p>}
      {result && result.items.length > 0 && (
        <div className="overflow-x-auto rounded-xl border">
          <table data-testid="admin-orders-table" className="w-full text-left text-sm">
            <caption className="sr-only">Orders ({result.pagination.totalItems} total)</caption>
            <thead><tr className="border-b bg-muted/40"><th className="p-3">Order ID</th><th className="p-3">Order Number</th><th className="p-3">Status</th><th className="p-3">Created</th><th className="p-3">Total</th><th className="p-3">Currency</th><th className="p-3">Items</th><th className="p-3">Payment</th><th className="p-3">Details</th></tr></thead>
            <tbody>{result.items.map((order) => <tr data-testid={`admin-order-row-${order.id}`} key={order.id} className="border-b"><td className="p-3">{order.id}</td><td className="p-3">{order.orderNumber}</td><td className="p-3">{order.status}</td><td className="p-3">{order.createdAt}</td><td className="p-3">{formatMinor(order.totalMinor, order.currency)}</td><td className="p-3">{order.currency}</td><td className="p-3">{order.itemCount}</td><td className="p-3">{order.paymentStatus}</td><td className="p-3"><Link data-testid={`admin-order-details-${order.id}`} className="underline" href={`/admin/orders/${encodeURIComponent(order.id)}`}>View details</Link></td></tr>)}</tbody>
          </table>
        </div>
      )}
      {result && <PaginationControls page={result.pagination.page} totalPages={Math.max(1, result.pagination.totalPages)} buildHref={(nextPage) => { const next = new URLSearchParams(searchKey); next.set("page", String(nextPage)); next.set("pageSize", String(filters.pageSize)); return `${pathname}?${next.toString()}`; }} />}
    </main>
  );
}

export default function OrdersPage() {
  return <Suspense fallback={<main><p>Loading orders...</p></main>}><OrdersContent /></Suspense>;
}
