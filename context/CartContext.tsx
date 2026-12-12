"use client";

import React, { createContext, useCallback, useContext, useEffect, useRef, useState } from "react";
import { apiClient } from "@/lib/api-client/client";
import { NetworkError, RequestAbortedError, RestApiError } from "@/lib/api-client/errors";

type CartItemIssue =
  | "PRODUCT_ARCHIVED"
  | "CATEGORY_ARCHIVED"
  | "STOCK_INSUFFICIENT"
  | "MONEY_LIMIT_EXCEEDED";

export interface CartItem {
  product: {
    id: string;
    name: string;
    imageUrl: string;
    archived: boolean;
    category: {
      id: string;
      name: string;
      archived: boolean;
    };
  };
  quantity: number;
  priceMinor: number;
  currency: "USD";
  availableQuantity: number;
  lineTotal: number | null;
  issues: CartItemIssue[];
}

export interface Cart {
  id: string | null;
  version: number;
  items: CartItem[];
  updatedAt: string | null;
}

export interface CartTotals {
  subtotalMinor: number;
  taxRateBps: 1000;
  taxMinor: number;
  shippingMinor: 0;
  totalMinor: number;
  currency: "USD";
}

export type CartSummaryIssueCode = CartItemIssue | "CART_EMPTY";

export interface CartSummaryIssue {
  code: CartSummaryIssueCode;
  productId: string | null;
}

export interface CartSummary {
  totals: CartTotals | null;
  checkoutEligible: boolean;
  issues: CartSummaryIssue[];
  summaryToken: string | null;
  expiresAt: string | null;
}

type CartError = RestApiError | NetworkError | RequestAbortedError | Error;

export interface CartConflict {
  error: RestApiError;
  versions: unknown;
}

export type CartMutationResult =
  | {
      ok: true;
      cart: Cart;
      summary?: CartSummary;
      summaryError?: CartError;
    }
  | {
      ok: false;
      error: CartError;
      conflict?: CartConflict;
    };

interface CartContextType {
  cart: Cart | undefined;
  summary: CartSummary | undefined;
  isLoading: boolean;
  isMutating: boolean;
  cartAvailable: boolean;
  cartError: unknown;
  summaryError: unknown;
  mutationError: unknown;
  lastConflict: CartConflict | undefined;
  totalItems: number | undefined;
  refreshCart: () => Promise<Cart | undefined>;
  addToCart: (productId: string, quantity?: number) => Promise<CartMutationResult>;
  updateQuantity: (productId: string, quantity: number) => Promise<CartMutationResult>;
  removeFromCart: (productId: string) => Promise<CartMutationResult>;
  clearCart: () => Promise<CartMutationResult>;
}

const CartContext = createContext<CartContextType | undefined>(undefined);

export function CartProvider({ children }: { children: React.ReactNode }) {
  const [cart, setCart] = useState<Cart>();
  const [summary, setSummary] = useState<CartSummary>();
  const [isLoading, setIsLoading] = useState(true);
  const [isMutating, setIsMutating] = useState(false);
  const [cartAvailable, setCartAvailable] = useState(false);
  const [cartError, setCartError] = useState<unknown>();
  const [summaryError, setSummaryError] = useState<unknown>();
  const [mutationError, setMutationError] = useState<unknown>();
  const [lastConflict, setLastConflict] = useState<CartConflict>();

  const cartRef = useRef<Cart | undefined>(undefined);
  const cartAvailableRef = useRef(false);
  const mutationInFlightRef = useRef(false);
  const readControllerRef = useRef<AbortController | undefined>(undefined);
  const summaryControllerRef = useRef<AbortController | undefined>(undefined);
  const readSequenceRef = useRef(0);
  const mountedRef = useRef(false);

  const abortRead = useCallback(() => {
    readControllerRef.current?.abort();
    summaryControllerRef.current?.abort();
    readSequenceRef.current += 1;
    if (mountedRef.current) setIsLoading(false);
  }, []);

  const fetchSummary = useCallback(async (): Promise<{
    summary?: CartSummary;
    error?: CartError;
  }> => {
    summaryControllerRef.current?.abort();
    const controller = new AbortController();
    summaryControllerRef.current = controller;
    setSummaryError(undefined);

    try {
      const nextSummary = await apiClient.request<CartSummary>("/cart/summary", {
        signal: controller.signal,
      });
      if (controller.signal.aborted || !mountedRef.current) return {};
      setSummary(nextSummary);
      return { summary: nextSummary };
    } catch (error) {
      if (controller.signal.aborted || !mountedRef.current || error instanceof RequestAbortedError) return {};
      const summaryError = error instanceof Error ? error : new Error("Unable to load cart summary.");
      setSummary(undefined);
      setSummaryError(summaryError);
      return { error: summaryError };
    }
  }, []);

  const loadCart = useCallback(async (allowDuringMutation: boolean): Promise<Cart | undefined> => {
    if (!mountedRef.current) return undefined;
    if (!allowDuringMutation && mutationInFlightRef.current) return undefined;

    abortRead();
    const controller = new AbortController();
    const sequence = readSequenceRef.current + 1;
    readSequenceRef.current = sequence;
    readControllerRef.current = controller;
    setIsLoading(true);
    setCartError(undefined);
    cartAvailableRef.current = false;
    setCartAvailable(false);
    setSummary(undefined);
    setSummaryError(undefined);

    try {
      const nextCart = await apiClient.request<Cart>("/cart", {
        signal: controller.signal,
      });
      if (
        controller.signal.aborted ||
        sequence !== readSequenceRef.current ||
        !mountedRef.current
      ) return undefined;

      cartRef.current = nextCart;
      setCart(nextCart);
      await fetchSummary();
      if (
        controller.signal.aborted ||
        sequence !== readSequenceRef.current ||
        !mountedRef.current
      ) return undefined;

      cartAvailableRef.current = true;
      setCartAvailable(true);
      return nextCart;
    } catch (error) {
      if (
        controller.signal.aborted ||
        sequence !== readSequenceRef.current ||
        !mountedRef.current ||
        error instanceof RequestAbortedError
      ) return undefined;

      cartAvailableRef.current = false;
      setCartAvailable(false);
      setCartError(error instanceof Error ? error : new Error("Unable to load cart."));
      return undefined;
    } finally {
      if (
        mountedRef.current &&
        !controller.signal.aborted &&
        sequence === readSequenceRef.current
      ) {
        setIsLoading(false);
      }
    }
  }, [abortRead, fetchSummary]);

  const refreshCart = useCallback(() => loadCart(false), [loadCart]);

  const mutate = useCallback(async (
    operation: (currentCart: Cart) => Promise<Cart>,
  ): Promise<CartMutationResult> => {
    const currentCart = cartRef.current;
    if (currentCart === undefined || !cartAvailableRef.current) {
      const error = new Error("The cart is not currently available.");
      if (mountedRef.current) setMutationError(error);
      return { ok: false, error };
    }

    if (mutationInFlightRef.current) {
      const error = new Error("A cart mutation is already in progress.");
      if (mountedRef.current) setMutationError(error);
      return { ok: false, error };
    }

    mutationInFlightRef.current = true;
    abortRead();
    if (mountedRef.current) {
      setIsMutating(true);
      setMutationError(undefined);
    }

    try {
      const nextCart = await operation(currentCart);
      if (!mountedRef.current) return { ok: true, cart: nextCart };

      cartRef.current = nextCart;
      setCart(nextCart);
      cartAvailableRef.current = true;
      setCartAvailable(true);
      setSummary(undefined);
      setLastConflict(undefined);

      const summaryResult = await fetchSummary();
      if (summaryResult.error !== undefined) {
        return {
          ok: true,
          cart: nextCart,
          summaryError: summaryResult.error,
        };
      }

      return { ok: true, cart: nextCart, summary: summaryResult.summary };
    } catch (error) {
      const mutationFailure = error instanceof Error ? error : new Error("Cart mutation failed.");
      if (error instanceof RestApiError && error.problem?.code === "REVISION_CONFLICT") {
        const conflict: CartConflict = {
          error,
          versions: error.problem.versions,
        };
        if (mountedRef.current) {
          cartAvailableRef.current = false;
          setCartAvailable(false);
          setLastConflict(conflict);
          setMutationError(error);
          await loadCart(true);
        }
        return { ok: false, error, conflict };
      }

      if (mountedRef.current) {
        setMutationError(mutationFailure);
        if (error instanceof NetworkError || error instanceof RequestAbortedError) {
          cartAvailableRef.current = false;
          setCartAvailable(false);
          await loadCart(true);
        }
      }
      return { ok: false, error: mutationFailure };
    } finally {
      mutationInFlightRef.current = false;
      if (mountedRef.current) setIsMutating(false);
    }
  }, [abortRead, fetchSummary, loadCart]);

  const addToCart = useCallback((productId: string, quantity = 1) => {
    return mutate((currentCart) => apiClient.request<Cart>("/cart/items", {
      method: "POST",
      body: { productId, quantity, expectedVersion: currentCart.version },
    }));
  }, [mutate]);

  const updateQuantity = useCallback((productId: string, quantity: number) => {
    return mutate((currentCart) => apiClient.request<Cart>(
      `/cart/items/${encodeURIComponent(productId)}`,
      {
        method: "PATCH",
        body: { quantity, expectedVersion: currentCart.version },
      },
    ));
  }, [mutate]);

  const removeFromCart = useCallback((productId: string) => {
    return mutate((currentCart) => apiClient.request<Cart>(
      `/cart/items/${encodeURIComponent(productId)}`,
      {
        method: "DELETE",
        query: { expectedVersion: currentCart.version },
      },
    ));
  }, [mutate]);

  const clearCart = useCallback(() => {
    return mutate((currentCart) => apiClient.request<Cart>("/cart/items", {
      method: "DELETE",
      query: { expectedVersion: currentCart.version },
    }));
  }, [mutate]);

  useEffect(() => {
    mountedRef.current = true;
    void refreshCart();

    return () => {
      mountedRef.current = false;
      abortRead();
    };
  }, [abortRead, refreshCart]);

  const totalItems = cart === undefined
    ? undefined
    : cart.items.reduce((total, item) => total + item.quantity, 0);

  return (
    <CartContext.Provider
      value={{
        cart,
        summary,
        isLoading,
        isMutating,
        cartAvailable,
        cartError,
        summaryError,
        mutationError,
        lastConflict,
        totalItems,
        refreshCart,
        addToCart,
        updateQuantity,
        removeFromCart,
        clearCart,
      }}
    >
      {children}
    </CartContext.Provider>
  );
}

export function useCart() {
  const context = useContext(CartContext);
  if (context === undefined) {
    throw new Error("useCart must be used within a CartProvider");
  }
  return context;
}
