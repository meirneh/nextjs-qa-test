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

type UserRole = "CUSTOMER" | "ADMIN";
type UserStatus = "ACTIVE" | "INACTIVE";
type User = Readonly<{
  id: string;
  firstName: string;
  lastName: string;
  email: string;
  role: UserRole;
  status: UserStatus;
  createdAt: string;
  updatedAt: string;
  deactivatedAt: string | null;
}>;
type UserPage = Readonly<{
  items: User[];
  pagination: { page: number; pageSize: number; totalItems: number; totalPages: number };
}>;

const roles: UserRole[] = ["CUSTOMER", "ADMIN"];
const statuses: UserStatus[] = ["ACTIVE", "INACTIVE"];
const sorts = ["createdAt", "-createdAt", "email", "-email"] as const;
type UserSort = typeof sorts[number];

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

function isUser(value: unknown): value is User {
  if (value === null || typeof value !== "object") return false;
  const user = value as Record<string, unknown>;
  return typeof user.id === "string" && typeof user.firstName === "string" &&
    typeof user.lastName === "string" && typeof user.email === "string" &&
    (user.role === "CUSTOMER" || user.role === "ADMIN") &&
    (user.status === "ACTIVE" || user.status === "INACTIVE") &&
    typeof user.createdAt === "string" && typeof user.updatedAt === "string" &&
    (user.deactivatedAt === null || typeof user.deactivatedAt === "string");
}

function isUserPage(value: unknown): value is UserPage {
  if (value === null || typeof value !== "object") return false;
  const page = value as Record<string, unknown>;
  const pagination = page.pagination;
  return Array.isArray(page.items) && page.items.every(isUser) &&
    pagination !== null && typeof pagination === "object" &&
    ["page", "pageSize", "totalItems", "totalPages"].every((key) =>
      typeof (pagination as Record<string, unknown>)[key] === "number"
    );
}

function UsersContent() {
  const router = useRouter();
  const pathname = usePathname();
  const searchParams = useSearchParams();
  const searchKey = searchParams.toString();
  const [result, setResult] = useState<UserPage | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [accessError, setAccessError] = useState<string | null>(null);
  const [reloadToken, setReloadToken] = useState(0);

  const filters = useMemo(() => {
    const params = new URLSearchParams(searchKey);
    const role = params.get("role");
    const status = params.get("status");
    const sort = params.get("sort");
    return {
      params,
      page: validPage(params.get("page")),
      pageSize: validPageSize(params.get("pageSize")),
      search: params.get("search") ?? "",
      role: roles.includes(role as UserRole) ? role as UserRole : "",
      status: statuses.includes(status as UserStatus) ? status as UserStatus : "",
      sort: sorts.includes(sort as UserSort) ? sort as UserSort : "-createdAt" as UserSort,
      invalidRole: role !== null && !roles.includes(role as UserRole),
      invalidStatus: status !== null && !statuses.includes(status as UserStatus),
      invalidSort: sort !== null && !sorts.includes(sort as UserSort),
    };
  }, [searchKey]);

  useEffect(() => {
    const controller = new AbortController();
    let active = true;
    setResult(null);
    setError(null);
    if (filters.invalidRole || filters.invalidStatus || filters.invalidSort) {
      setError("The requested filters are invalid.");
      return () => { active = false; controller.abort(); };
    }
    const query: Record<string, string | number> = {
      page: filters.page,
      pageSize: filters.pageSize,
      sort: filters.sort,
    };
    if (filters.search) query.search = filters.search;
    if (filters.role) query.role = filters.role;
    if (filters.status) query.status = filters.status;
    void apiClient.request<UserPage>("/users", { query, signal: controller.signal })
      .then((value) => {
        if (active && !controller.signal.aborted && isUserPage(value)) setResult(value);
        else if (active && !controller.signal.aborted) setError("The server returned an invalid user list.");
      })
      .catch((reason) => {
        if (!active || controller.signal.aborted || reason instanceof RequestAbortedError) return;
        const code = accessCode(reason);
        if (code) setAccessError(code);
        else setError(errorText(reason));
      });
    return () => { active = false; controller.abort(); };
  }, [filters, reloadToken]);

  function applyFilters(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const form = new FormData(event.currentTarget);
    const next = new URLSearchParams(searchKey);
    ["search", "role", "status", "sort"].forEach((key) => {
      const value = String(form.get(key) ?? "");
      if (value) next.set(key, value); else next.delete(key);
    });
    next.set("page", "1");
    next.set("pageSize", "20");
    router.push(`${pathname}?${next.toString()}`);
  }

  if (accessError) return <main><AdminAccessUnavailable code={accessError} /></main>;

  return (
    <main aria-labelledby="admin-users-title">
      <div className="mb-6">
        <h1 id="admin-users-title" className="text-3xl font-bold">Users</h1>
        <p className="mt-1 text-muted-foreground">Manage ShopHub users.</p>
      </div>
      <form key={searchKey} className="mb-6 grid gap-3 rounded-xl border p-4 md:grid-cols-5" onSubmit={applyFilters}>
        <Input name="search" defaultValue={filters.search} placeholder="Search" />
        <Select name="role" defaultValue={filters.role}>
          <option value="">All roles</option><option value="CUSTOMER">Customer</option><option value="ADMIN">Admin</option>
        </Select>
        <Select name="status" defaultValue={filters.status}>
          <option value="">All statuses</option><option value="ACTIVE">Active</option><option value="INACTIVE">Inactive</option>
        </Select>
        <Select name="sort" defaultValue={filters.sort}>
          <option value="-createdAt">Newest</option><option value="createdAt">Oldest</option><option value="email">Email</option><option value="-email">Email descending</option>
        </Select>
        <button type="submit" className="rounded-md border px-4 py-2 text-sm">Apply Filters</button>
      </form>
      {error && <p role="alert" className="mb-4 text-sm text-destructive"><span data-testid="admin-error-code">{error}</span></p>}
      {!result && !error && <p role="status">Loading users...</p>}
      {result && result.items.length === 0 && <p role="status" data-testid="admin-users-empty">No users found.</p>}
      {result && <p className="mb-3 text-sm text-muted-foreground">{result.pagination.totalItems} total users</p>}
      {result && result.items.length > 0 && (
        <div className="overflow-x-auto rounded-xl border">
          <table data-testid="admin-users-table" className="w-full text-left text-sm">
            <caption className="sr-only">Users ({result.pagination.totalItems} total)</caption>
            <thead><tr className="border-b bg-muted/40"><th className="p-3">ID</th><th className="p-3">First name</th><th className="p-3">Last name</th><th className="p-3">Email</th><th className="p-3">Role</th><th className="p-3">Status</th><th className="p-3">Created</th><th className="p-3">Details</th></tr></thead>
            <tbody>{result.items.map((user) => <tr data-testid={`admin-user-row-${user.id}`} key={user.id} className="border-b"><td className="p-3">{user.id}</td><td className="p-3">{user.firstName}</td><td className="p-3">{user.lastName}</td><td className="p-3">{user.email}</td><td className="p-3">{user.role}</td><td className="p-3">{user.status}</td><td className="p-3">{user.createdAt}</td><td className="p-3"><Link data-testid={`admin-user-details-${user.id}`} className="underline" href={`/admin/users/${encodeURIComponent(user.id)}`}>View details</Link></td></tr>)}</tbody>
          </table>
        </div>
      )}
      {result && <PaginationControls page={result.pagination.page} totalPages={Math.max(1, result.pagination.totalPages)} buildHref={(nextPage) => { const next = new URLSearchParams(searchKey); next.set("page", String(nextPage)); next.set("pageSize", String(filters.pageSize)); return `${pathname}?${next.toString()}`; }} />}
      <button type="button" className="sr-only" onClick={() => setReloadToken((value) => value + 1)}>Reload users</button>
    </main>
  );
}

export default function UsersPage() {
  return <Suspense fallback={<main><p>Loading users...</p></main>}><UsersContent /></Suspense>;
}
