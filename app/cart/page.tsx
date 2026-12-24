"use client";

import Link from "next/link";
import Image from "next/image";
import { useCart, type CartItem, type PendingCartMerge } from "@/context/CartContext";
import { Button } from "@/components/ui/button";
import { Card, CardContent } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { Trash2, Plus, Minus, ShoppingBag } from "lucide-react";

const MAX_CART_QUANTITY = 100;

function formatMoney(valueMinor: number | null | undefined, currency = "USD") {
  if (valueMinor === null || valueMinor === undefined) return "Unavailable";
  return new Intl.NumberFormat("en-US", { style: "currency", currency }).format(valueMinor / 100);
}

function itemHasAvailabilityIssue(item: CartItem) {
  return item.issues.includes("PRODUCT_ARCHIVED")
    || item.issues.includes("CATEGORY_ARCHIVED")
    || item.issues.includes("STOCK_INSUFFICIENT");
}

function summaryIssueMessage(code: string) {
  switch (code) {
    case "PRODUCT_ARCHIVED": return "The product is no longer available.";
    case "CATEGORY_ARCHIVED": return "The product category is no longer available.";
    case "STOCK_INSUFFICIENT": return "There is not enough stock for this product.";
    case "MONEY_LIMIT_EXCEEDED": return "The cart exceeds the allowed purchase limit.";
    case "CART_EMPTY": return "The cart is empty.";
    default: return "The cart is not eligible for checkout.";
  }
}

function PendingMergePanel({
  pendingMerge,
  pendingMergeStatus,
  pendingMergeLoading,
  pendingMergeError,
  pendingMergeMutating,
  cartMutating,
  refreshCart,
  refreshPendingMerge,
  updatePendingMergeQuantity,
  removePendingMergeItem,
  clearPendingMerge,
  retryPendingMerge,
}: {
  pendingMerge: PendingCartMerge | undefined;
  pendingMergeStatus: "NOT_APPLICABLE" | "INITIALIZING" | "SYNCHRONIZING" | "NONE" | "PENDING" | "UNAVAILABLE";
  pendingMergeLoading: boolean;
  pendingMergeError: unknown;
  pendingMergeMutating: boolean;
  cartMutating: boolean;
  refreshCart: () => Promise<unknown>;
  refreshPendingMerge: () => Promise<PendingCartMerge | undefined>;
  updatePendingMergeQuantity: (productId: string, quantity: number) => Promise<boolean>;
  removePendingMergeItem: (productId: string) => Promise<boolean>;
  clearPendingMerge: () => Promise<boolean>;
  retryPendingMerge: () => Promise<boolean>;
}) {
  if (pendingMergeStatus === "NONE" || pendingMergeStatus === "NOT_APPLICABLE") return null;

  if ((pendingMergeLoading || pendingMergeStatus === "INITIALIZING" || pendingMergeStatus === "SYNCHRONIZING") && pendingMerge?.status !== "PENDING") {
    return <section className="mb-8 rounded-md border p-4" data-testid="pending-merge-loading"><p className="text-sm text-muted-foreground" role="status">Checking for pending cart products...</p></section>;
  }

  if ((pendingMergeError !== undefined || pendingMergeStatus === "UNAVAILABLE") && pendingMerge?.status !== "PENDING") {
    return (
      <section className="mb-8 rounded-md border border-destructive p-4" data-testid="pending-merge-error">
        <p className="text-sm text-destructive" role="alert">Unable to confirm the pending cart merge.</p>
        <Button className="mt-3" variant="outline" onClick={() => { void refreshPendingMerge(); void refreshCart(); }} disabled={pendingMergeLoading || cartMutating} data-testid="pending-merge-retry-read">Try Again</Button>
      </section>
    );
  }

  if (pendingMerge?.status !== "PENDING") return null;

  const pendingItems = pendingMerge.source.items;
  const productName = (productId: string) => pendingItems.find((item) => item.product.id === productId)?.product.name ?? productId;

  return (
    <section className="mb-8 rounded-md border border-amber-500 p-4" data-testid="pending-merge-section">
      <h2 className="text-xl font-bold">Products waiting to be merged</h2>
      <p className="mt-2 text-sm text-muted-foreground">These guest-cart products are not part of your confirmed account cart yet.</p>
      {pendingMergeError !== undefined && <p className="mt-3 text-sm text-destructive" role="alert" data-testid="pending-merge-operation-error">Unable to update the pending cart merge.</p>}
      <div className="mt-4 space-y-3">
        {pendingItems.map((item) => (
          <div key={item.product.id} className="flex flex-wrap items-center justify-between gap-3 rounded-md border p-3" data-testid={`pending-merge-item-${item.product.id}`}>
            <div>
              <p className="font-medium">{item.product.name}</p>
              <p className="text-sm text-muted-foreground">Pending quantity: {item.quantity}</p>
            </div>
            <div className="flex items-center gap-2">
              <Button variant="outline" size="icon" onClick={() => void updatePendingMergeQuantity(item.product.id, Math.max(0, item.quantity - 1))} disabled={pendingMergeMutating || cartMutating} data-testid={`pending-merge-decrease-${item.product.id}`}><Minus className="h-3 w-3" /></Button>
              <Input type="number" min="0" max={Math.max(0, item.quantity - 1)} value={item.quantity} onChange={(event) => {
                const quantity = Number(event.target.value);
                if (Number.isInteger(quantity) && quantity >= 0 && quantity < item.quantity) {
                  void updatePendingMergeQuantity(item.product.id, quantity);
                }
              }} disabled={pendingMergeMutating || cartMutating} className="w-16 text-center" aria-label={`Pending quantity for ${item.product.name}`} data-testid={`pending-merge-quantity-${item.product.id}`} />
              <Button variant="ghost" size="icon" onClick={() => void removePendingMergeItem(item.product.id)} disabled={pendingMergeMutating || cartMutating} data-testid={`pending-merge-remove-${item.product.id}`}><Trash2 className="h-4 w-4" /></Button>
            </div>
          </div>
        ))}
      </div>
      {pendingMerge.conflicts.length > 0 && (
        <div className="mt-4 space-y-1 text-sm text-destructive" data-testid="pending-merge-conflicts">
          <p className="font-medium">Resolve these quantity conflicts before merging:</p>
          {pendingMerge.conflicts.map((conflict) => (
            <p key={conflict.productId} data-testid={`pending-merge-conflict-${conflict.productId}`}>
              {productName(conflict.productId)}: {conflict.combinedQuantity} requested, maximum {conflict.maximumQuantity}.
            </p>
          ))}
        </div>
      )}
      <div className="mt-4 flex flex-wrap gap-3">
        <Button variant="outline" onClick={() => void clearPendingMerge()} disabled={pendingMergeMutating || cartMutating} data-testid="pending-merge-clear">Remove all pending products</Button>
        <Button onClick={() => void retryPendingMerge()} disabled={pendingMergeMutating || cartMutating} data-testid="pending-merge-retry">Retry merge</Button>
      </div>
      {pendingMergeMutating && <p className="mt-3 text-sm text-muted-foreground" role="status" data-testid="pending-merge-mutating">Updating pending merge...</p>}
    </section>
  );
}

export default function CartPage() {
  const {
    cart,
    summary,
    isLoading,
    isMutating,
    cartAvailable,
    summaryLoading,
    pendingMerge,
    pendingMergeStatus,
    pendingMergeLoading,
    pendingMergeError,
    pendingMergeMutating,
    cartError,
    summaryError,
    mutationError,
    lastConflict,
    refreshCart,
    removeFromCart,
    updateQuantity,
    clearCart,
    refreshPendingMerge,
    updatePendingMergeQuantity,
    removePendingMergeItem,
    clearPendingMerge,
    retryPendingMerge,
  } = useCart();

  const mutationDisabled = !cartAvailable || isLoading || isMutating;
  const pendingMergeBlocksCheckout = pendingMergeLoading
    || pendingMergeMutating
    || (pendingMergeStatus !== "NOT_APPLICABLE" && pendingMergeStatus !== "NONE");
  const pendingMergePanel = (
    <PendingMergePanel
      pendingMerge={pendingMerge}
      pendingMergeStatus={pendingMergeStatus}
      pendingMergeLoading={pendingMergeLoading}
      pendingMergeError={pendingMergeError}
      pendingMergeMutating={pendingMergeMutating}
      cartMutating={isMutating}
      refreshCart={refreshCart}
      refreshPendingMerge={refreshPendingMerge}
      updatePendingMergeQuantity={updatePendingMergeQuantity}
      removePendingMergeItem={removePendingMergeItem}
      clearPendingMerge={clearPendingMerge}
      retryPendingMerge={retryPendingMerge}
    />
  );

  if (isLoading && cart === undefined) {
    return <div className="container mx-auto px-4 py-16 text-center" data-testid="cart-loading">Loading cart...</div>;
  }

  if (!cartAvailable && cart === undefined) {
    return (
      <div className="container mx-auto px-4 py-16 text-center" data-testid="cart-unavailable">
        <p className="text-destructive text-lg mb-6">Unable to confirm the cart.</p>
        <Button onClick={() => void refreshCart()} disabled={isLoading} data-testid="refresh-cart">Try Again</Button>
        <div className="mt-8 text-left">{pendingMergePanel}</div>
      </div>
    );
  }

  if (cartAvailable && cart?.items.length === 0) {
    return (
      <div className="container mx-auto px-4 sm:px-6 lg:px-8 py-16 md:py-24">
        {pendingMergePanel}
        <div className="text-center max-w-md mx-auto" data-testid="empty-cart">
          <ShoppingBag className="mx-auto h-20 w-20 text-muted-foreground mb-6" />
          <h1 className="text-3xl md:text-4xl font-bold mb-3">Your Cart is Empty</h1>
          <p className="text-muted-foreground mb-8 text-lg">Add some products to get started</p>
          <Link href="/products"><Button size="lg">Browse Products</Button></Link>
        </div>
      </div>
    );
  }

  const items = cart?.items ?? [];
  const totals = summary?.totals;
  const checkoutEnabled = !mutationDisabled && !pendingMergeBlocksCheckout && Boolean(summary?.totals) && summary?.checkoutEligible === true;
  const summaryIssues = (summary?.issues ?? []).filter((issue) => {
    if (issue.productId === null) return true;
    const item = items.find((cartItem) => cartItem.product.id === issue.productId);
    return item === undefined || !item.issues.includes(issue.code as CartItem["issues"][number]);
  });

  return (
    <div className="container mx-auto px-4 sm:px-6 lg:px-8 py-8 md:py-12">
      <h1 className="text-4xl md:text-5xl font-bold mb-8 md:mb-10" data-testid="cart-title">Shopping Cart</h1>
      {pendingMergePanel}

      {!cartAvailable && (
        <div className="mb-6 rounded-md border border-destructive p-4 text-sm" data-testid="cart-unavailable">
          <p className="text-destructive">The latest cart state could not be confirmed. Changes are disabled.</p>
          <Button variant="outline" className="mt-3" onClick={() => void refreshCart()} disabled={isLoading} data-testid="refresh-cart">Refresh Cart</Button>
        </div>
      )}
      {Boolean(cartError) && <p className="mb-4 text-sm text-destructive" data-testid="cart-error">Unable to load the cart.</p>}
      {Boolean(mutationError) && <p className="mb-4 text-sm text-destructive" data-testid="cart-mutation-error">Unable to update the cart.</p>}
      {lastConflict && <p className="mb-4 text-sm text-destructive" data-testid="cart-conflict-error">The cart changed elsewhere. Refresh the cart before trying again.</p>}

      <div className="grid gap-8 lg:grid-cols-3">
        <div className="lg:col-span-2 space-y-4 md:space-y-6">
          {items.map((item) => {
            const hasAvailabilityIssue = itemHasAvailabilityIssue(item);
            const canIncrease = !hasAvailabilityIssue && item.quantity < Math.min(MAX_CART_QUANTITY, item.availableQuantity);
            return (
              <Card key={item.product.id} data-testid={`cart-item-${item.product.id}`}>
                <CardContent className="p-6 md:p-8">
                  <div className="flex gap-4">
                    <div className="relative h-24 w-24 overflow-hidden rounded-lg border flex-shrink-0">
                      <Image src={item.product.imageUrl} alt={item.product.name} fill className="object-cover" />
                    </div>
                    <div className="flex-1 min-w-0">
                      <h3 className="font-semibold mb-1" data-testid={`cart-item-name-${item.product.id}`}>{item.product.name}</h3>
                      <p className="text-sm text-muted-foreground mb-2">{item.product.category.name}</p>
                      <p className="font-bold" data-testid={`cart-item-price-${item.product.id}`}>{formatMoney(item.priceMinor, item.currency)}</p>
                      {item.issues.length > 0 && <p className="text-sm text-destructive mt-2" data-testid={`cart-item-issues-${item.product.id}`}>{item.issues.join(", ")}</p>}
                    </div>
                    <div className="flex flex-col items-end justify-between">
                      <Button variant="ghost" size="icon" onClick={() => void removeFromCart(item.product.id)} disabled={mutationDisabled} data-testid={`remove-item-${item.product.id}`}><Trash2 className="h-4 w-4" /></Button>
                      <div className="flex items-center gap-2">
                        <Button variant="outline" size="icon" className="h-8 w-8" onClick={() => void updateQuantity(item.product.id, item.quantity - 1)} disabled={mutationDisabled || item.quantity <= 0} data-testid={`decrease-quantity-${item.product.id}`}><Minus className="h-3 w-3" /></Button>
                        <Input type="number" min="0" max={hasAvailabilityIssue ? MAX_CART_QUANTITY : Math.min(MAX_CART_QUANTITY, item.availableQuantity)} value={item.quantity} onChange={(event) => {
                          if (event.target.value === "") return;
                          const requestedQuantity = Number(event.target.value);
                          if (!Number.isInteger(requestedQuantity) || requestedQuantity < 0) return;
                          const maxQuantity = hasAvailabilityIssue ? MAX_CART_QUANTITY : Math.min(MAX_CART_QUANTITY, item.availableQuantity);
                          void updateQuantity(item.product.id, Math.min(requestedQuantity, maxQuantity));
                        }} disabled={mutationDisabled} className="w-16 text-center h-8" data-testid={`quantity-input-${item.product.id}`} />
                        <Button variant="outline" size="icon" className="h-8 w-8" onClick={() => void updateQuantity(item.product.id, item.quantity + 1)} disabled={mutationDisabled || !canIncrease} data-testid={`increase-quantity-${item.product.id}`}><Plus className="h-3 w-3" /></Button>
                      </div>
                      <p className="font-bold" data-testid={`item-subtotal-${item.product.id}`}>{formatMoney(item.lineTotal, item.currency)}</p>
                    </div>
                  </div>
                </CardContent>
              </Card>
            );
          })}
        </div>

        <div className="lg:col-span-1">
          <Card className="sticky top-24">
            <CardContent className="p-6">
              <h2 className="text-xl font-bold mb-4">Order Summary</h2>
              {summaryLoading ? (
                <p className="text-sm text-muted-foreground" role="status" data-testid="summary-loading">Loading cart summary...</p>
              ) : summaryError || !summary ? (
                <p className="text-sm text-destructive" data-testid="summary-unavailable">Cart summary unavailable.</p>
              ) : totals ? (
                <div className="space-y-2 mb-4">
                  <div className="flex justify-between text-sm"><span className="text-muted-foreground">Subtotal</span><span data-testid="subtotal">{formatMoney(totals.subtotalMinor, totals.currency)}</span></div>
                  <div className="flex justify-between text-sm"><span className="text-muted-foreground">Shipping</span><span data-testid="shipping">{formatMoney(totals.shippingMinor, totals.currency)}</span></div>
                  <div className="flex justify-between text-sm"><span className="text-muted-foreground">Tax</span><span data-testid="tax">{formatMoney(totals.taxMinor, totals.currency)}</span></div>
                  <div className="border-t pt-4 flex justify-between text-lg font-bold"><span>Total</span><span data-testid="total">{formatMoney(totals.totalMinor, totals.currency)}</span></div>
                </div>
              ) : <p className="text-sm text-destructive" data-testid="summary-unavailable">Cart totals unavailable.</p>}

              {summaryIssues.length > 0 && (
                <div className="mb-4 space-y-1 text-sm text-destructive" data-testid="summary-issues">
                  {summaryIssues.map((issue) => (
                    <p key={`${issue.code}-${issue.productId ?? "cart"}`} data-testid={`summary-issue-${issue.code}-${issue.productId ?? "cart"}`}>
                      {issue.productId === null ? "Cart: " : `Product ${issue.productId}: `}{summaryIssueMessage(issue.code)}
                    </p>
                  ))}
                </div>
              )}

              {checkoutEnabled ? (
                <Link href="/checkout" className="block">
                  <Button size="lg" className="w-full" data-testid="checkout-button">Proceed to Checkout</Button>
                </Link>
              ) : (
                <Button size="lg" className="w-full" disabled data-testid="checkout-button">Proceed to Checkout</Button>
              )}
              <Button variant="outline" className="w-full mt-3" onClick={() => void clearCart()} disabled={mutationDisabled} data-testid="clear-cart">Clear Cart</Button>
              <Link href="/products" className="block mt-3"><Button variant="outline" className="w-full">Continue Shopping</Button></Link>
            </CardContent>
          </Card>
        </div>
      </div>
    </div>
  );
}
