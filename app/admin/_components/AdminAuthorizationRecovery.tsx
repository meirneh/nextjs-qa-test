"use client";

import { createContext, useCallback, useContext, useEffect, useRef, useState } from "react";

import { RestApiError } from "@/lib/api-client/errors";
import { useAuth } from "@/context/AuthContext";

type AuthorizationIncident = Readonly<{
  code: string;
  requestId?: string;
  status: 401 | 403;
}>;

type AdminAuthorizationContextValue = Readonly<{
  reportAuthorizationError: (error: unknown) => boolean;
}>;

type VerificationState = "IDLE" | "PENDING" | "READY" | "FAILED";

const AdminAuthorizationContext = createContext<AdminAuthorizationContextValue | undefined>(undefined);

function incidentFor(error: unknown): AuthorizationIncident | undefined {
  if (!(error instanceof RestApiError) || (error.status !== 401 && error.status !== 403)) return undefined;
  return {
    code: error.problem?.code ?? `HTTP_${error.status}`,
    requestId: error.problem?.requestId ?? error.requestId,
    status: error.status,
  };
}

export function AdminAuthorizationProvider({ children }: Readonly<{ children: React.ReactNode }>) {
  const { status, user, identityRevision, recoveryPending, recoverSession, refreshIdentity } = useAuth();
  const [incident, setIncident] = useState<AuthorizationIncident>();
  const [verificationState, setVerificationState] = useState<VerificationState>("IDLE");
  const recoveryStartedRef = useRef(false);
  const verificationStartedRef = useRef(false);
  const verificationRevisionRef = useRef<number | undefined>(undefined);

  const reportAuthorizationError = useCallback((error: unknown): boolean => {
    const nextIncident = incidentFor(error);
    if (nextIncident === undefined) return false;
    setIncident(nextIncident);

    if (nextIncident.status === 401) {
      if (!recoveryStartedRef.current) {
        recoveryStartedRef.current = true;
        void recoverSession().then((recovered) => {
          if (!recovered && status !== "AUTHENTICATED") return refreshIdentity();
          return undefined;
        }).finally(() => {
          recoveryStartedRef.current = false;
        });
      }
      return true;
    }

    if (nextIncident.code === "FORBIDDEN" && !verificationStartedRef.current) {
      verificationStartedRef.current = true;
      verificationRevisionRef.current = identityRevision;
      setVerificationState("PENDING");
      void refreshIdentity().finally(() => {
        verificationStartedRef.current = false;
      });
    }
    return true;
  }, [identityRevision, recoverSession, refreshIdentity, status]);

  useEffect(() => {
    if (verificationState !== "PENDING" || verificationRevisionRef.current === undefined || identityRevision === verificationRevisionRef.current) return;
    if (status === "AUTHENTICATED" && (user?.role === "ADMIN" || user?.role === "CUSTOMER")) {
      setVerificationState("READY");
      return;
    }
    if (status === "UNAVAILABLE" && !recoveryPending) setVerificationState("FAILED");
  }, [identityRevision, recoveryPending, status, user?.role, verificationState]);

  const protectedOperationsSuspended = recoveryPending || verificationState === "PENDING" || verificationState === "FAILED";
  const interactionRef = useRef<HTMLDivElement>(null);
  useEffect(() => {
    const element = interactionRef.current;
    if (element === null) return;
    element.inert = protectedOperationsSuspended;
  }, [protectedOperationsSuspended]);

  const retryVerification = () => {
    if (verificationStartedRef.current) return;
    verificationStartedRef.current = true;
    verificationRevisionRef.current = identityRevision;
    setVerificationState("PENDING");
    void refreshIdentity().finally(() => {
      verificationStartedRef.current = false;
    });
  };

  return (
    <AdminAuthorizationContext.Provider value={{ reportAuthorizationError }}>
      {incident && (
        <div className="mb-4 rounded-md border border-destructive/40 bg-destructive/5 px-4 py-3 text-sm" data-testid="admin-authorization-notice" role="alert">
          <p className="font-medium">The administrative request was not authorized.</p>
          <p className="mt-1 text-destructive">Error code: <span data-testid="admin-error-code">{incident.code}</span></p>
          {incident.requestId && <p className="mt-1 text-muted-foreground">Request ID: <span data-testid="admin-request-id">{incident.requestId}</span></p>}
          {incident.status === 401 && <p className="mt-1 text-muted-foreground">The administrator session is being recovered. No request will be retried automatically.</p>}
          {incident.status === 403 && incident.code === "FORBIDDEN" && verificationState === "PENDING" && <p className="mt-1 text-muted-foreground">Verifying the current administrator identity.</p>}
          {incident.status === 403 && incident.code === "FORBIDDEN" && verificationState === "FAILED" && <button type="button" className="mt-2 rounded-md border px-3 py-1.5 text-sm" onClick={retryVerification}>Try identity verification again</button>}
        </div>
      )}
      {status !== "UNAVAILABLE" && !recoveryPending && <div ref={interactionRef} aria-busy={protectedOperationsSuspended} className={protectedOperationsSuspended ? "pointer-events-none" : undefined}>{children}</div>}
    </AdminAuthorizationContext.Provider>
  );
}

export function useAdminAuthorization() {
  const context = useContext(AdminAuthorizationContext);
  if (context === undefined) throw new Error("useAdminAuthorization must be used within an AdminAuthorizationProvider");
  return context;
}
