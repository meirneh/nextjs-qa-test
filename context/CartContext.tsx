"use client";

import React, { createContext, useCallback, useContext, useEffect, useRef, useState } from "react";
import { useAuth } from "@/context/AuthContext";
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

export interface CartMergeConflict {
  productId: string;
  sourceQuantity: number;
  targetQuantity: number;
  combinedQuantity: number;
  maximumQuantity: 100;
}

export type PendingCartMerge =
  | {
      status: "NONE";
      source: null;
      target: Cart;
      conflicts: [];
    }
  | {
      status: "PENDING";
      source: Cart;
      target: Cart;
      conflicts: CartMergeConflict[];
    };

export type PendingMergeStatus = "NOT_APPLICABLE" | "INITIALIZING" | "SYNCHRONIZING" | "NONE" | "PENDING" | "UNAVAILABLE";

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
  summaryLoading: boolean;
  pendingMerge: PendingCartMerge | undefined;
  pendingMergeStatus: PendingMergeStatus;
  pendingMergeLoading: boolean;
  pendingMergeError: unknown;
  pendingMergeMutating: boolean;
  cartError: unknown;
  summaryError: unknown;
  mutationError: unknown;
  lastConflict: CartConflict | undefined;
  totalItems: number | undefined;
  refreshCart: () => Promise<Cart | undefined>;
  refreshPendingMerge: () => Promise<PendingCartMerge | undefined>;
  addToCart: (productId: string, quantity?: number) => Promise<CartMutationResult>;
  updateQuantity: (productId: string, quantity: number) => Promise<CartMutationResult>;
  removeFromCart: (productId: string) => Promise<CartMutationResult>;
  clearCart: () => Promise<CartMutationResult>;
  updatePendingMergeQuantity: (productId: string, quantity: number) => Promise<boolean>;
  removePendingMergeItem: (productId: string) => Promise<boolean>;
  clearPendingMerge: () => Promise<boolean>;
  retryPendingMerge: () => Promise<boolean>;
}

const CartContext = createContext<CartContextType | undefined>(undefined);

export function CartProvider({ children }: { children: React.ReactNode }) {
  const {
    status: authStatus,
    user,
    identityRevision,
    recoveryPending,
    recoveryError,
    recoverSession,
  } = useAuth();
  const actorKey = authStatus === "AUTHENTICATED"
    ? `${identityRevision}:account:${user?.id ?? "unknown"}`
    : authStatus === "GUEST"
      ? `${identityRevision}:guest`
      : undefined;
  const actorIsBlocked = recoveryPending || recoveryError !== undefined;
  const effectiveActorKey = actorIsBlocked ? undefined : actorKey;
  const [cart, setCart] = useState<Cart>();
  const [summary, setSummary] = useState<CartSummary>();
  const [isLoading, setIsLoading] = useState(true);
  const [isMutating, setIsMutating] = useState(false);
  const [cartAvailable, setCartAvailable] = useState(false);
  const [summaryLoading, setSummaryLoading] = useState(false);
  const [pendingMerge, setPendingMerge] = useState<PendingCartMerge>();
  const [pendingMergeStatus, setPendingMergeStatus] = useState<PendingMergeStatus>("INITIALIZING");
  const [pendingMergeLoading, setPendingMergeLoading] = useState(false);
  const [pendingMergeError, setPendingMergeError] = useState<unknown>();
  const [pendingMergeMutating, setPendingMergeMutating] = useState(false);
  const [cartError, setCartError] = useState<unknown>();
  const [summaryError, setSummaryError] = useState<unknown>();
  const [mutationError, setMutationError] = useState<unknown>();
  const [lastConflict, setLastConflict] = useState<CartConflict>();

  const cartRef = useRef<Cart | undefined>(undefined);
  const cartAvailableRef = useRef(false);
  const mutationInFlightRef = useRef(false);
  const readControllerRef = useRef<AbortController | undefined>(undefined);
  const summaryControllerRef = useRef<AbortController | undefined>(undefined);
  const pendingMergeControllerRef = useRef<AbortController | undefined>(undefined);
  const readSequenceRef = useRef(0);
  const pendingMergeSequenceRef = useRef(0);
  const mountedRef = useRef(false);
  const loadActorKeyRef = useRef<string | undefined>(undefined);
  const mutationGenerationRef = useRef<string | undefined>(undefined);
  const actorKeyRef = useRef<string | undefined>(effectiveActorKey);
  const dataActorKeyRef = useRef<string | undefined>(undefined);
  const dataSummaryActorKeyRef = useRef<string | undefined>(undefined);
  const cartErrorActorKeyRef = useRef<string | undefined>(undefined);
  const pendingMergeDataActorKeyRef = useRef<string | undefined>(undefined);
  const pendingMergeStatusActorKeyRef = useRef<string | undefined>(undefined);
  const pendingMergeLoadingActorKeyRef = useRef<string | undefined>(undefined);
  const pendingMergeErrorActorKeyRef = useRef<string | undefined>(undefined);
  const pendingMergeMutationActorKeyRef = useRef<string | undefined>(undefined);
  actorKeyRef.current = effectiveActorKey;

  const abortRead = useCallback(() => {
    readControllerRef.current?.abort();
    summaryControllerRef.current?.abort();
    readSequenceRef.current += 1;
    if (mountedRef.current) {
      setIsLoading(false);
      setSummaryLoading(false);
    }
  }, []);

  const abortPendingMergeRead = useCallback(() => {
    pendingMergeControllerRef.current?.abort();
    pendingMergeSequenceRef.current += 1;
    pendingMergeLoadingActorKeyRef.current = undefined;
    if (mountedRef.current) setPendingMergeLoading(false);
  }, []);

  const loadPendingMerge = useCallback(async (applyState = true): Promise<PendingCartMerge | undefined> => {
    const expectedActorKey = actorKeyRef.current;
    if (authStatus !== "AUTHENTICATED" || expectedActorKey === undefined) return undefined;

    abortPendingMergeRead();
    const controller = new AbortController();
    const sequence = pendingMergeSequenceRef.current + 1;
    pendingMergeSequenceRef.current = sequence;
    pendingMergeControllerRef.current = controller;
    pendingMergeLoadingActorKeyRef.current = expectedActorKey;
    pendingMergeStatusActorKeyRef.current = expectedActorKey;
    setPendingMergeLoading(true);
    if (applyState) {
      setPendingMergeStatus("INITIALIZING");
      setPendingMergeError(undefined);
      pendingMergeErrorActorKeyRef.current = undefined;
    }

    try {
      const result = await apiClient.request<PendingCartMerge>("/cart/merge", {
        signal: controller.signal,
      });
      if (
        controller.signal.aborted ||
        sequence !== pendingMergeSequenceRef.current ||
        actorKeyRef.current !== expectedActorKey ||
        !mountedRef.current
      ) return undefined;

      if (applyState) {
        setPendingMerge(result);
        pendingMergeDataActorKeyRef.current = expectedActorKey;
        setPendingMergeStatus(result.status);
      }
      return result;
    } catch (error) {
      if (
        controller.signal.aborted ||
        sequence !== pendingMergeSequenceRef.current ||
        actorKeyRef.current !== expectedActorKey ||
        !mountedRef.current ||
        error instanceof RequestAbortedError
      ) return undefined;

      const pendingMergeError = error instanceof Error ? error : new Error("Unable to load pending cart merge.");
      if (error instanceof RestApiError && error.status === 401 && authStatus === "AUTHENTICATED") {
        void recoverSession();
      }
      if (applyState) {
        setPendingMerge(undefined);
        pendingMergeDataActorKeyRef.current = undefined;
        setPendingMergeStatus("UNAVAILABLE");
        pendingMergeErrorActorKeyRef.current = expectedActorKey;
        setPendingMergeError(pendingMergeError);
      }
      return undefined;
    } finally {
      if (
        pendingMergeControllerRef.current === controller &&
        sequence === pendingMergeSequenceRef.current &&
        actorKeyRef.current === expectedActorKey &&
        mountedRef.current &&
        !controller.signal.aborted
      ) {
        pendingMergeControllerRef.current = undefined;
        pendingMergeLoadingActorKeyRef.current = undefined;
        setPendingMergeLoading(false);
      }
    }
  }, [abortPendingMergeRead, authStatus, recoverSession]);

  const fetchSummary = useCallback(async (): Promise<{
    summary?: CartSummary;
    error?: CartError;
  }> => {
    const expectedActorKey = actorKeyRef.current;
    if (expectedActorKey === undefined) return {};
    summaryControllerRef.current?.abort();
    const controller = new AbortController();
    summaryControllerRef.current = controller;
    setSummaryLoading(true);
    setSummaryError(undefined);

    try {
      const nextSummary = await apiClient.request<CartSummary>("/cart/summary", {
        signal: controller.signal,
      });
      if (controller.signal.aborted || actorKeyRef.current !== expectedActorKey || !mountedRef.current) return {};
      dataSummaryActorKeyRef.current = expectedActorKey;
      setSummary(nextSummary);
      return { summary: nextSummary };
    } catch (error) {
      if (controller.signal.aborted || actorKeyRef.current !== expectedActorKey || !mountedRef.current || error instanceof RequestAbortedError) return {};
      const summaryError = error instanceof Error ? error : new Error("Unable to load cart summary.");
      if (error instanceof RestApiError && error.status === 401 && authStatus === "AUTHENTICATED") {
        void recoverSession();
      }
      setSummary(undefined);
      setSummaryError(summaryError);
      return { error: summaryError };
    } finally {
      if (
        summaryControllerRef.current === controller &&
        actorKeyRef.current === expectedActorKey &&
        mountedRef.current &&
        !controller.signal.aborted
      ) {
        setSummaryLoading(false);
      }
    }
  }, [authStatus, recoverSession]);

  const loadCart = useCallback(async (allowDuringMutation: boolean): Promise<Cart | undefined> => {
    if (!mountedRef.current) return undefined;
    const expectedActorKey = actorKeyRef.current;
    if (expectedActorKey === undefined) return undefined;
    if (!allowDuringMutation && mutationInFlightRef.current) return undefined;

    abortRead();
    const controller = new AbortController();
    const sequence = readSequenceRef.current + 1;
    readSequenceRef.current = sequence;
    readControllerRef.current = controller;
    loadActorKeyRef.current = expectedActorKey;
    setIsLoading(true);
    setCartError(undefined);
    cartErrorActorKeyRef.current = undefined;
    cartAvailableRef.current = false;
    setCartAvailable(false);
    setSummary(undefined);
    setSummaryError(undefined);
    dataSummaryActorKeyRef.current = undefined;

    try {
      const nextCart = await apiClient.request<Cart>("/cart", {
        signal: controller.signal,
      });
      if (
        controller.signal.aborted ||
        sequence !== readSequenceRef.current ||
        actorKeyRef.current !== expectedActorKey ||
        !mountedRef.current
      ) return undefined;

      cartRef.current = nextCart;
      dataActorKeyRef.current = expectedActorKey;
      setCart(nextCart);
      cartAvailableRef.current = true;
      setCartAvailable(true);
      setIsLoading(false);
      await fetchSummary();
      if (
        controller.signal.aborted ||
        sequence !== readSequenceRef.current ||
        actorKeyRef.current !== expectedActorKey ||
        !mountedRef.current
      ) return undefined;

      return nextCart;
    } catch (error) {
      if (
        controller.signal.aborted ||
        sequence !== readSequenceRef.current ||
        actorKeyRef.current !== expectedActorKey ||
        !mountedRef.current ||
        error instanceof RequestAbortedError
      ) return undefined;

      cartAvailableRef.current = false;
      setCartAvailable(false);
      setSummaryLoading(false);
      dataSummaryActorKeyRef.current = undefined;
      if (error instanceof RestApiError && error.status === 401 && authStatus === "AUTHENTICATED") {
        void recoverSession();
      }
      cartErrorActorKeyRef.current = expectedActorKey;
      setCartError(error instanceof Error ? error : new Error("Unable to load cart."));
      return undefined;
    } finally {
      if (
        mountedRef.current &&
        !controller.signal.aborted &&
        sequence === readSequenceRef.current &&
        actorKeyRef.current === expectedActorKey
      ) {
        loadActorKeyRef.current = undefined;
        setIsLoading(false);
      }
    }
  }, [abortRead, authStatus, fetchSummary, recoverSession]);

  const refreshCart = useCallback(() => loadCart(false), [loadCart]);

  type PendingMergeOperationResult = PendingCartMerge | { status: "MERGED" | "NO_PENDING_SOURCE"; cart: Cart };
  const mutatePendingMerge = useCallback(async (
    operation: (merge: Extract<PendingCartMerge, { status: "PENDING" }>) => Promise<PendingMergeOperationResult>,
  ): Promise<boolean> => {
    const expectedActorKey = actorKeyRef.current;
    const currentMerge = pendingMergeDataActorKeyRef.current === expectedActorKey ? pendingMerge : undefined;
    if (
      authStatus !== "AUTHENTICATED" ||
      expectedActorKey === undefined ||
      currentMerge?.status !== "PENDING" ||
      pendingMergeMutating ||
      mutationInFlightRef.current ||
      pendingMergeMutationActorKeyRef.current !== undefined
    ) return false;

    pendingMergeMutationActorKeyRef.current = expectedActorKey;
    setPendingMergeMutating(true);
    setPendingMergeError(undefined);
    try {
      const result = await operation(currentMerge);
      if (!mountedRef.current || actorKeyRef.current !== expectedActorKey) return false;

      if (result.status === "PENDING") {
        setPendingMerge(result);
        pendingMergeDataActorKeyRef.current = expectedActorKey;
        pendingMergeStatusActorKeyRef.current = expectedActorKey;
        setPendingMergeStatus("PENDING");
      } else if (result.status === "NONE") {
        setPendingMerge(result);
        pendingMergeDataActorKeyRef.current = expectedActorKey;
        pendingMergeStatusActorKeyRef.current = expectedActorKey;
        setPendingMergeStatus("NONE");
      } else {
        setPendingMerge(undefined);
        pendingMergeDataActorKeyRef.current = undefined;
        pendingMergeStatusActorKeyRef.current = expectedActorKey;
        setPendingMergeStatus("SYNCHRONIZING");
        const refreshedCart = await refreshCart();
        if (
          !mountedRef.current
          || actorKeyRef.current !== expectedActorKey
          || refreshedCart === undefined
          || dataSummaryActorKeyRef.current !== expectedActorKey
        ) {
          if (mountedRef.current && actorKeyRef.current === expectedActorKey) {
            pendingMergeErrorActorKeyRef.current = expectedActorKey;
            setPendingMergeStatus("UNAVAILABLE");
            setPendingMergeError(new Error("Unable to confirm the cart after merge recovery."));
          }
          return false;
        }
        setPendingMerge({ status: "NONE", source: null, target: refreshedCart, conflicts: [] });
        pendingMergeDataActorKeyRef.current = expectedActorKey;
        setPendingMergeStatus("NONE");
      }
      pendingMergeErrorActorKeyRef.current = undefined;
      setPendingMergeError(undefined);
      return true;
    } catch (error) {
      if (!mountedRef.current || actorKeyRef.current !== expectedActorKey) return false;
      const mutationError = error instanceof Error ? error : new Error("Unable to recover the pending cart merge.");
      if (error instanceof RestApiError && error.status === 401) {
        pendingMergeDataActorKeyRef.current = undefined;
        pendingMergeStatusActorKeyRef.current = expectedActorKey;
        pendingMergeErrorActorKeyRef.current = expectedActorKey;
        setPendingMerge(undefined);
        setPendingMergeStatus("UNAVAILABLE");
        setPendingMergeError(mutationError);
        void recoverSession();
      } else if (error instanceof RestApiError && error.problem?.code === "REVISION_CONFLICT") {
        await loadPendingMerge();
        if (mountedRef.current && actorKeyRef.current === expectedActorKey) {
          pendingMergeErrorActorKeyRef.current = expectedActorKey;
          setPendingMergeError(mutationError);
        }
      } else if (
        error instanceof NetworkError
        || error instanceof RequestAbortedError
        || !(error instanceof RestApiError)
        || (error instanceof RestApiError && error.status >= 500 && error.status <= 599)
      ) {
        pendingMergeDataActorKeyRef.current = undefined;
        pendingMergeStatusActorKeyRef.current = expectedActorKey;
        pendingMergeErrorActorKeyRef.current = expectedActorKey;
        setPendingMerge(undefined);
        setPendingMergeStatus("SYNCHRONIZING");
        setPendingMergeError(mutationError);
        const [recoveredMerge, refreshedCart] = await Promise.all([
          loadPendingMerge(false),
          refreshCart(),
        ]);
        if (!mountedRef.current || actorKeyRef.current !== expectedActorKey) return false;
        if (recoveredMerge === undefined || refreshedCart === undefined || dataSummaryActorKeyRef.current !== expectedActorKey) {
          setPendingMergeStatus("UNAVAILABLE");
          setPendingMergeError(new Error("Unable to confirm the cart after the uncertain merge operation."));
          return false;
        }
        if (recoveredMerge.status === "PENDING") {
          setPendingMerge(recoveredMerge);
          pendingMergeDataActorKeyRef.current = expectedActorKey;
          setPendingMergeStatus("PENDING");
        } else {
          setPendingMerge({ status: "NONE", source: null, target: refreshedCart, conflicts: [] });
          pendingMergeDataActorKeyRef.current = expectedActorKey;
          setPendingMergeStatus("NONE");
        }
        pendingMergeErrorActorKeyRef.current = undefined;
        setPendingMergeError(undefined);
      } else {
        pendingMergeErrorActorKeyRef.current = expectedActorKey;
        setPendingMergeError(mutationError);
      }
      return false;
    } finally {
      if (pendingMergeMutationActorKeyRef.current === expectedActorKey) {
        pendingMergeMutationActorKeyRef.current = undefined;
        if (mountedRef.current && actorKeyRef.current === expectedActorKey) setPendingMergeMutating(false);
      }
    }
  }, [authStatus, loadPendingMerge, pendingMerge, pendingMergeMutating, recoverSession, refreshCart]);

  const updatePendingMergeQuantity = useCallback((productId: string, quantity: number) => {
    const currentMerge = pendingMergeDataActorKeyRef.current === actorKeyRef.current ? pendingMerge : undefined;
    const item = currentMerge?.status === "PENDING"
      ? currentMerge.source.items.find((entry) => entry.product.id === productId)
      : undefined;
    if (item === undefined || quantity < 0 || quantity >= item.quantity) return Promise.resolve(false);
    return mutatePendingMerge((merge) => apiClient.request<PendingCartMerge>(
      `/cart/merge/items/${encodeURIComponent(productId)}`,
      {
        method: "PATCH",
        body: { quantity, expectedVersion: merge.source.version },
      },
    ));
  }, [mutatePendingMerge, pendingMerge]);

  const removePendingMergeItem = useCallback((productId: string) => (
    mutatePendingMerge((merge) => apiClient.request<PendingCartMerge>(
      `/cart/merge/items/${encodeURIComponent(productId)}`,
      {
        method: "DELETE",
        query: { expectedVersion: merge.source.version },
      },
    ))
  ), [mutatePendingMerge]);

  const clearPendingMerge = useCallback(() => (
    mutatePendingMerge((merge) => apiClient.request<PendingCartMerge>("/cart/merge/items", {
      method: "DELETE",
      query: { expectedVersion: merge.source.version },
    }))
  ), [mutatePendingMerge]);

  const retryPendingMerge = useCallback(() => (
    mutatePendingMerge((merge) => apiClient.request<{ status: "MERGED" | "NO_PENDING_SOURCE"; cart: Cart }>("/cart/merge", {
      method: "POST",
      body: {
        expectedSourceVersion: merge.source.version,
        expectedTargetVersion: merge.target.version,
      },
    }))
  ), [mutatePendingMerge]);

  const mutate = useCallback(async (
    operation: (currentCart: Cart) => Promise<Cart>,
  ): Promise<CartMutationResult> => {
    if (actorKeyRef.current === undefined) {
      const error = new Error("The authentication state is not currently available.");
      if (mountedRef.current) setMutationError(error);
      return { ok: false, error };
    }
    const expectedActorKey = actorKeyRef.current;
    const currentCart = cartRef.current;
    if (dataActorKeyRef.current !== expectedActorKey || currentCart === undefined || !cartAvailableRef.current) {
      const error = new Error("The cart is not currently available.");
      if (mountedRef.current) setMutationError(error);
      return { ok: false, error };
    }

    if (pendingMergeMutationActorKeyRef.current === expectedActorKey) {
      const error = new Error("A pending cart merge recovery is already in progress.");
      if (mountedRef.current) setMutationError(error);
      return { ok: false, error };
    }

    if (mutationInFlightRef.current && mutationGenerationRef.current !== expectedActorKey) {
      mutationInFlightRef.current = false;
      mutationGenerationRef.current = undefined;
    }
    if (mutationInFlightRef.current) {
      const error = new Error("A cart mutation is already in progress.");
      if (mountedRef.current) setMutationError(error);
      return { ok: false, error };
    }

    mutationInFlightRef.current = true;
    mutationGenerationRef.current = expectedActorKey;
    abortRead();
    if (mountedRef.current) {
      setIsMutating(true);
      setMutationError(undefined);
    }

    try {
      const nextCart = await operation(currentCart);
      if (!mountedRef.current || actorKeyRef.current !== expectedActorKey) {
        return { ok: false, error: new RequestAbortedError() };
      }

      cartRef.current = nextCart;
      dataActorKeyRef.current = expectedActorKey;
      setCart(nextCart);
      cartAvailableRef.current = true;
      setCartAvailable(true);
      setSummary(undefined);
      setLastConflict(undefined);

      const summaryResult = await fetchSummary();
      if (pendingMergeDataActorKeyRef.current === expectedActorKey && pendingMerge?.status === "PENDING") {
        await loadPendingMerge();
      }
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
        if (actorKeyRef.current !== expectedActorKey) return { ok: false, error: mutationFailure };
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
        if (actorKeyRef.current !== expectedActorKey) return { ok: false, error: mutationFailure };
        setMutationError(mutationFailure);
        if (error instanceof RestApiError && error.status === 401 && authStatus === "AUTHENTICATED") {
          void recoverSession();
        }
        if (error instanceof NetworkError || error instanceof RequestAbortedError) {
          cartAvailableRef.current = false;
          setCartAvailable(false);
          await loadCart(true);
        }
      }
      return { ok: false, error: mutationFailure };
    } finally {
      if (mutationGenerationRef.current === expectedActorKey) {
        mutationInFlightRef.current = false;
        mutationGenerationRef.current = undefined;
        if (mountedRef.current && actorKeyRef.current === expectedActorKey) setIsMutating(false);
      }
    }
  }, [abortRead, authStatus, fetchSummary, loadCart, loadPendingMerge, pendingMerge, recoverSession]);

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

    return () => {
      mountedRef.current = false;
      abortRead();
      abortPendingMergeRead();
    };
  }, [abortPendingMergeRead, abortRead, refreshCart]);

  useEffect(() => {
    abortRead();
    abortPendingMergeRead();
    loadActorKeyRef.current = undefined;
    mutationGenerationRef.current = undefined;
    mutationInFlightRef.current = false;
    pendingMergeDataActorKeyRef.current = undefined;
    pendingMergeStatusActorKeyRef.current = undefined;
    pendingMergeLoadingActorKeyRef.current = undefined;
    pendingMergeErrorActorKeyRef.current = undefined;
    pendingMergeMutationActorKeyRef.current = undefined;
    cartRef.current = undefined;
    dataActorKeyRef.current = undefined;
    dataSummaryActorKeyRef.current = undefined;
    cartErrorActorKeyRef.current = undefined;
    cartAvailableRef.current = false;
    setCart(undefined);
    setSummary(undefined);
    setCartAvailable(false);
    setSummaryLoading(false);
    setPendingMerge(undefined);
    setPendingMergeStatus(authStatus === "AUTHENTICATED" ? "INITIALIZING" : "NOT_APPLICABLE");
    setPendingMergeError(undefined);
    setPendingMergeLoading(false);
    setPendingMergeMutating(false);
    setCartError(undefined);
    setSummaryError(undefined);
    setMutationError(undefined);
    setLastConflict(undefined);
    setIsMutating(false);

    if (effectiveActorKey === undefined) {
      setIsLoading(authStatus === "INITIALIZING");
      if (authStatus === "UNAVAILABLE" || actorIsBlocked) {
        setCartError(new Error("The authentication state is unavailable."));
      }
      return;
    }

    void loadPendingMerge();
    void refreshCart();
  }, [abortPendingMergeRead, abortRead, actorIsBlocked, authStatus, effectiveActorKey, loadPendingMerge, refreshCart]);

  const activeCart = dataActorKeyRef.current === effectiveActorKey ? cart : undefined;
  const activeSummary = dataSummaryActorKeyRef.current === effectiveActorKey ? summary : undefined;
  const activeCartAvailable = dataActorKeyRef.current === effectiveActorKey && cartAvailable;
  const activeIsMutating = dataActorKeyRef.current === effectiveActorKey && isMutating;
  const activePendingMerge = pendingMergeDataActorKeyRef.current === effectiveActorKey ? pendingMerge : undefined;
  const activePendingMergeStatus = authStatus !== "AUTHENTICATED"
    ? "NOT_APPLICABLE"
    : pendingMergeStatusActorKeyRef.current === effectiveActorKey ? pendingMergeStatus : "INITIALIZING";
  const activePendingMergeLoading = pendingMergeLoadingActorKeyRef.current === effectiveActorKey && pendingMergeLoading;
  const activePendingMergeError = pendingMergeErrorActorKeyRef.current === effectiveActorKey ? pendingMergeError : undefined;
  const activePendingMergeMutating = pendingMergeMutationActorKeyRef.current === effectiveActorKey && pendingMergeMutating;
  const actorInitializationPending = effectiveActorKey !== undefined
    && dataActorKeyRef.current !== effectiveActorKey
    && loadActorKeyRef.current !== effectiveActorKey
    && cartErrorActorKeyRef.current !== effectiveActorKey;
  const activeIsLoading = isLoading || actorInitializationPending;
  const totalItems = activeCart === undefined
    ? undefined
    : activeCart.items.reduce((total, item) => total + item.quantity, 0);

  return (
    <CartContext.Provider
      value={{
        cart: activeCart,
        summary: activeSummary,
        isLoading: activeIsLoading,
        isMutating: activeIsMutating,
        cartAvailable: activeCartAvailable,
        summaryLoading,
        pendingMerge: activePendingMerge,
        pendingMergeStatus: activePendingMergeStatus,
        pendingMergeLoading: activePendingMergeLoading,
        pendingMergeError: activePendingMergeError,
        pendingMergeMutating: activePendingMergeMutating,
        cartError,
        summaryError,
        mutationError,
        lastConflict,
        totalItems,
        refreshCart,
        refreshPendingMerge: loadPendingMerge,
        addToCart,
        updateQuantity,
        removeFromCart,
        clearCart,
        updatePendingMergeQuantity,
        removePendingMergeItem,
        clearPendingMerge,
        retryPendingMerge,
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
