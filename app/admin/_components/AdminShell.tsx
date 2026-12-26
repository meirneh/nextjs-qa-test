"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useEffect, useRef, useState } from "react";

import { useAuth } from "@/context/AuthContext";
import { safeReturnTo } from "@/lib/auth-navigation";
import { buttonVariants } from "@/components/ui/button";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { AdminAuthorizationProvider } from "@/app/admin/_components/AdminAuthorizationRecovery";

const navigation = [
  { href: "/admin", label: "Overview" },
  { href: "/admin/products", label: "Products" },
  { href: "/admin/categories", label: "Categories" },
  { href: "/admin/inventory", label: "Inventory" },
  { href: "/admin/users", label: "Users" },
  { href: "/admin/orders", label: "Orders" },
];

function AccessMessage({ title, detail, action }: Readonly<{ title: string; detail: string; action?: React.ReactNode }>) {
  return (
    <main className="container mx-auto px-4 py-16" data-testid="admin-access-unavailable">
      <Card>
        <CardHeader><CardTitle>{title}</CardTitle></CardHeader>
        <CardContent>
          <p className="text-sm text-muted-foreground">{detail}</p>
          {action}
        </CardContent>
      </Card>
    </main>
  );
}

export function AdminShell({ children }: Readonly<{ children: React.ReactNode }>) {
  const router = useRouter();
  const { status, user, recoveryPending, recoveryError, logout, refreshIdentity, retryRecovery } = useAuth();
  const [logoutPending, setLogoutPending] = useState(false);
  const [logoutError, setLogoutError] = useState<string>();
  const logoutPendingRef = useRef(false);
  const voluntaryLogoutRef = useRef(false);
  const involuntaryRedirectRef = useRef(false);

  useEffect(() => {
    if (status !== "GUEST") return;
    if (voluntaryLogoutRef.current || involuntaryRedirectRef.current) return;
    involuntaryRedirectRef.current = true;
    const returnTo = safeReturnTo(`${window.location.pathname}${window.location.search}`);
    router.replace(`/login?returnTo=${encodeURIComponent(returnTo)}`);
  }, [router, status]);

  const wasAdminRef = useRef(false);
  useEffect(() => {
    if (status === "AUTHENTICATED" && user?.role === "ADMIN") {
      wasAdminRef.current = true;
      return;
    }
    if (wasAdminRef.current && status === "AUTHENTICATED" && user?.role !== "ADMIN") {
      wasAdminRef.current = false;
      router.replace("/");
    }
  }, [router, status, user?.role]);

  if (status === "INITIALIZING") {
    return <main className="container mx-auto px-4 py-16" data-testid="admin-auth-initializing"><p role="status">Checking administrator session...</p></main>;
  }

  if (status === "GUEST") {
    return <main className="container mx-auto px-4 py-16" data-testid="admin-redirecting"><p role="status">Redirecting to login...</p></main>;
  }

  if (status !== "AUTHENTICATED" || user?.role !== "ADMIN") {
    const retry = recoveryError !== undefined ? retryRecovery : refreshIdentity;
    return (
      <AccessMessage
        title={status === "AUTHENTICATED" ? "Admin access is unavailable" : "Authentication is unavailable"}
        detail={status === "AUTHENTICATED" ? "Administrator access is required to view this area." : "ShopHub could not confirm the administrator identity."}
        action={
          <div className="mt-4 flex flex-wrap gap-3">
            <Link className={buttonVariants({ variant: "outline" })} data-testid="admin-back-to-store" href="/">Back to Store</Link>
            {status === "UNAVAILABLE" && <button type="button" className={buttonVariants({ variant: "outline" })} onClick={() => void retry()} disabled={recoveryPending}>{recoveryPending ? "Checking..." : "Try again"}</button>}
          </div>
        }
      />
    );
  }

  const handleLogout = async () => {
    if (logoutPendingRef.current) return;
    logoutPendingRef.current = true;
    voluntaryLogoutRef.current = true;
    setLogoutPending(true);
    setLogoutError(undefined);
    try {
      await logout();
      window.location.replace(
        `/login?returnTo=${encodeURIComponent(safeReturnTo("/"))}`
      );
    } catch (error) {
      voluntaryLogoutRef.current = false;
      setLogoutError(error instanceof Error ? error.message : "Logout failed.");
    } finally {
      logoutPendingRef.current = false;
      setLogoutPending(false);
    }
  };

  return (
    <div className="min-h-[calc(100vh-4rem)] bg-muted/20">
      <div className="container mx-auto px-4 py-6 sm:px-6 lg:px-8">
        <div className="mb-6 flex flex-col gap-4 border-b pb-6 sm:flex-row sm:items-center sm:justify-between">
          <div>
            <p className="text-sm text-muted-foreground">ShopHub Admin</p>
            <nav aria-label="Breadcrumbs" className="mt-1 text-sm">
              <Link className="text-muted-foreground hover:underline" href="/">Store</Link>
              <span aria-hidden="true" className="mx-2">/</span>
              <span>Admin</span>
            </nav>
          </div>
          <div className="flex flex-wrap items-center gap-3">
            <span className="text-sm text-muted-foreground" data-testid="admin-user-identity">{user.firstName} {user.lastName} ({user.email})</span>
            <button type="button" className={buttonVariants({ variant: "outline" })} data-testid="admin-logout-button" onClick={() => void handleLogout()} disabled={logoutPending}>
              {logoutPending ? "Logging out..." : "Logout"}
            </button>
            <Link className={buttonVariants({ variant: "outline" })} data-testid="admin-back-to-store" href="/">Back to Store</Link>
          </div>
        </div>

        <nav aria-label="Admin navigation" data-testid="admin-navigation" className="mb-6 overflow-x-auto">
          <div className="flex min-w-max gap-2">
            {navigation.map((item) => <Link className={buttonVariants({ variant: "ghost" })} href={item.href} key={item.href}>{item.label}</Link>)}
          </div>
        </nav>

        {logoutError && <p className="mb-4 text-sm text-destructive" role="alert" data-testid="admin-logout-error">{logoutError}</p>}
        <AdminAuthorizationProvider>{children}</AdminAuthorizationProvider>
      </div>
    </div>
  );
}
