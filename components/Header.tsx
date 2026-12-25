"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import { ShoppingCart } from "lucide-react";
import { useCart } from "@/context/CartContext";
import { useAuth } from "@/context/AuthContext";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import { safeReturnTo } from "@/lib/auth-navigation";
import { useEffect, useRef, useState } from "react";
import { useRouter } from "next/navigation";

export function Header() {
  const pathname = usePathname();
  const router = useRouter();
  const { totalItems, cartAvailable } = useCart();
  const { status, user, recoveryPending, recoveryError, recoveryCompletedRevision, logout, refreshIdentity, retryRecovery } = useAuth();
  const [logoutPending, setLogoutPending] = useState(false);
  const [authError, setAuthError] = useState<unknown>();
  const handledRecoveryRevision = useRef(recoveryCompletedRevision);

  useEffect(() => {
    if (
      pathname === "/admin"
      || pathname.startsWith("/admin/")
      || recoveryCompletedRevision <= handledRecoveryRevision.current
      || status !== "GUEST"
    ) return;
    handledRecoveryRevision.current = recoveryCompletedRevision;
    const currentUrl = new URL(window.location.href);
    const returnTo = pathname === "/login" || pathname === "/register"
      ? safeReturnTo(currentUrl.searchParams.get("returnTo"))
      : safeReturnTo(`${currentUrl.pathname}${currentUrl.search}`);
    if (pathname === "/login") return;
    router.replace(`/login?returnTo=${encodeURIComponent(returnTo)}`);
  }, [pathname, recoveryCompletedRevision, router, status]);

  if (pathname === "/admin" || pathname.startsWith("/admin/")) return null;

  const handleLogout = async () => {
    if (logoutPending) return;
    setLogoutPending(true);
    setAuthError(undefined);
    try {
      await logout();
      router.replace("/");
    } catch (error) {
      setAuthError(error);
    } finally {
      setLogoutPending(false);
    }
  };

  const authAction = status === "GUEST" ? (
    <>
      <Button variant="ghost" data-testid="header-login-link" onClick={() => {
        const returnTo = safeReturnTo(`${window.location.pathname}${window.location.search}`);
        router.push(`/login?returnTo=${encodeURIComponent(returnTo)}`);
      }}>Login</Button>
      <Button variant="ghost" data-testid="header-register-link" onClick={() => {
        const returnTo = safeReturnTo(`${window.location.pathname}${window.location.search}`);
        router.push(`/register?returnTo=${encodeURIComponent(returnTo)}`);
      }}>Register</Button>
    </>
  ) : status === "AUTHENTICATED" && user ? (
    <>
      <span className="hidden text-sm sm:inline" data-testid="header-user-identity">{user.firstName} {user.lastName}</span>
      {user.role === "ADMIN" && <Button variant="ghost" data-testid="header-admin-link" onClick={() => router.push("/admin")}>Admin</Button>}
      <Button variant="outline" data-testid="header-logout-button" onClick={() => void handleLogout()} disabled={logoutPending || recoveryPending}>
        {logoutPending ? "Logging out..." : "Logout"}
      </Button>
    </>
  ) : status === "INITIALIZING" ? (
    <span className="text-sm text-muted-foreground" role="status" data-testid="header-auth-initializing">Checking session...</span>
  ) : (
    <div className="flex items-center gap-2" data-testid="header-auth-unavailable">
      <span className="hidden text-sm text-destructive sm:inline" role="alert">Authentication unavailable</span>
      {recoveryPending ? (
        <span className="text-sm text-muted-foreground" role="status" data-testid="header-recovery-pending">Recovering session...</span>
      ) : recoveryError !== undefined ? (
        <Button variant="outline" data-testid="header-retry-recovery" onClick={() => void retryRecovery()}>Retry recovery</Button>
      ) : (
        <Button variant="outline" data-testid="header-retry-identity" onClick={() => void refreshIdentity()}>Try again</Button>
      )}
    </div>
  );

  return (
    <header className="sticky top-0 z-50 w-full border-b bg-background/95 backdrop-blur supports-[backdrop-filter]:bg-background/60">
      <div className="container mx-auto px-4 sm:px-6 lg:px-8 flex h-16 items-center justify-between">
        <div className="flex items-center gap-6">
          <Link href="/" className="flex items-center space-x-2">
            <span className="text-xl font-bold" data-testid="logo">
              ShopHub
            </span>
          </Link>
          <nav className="flex items-center gap-4">
            <Link href="/products">
              <Button variant="ghost" data-testid="products-nav-link">
                Products
              </Button>
            </Link>
            {status === "AUTHENTICATED" && user?.role === "CUSTOMER" && (
              <Link href="/account">
                <Button variant="ghost" data-testid="header-account-link">
                  My Account
                </Button>
              </Link>
            )}
          </nav>
        </div>
        <div className="flex items-center gap-4">
          {(authError !== undefined || recoveryError !== undefined) && (
            <span className="max-w-[12rem] text-xs text-destructive" role="alert" data-testid="header-auth-error">
              {authError instanceof Error ? authError.message : "Authentication operation failed."}
            </span>
          )}
          <div className="flex items-center gap-1">{authAction}</div>
          <Link href="/cart">
            <Button
              variant="outline"
              size="icon"
              className="relative"
              data-testid="cart-button"
            >
              <ShoppingCart className="h-5 w-5" />
              {cartAvailable && totalItems !== undefined && totalItems > 0 && (
                <Badge
                  variant="destructive"
                  className="absolute -right-2 -top-2 h-5 w-5 rounded-full p-0 flex items-center justify-center text-xs"
                  data-testid="cart-count"
                >
                  {totalItems}
                </Badge>
              )}
            </Button>
          </Link>
        </div>
      </div>
    </header>
  );
}
