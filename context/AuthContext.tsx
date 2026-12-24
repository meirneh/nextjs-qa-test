"use client";

import React, { createContext, useCallback, useContext, useEffect, useRef, useState } from "react";
import { apiClient } from "@/lib/api-client/client";
import { RestApiError } from "@/lib/api-client/errors";

export type AuthStatus = "INITIALIZING" | "GUEST" | "AUTHENTICATED" | "UNAVAILABLE";

export interface AuthUser {
  id: string;
  firstName: string;
  lastName: string;
  email: string;
  role: "CUSTOMER" | "ADMIN";
  createdAt: string;
  updatedAt: string;
}

export interface CartMergeResult {
  status: "NOT_NEEDED" | "MERGED" | "PENDING";
  reason: null | "QUANTITY_LIMIT" | "RETRY_REQUIRED";
  conflicts: readonly unknown[];
}

interface LoginResponse {
  user: AuthUser;
  cartMerge: CartMergeResult;
}

interface AuthContextValue {
  status: AuthStatus;
  user: AuthUser | undefined;
  cartMerge: CartMergeResult | undefined;
  identityRevision: number;
  recoveryPending: boolean;
  recoveryError: unknown;
  recoveryCompletedRevision: number;
  login: (email: string, password: string) => Promise<LoginResponse>;
  register: (input: { firstName: string; lastName: string; email: string; password: string }) => Promise<AuthUser>;
  logout: () => Promise<void>;
  refreshIdentity: () => Promise<AuthStatus>;
  recoverSession: () => Promise<boolean>;
  retryRecovery: () => Promise<boolean>;
}

type RecoveryPhase = "IDLE" | "PENDING" | "FAILED";
type AuthOperation = "LOGIN" | "LOGOUT" | "RECOVERY";

const AuthContext = createContext<AuthContextValue | undefined>(undefined);

function isUnauthorized(error: unknown): boolean {
  return error instanceof RestApiError && error.status === 401;
}

function transitionError(): Error {
  return new Error("Another authentication transition is already in progress.");
}

export function AuthProvider({ children }: { children: React.ReactNode }) {
  const [status, setStatus] = useState<AuthStatus>("INITIALIZING");
  const [user, setUser] = useState<AuthUser>();
  const [cartMerge, setCartMerge] = useState<CartMergeResult>();
  const [identityRevision, setIdentityRevision] = useState(0);
  const [recoveryPending, setRecoveryPending] = useState(false);
  const [recoveryError, setRecoveryError] = useState<unknown>();
  const [recoveryCompletedRevision, setRecoveryCompletedRevision] = useState(0);
  const mountedRef = useRef(false);
  const statusRef = useRef<AuthStatus>("INITIALIZING");
  const recoveryPhaseRef = useRef<RecoveryPhase>("IDLE");
  const recoveryPromiseRef = useRef<Promise<boolean> | undefined>(undefined);
  const authOperationRef = useRef<AuthOperation | undefined>(undefined);
  const identityControllerRef = useRef<AbortController | undefined>(undefined);
  const identitySequenceRef = useRef(0);
  const recoverSessionRef = useRef<(() => Promise<boolean>) | undefined>(undefined);

  const updateStatus = useCallback((nextStatus: AuthStatus, nextUser?: AuthUser) => {
    statusRef.current = nextStatus;
    setStatus(nextStatus);
    setUser(nextUser);
    setIdentityRevision((current) => current + 1);
  }, []);

  const invalidateIdentityRequests = useCallback(() => {
    identityControllerRef.current?.abort();
    identityControllerRef.current = undefined;
    identitySequenceRef.current += 1;
  }, []);

  const claimOperation = useCallback((operation: AuthOperation): (() => void) => {
    if (authOperationRef.current !== undefined) throw transitionError();
    authOperationRef.current = operation;
    return () => {
      if (authOperationRef.current === operation) authOperationRef.current = undefined;
    };
  }, []);

  const refreshIdentity = useCallback(async (): Promise<AuthStatus> => {
    if (authOperationRef.current !== undefined || recoveryPhaseRef.current !== "IDLE") return statusRef.current;
    invalidateIdentityRequests();
    const controller = new AbortController();
    const sequence = identitySequenceRef.current;
    identityControllerRef.current = controller;
    try {
      const nextUser = await apiClient.request<AuthUser>("/users/me", { signal: controller.signal });
      const accepted = mountedRef.current && !controller.signal.aborted && sequence === identitySequenceRef.current && recoveryPhaseRef.current === "IDLE" && authOperationRef.current === undefined;
      if (accepted) {
        updateStatus("AUTHENTICATED", nextUser);
      }
      return accepted ? "AUTHENTICATED" : statusRef.current;
    } catch (error) {
      if (controller.signal.aborted || sequence !== identitySequenceRef.current) return statusRef.current;
      if (isUnauthorized(error) && statusRef.current === "AUTHENTICATED" && recoverSessionRef.current !== undefined) {
        return (await recoverSessionRef.current()) ? "GUEST" : "UNAVAILABLE";
      }
      const nextStatus = isUnauthorized(error) ? "GUEST" : "UNAVAILABLE";
      if (mountedRef.current && recoveryPhaseRef.current === "IDLE") updateStatus(nextStatus);
      return nextStatus;
    } finally {
      if (identityControllerRef.current === controller) identityControllerRef.current = undefined;
    }
  }, [invalidateIdentityRequests, updateStatus]);

  const login = useCallback(async (email: string, password: string): Promise<LoginResponse> => {
    if (recoveryPhaseRef.current !== "IDLE") throw new Error("Session recovery must finish before login.");
    const release = claimOperation("LOGIN");
    invalidateIdentityRequests();
    try {
      const result = await apiClient.request<LoginResponse>("/auth/login", { method: "POST", body: { email, password } });
      if (mountedRef.current) {
        recoveryPhaseRef.current = "IDLE";
        setRecoveryError(undefined);
        setCartMerge(result.cartMerge);
        updateStatus("AUTHENTICATED", result.user);
      }
      return result;
    } finally {
      release();
    }
  }, [claimOperation, invalidateIdentityRequests, updateStatus]);

  const register = useCallback(async (input: { firstName: string; lastName: string; email: string; password: string }): Promise<AuthUser> => {
    if (recoveryPhaseRef.current !== "IDLE") throw new Error("Session recovery must finish before registration.");
    return apiClient.request<AuthUser>("/auth/register", { method: "POST", body: input });
  }, []);

  const logout = useCallback(async (): Promise<void> => {
    if (recoveryPhaseRef.current !== "IDLE") throw new Error("Session recovery is already in progress.");
    const release = claimOperation("LOGOUT");
    invalidateIdentityRequests();
    try {
      await apiClient.request<void>("/auth/logout", { method: "POST" });
      if (mountedRef.current) {
        setCartMerge(undefined);
        setRecoveryError(undefined);
        updateStatus("GUEST");
      }
    } finally {
      release();
    }
  }, [claimOperation, invalidateIdentityRequests, updateStatus]);

  const startRecovery = useCallback((): Promise<boolean> => {
    if (recoveryPromiseRef.current !== undefined) return recoveryPromiseRef.current;
    let release: (() => void) | undefined;
    try {
      release = claimOperation("RECOVERY");
    } catch {
      return Promise.resolve(false);
    }
    recoveryPhaseRef.current = "PENDING";
    invalidateIdentityRequests();
    setRecoveryPending(true);
    setRecoveryError(undefined);
    if (mountedRef.current) {
      setCartMerge(undefined);
      updateStatus("UNAVAILABLE");
    }
    const recovery = (async () => {
      try {
        await apiClient.request<void>("/auth/logout", { method: "POST" });
        recoveryPhaseRef.current = "IDLE";
        if (mountedRef.current) {
          setRecoveryPending(false);
          setRecoveryError(undefined);
          updateStatus("GUEST");
          setRecoveryCompletedRevision((current) => current + 1);
        }
        return true;
      } catch (error) {
        recoveryPhaseRef.current = "FAILED";
        if (mountedRef.current) {
          setRecoveryPending(false);
          setRecoveryError(error);
          updateStatus("UNAVAILABLE");
        }
        return false;
      } finally {
        release?.();
      }
    })();
    recoveryPromiseRef.current = recovery;
    void recovery.finally(() => {
      if (recoveryPromiseRef.current === recovery) recoveryPromiseRef.current = undefined;
    });
    return recovery;
  }, [claimOperation, invalidateIdentityRequests, updateStatus]);

  const recoverSession = useCallback((): Promise<boolean> => {
    if (recoveryPromiseRef.current !== undefined) return recoveryPromiseRef.current;
    if (recoveryPhaseRef.current !== "IDLE" || statusRef.current !== "AUTHENTICATED") return Promise.resolve(false);
    return startRecovery();
  }, [startRecovery]);

  const retryRecovery = useCallback((): Promise<boolean> => {
    if (recoveryPhaseRef.current !== "FAILED") return Promise.resolve(false);
    return startRecovery();
  }, [startRecovery]);

  recoverSessionRef.current = recoverSession;

  useEffect(() => {
    mountedRef.current = true;
    void refreshIdentity();
    return () => {
      mountedRef.current = false;
      invalidateIdentityRequests();
    };
  }, [invalidateIdentityRequests, refreshIdentity]);

  return <AuthContext.Provider value={{ status, user, cartMerge, identityRevision, recoveryPending, recoveryError, recoveryCompletedRevision, login, register, logout, refreshIdentity, recoverSession, retryRecovery }}>{children}</AuthContext.Provider>;
}

export function useAuth() {
  const context = useContext(AuthContext);
  if (context === undefined) throw new Error("useAuth must be used within an AuthProvider");
  return context;
}
