"use client";

import Link from "next/link";
import { useEffect, useState } from "react";
import type { FormEvent } from "react";
import { useRouter } from "next/navigation";
import { useAuth } from "@/context/AuthContext";
import { RestApiError } from "@/lib/api-client/errors";
import { safeReturnTo } from "@/lib/auth-navigation";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";

function errorMessage(error: unknown): string {
  if (error instanceof RestApiError) {
    if (error.status === 409) return "An active session already exists. Log out before signing in.";
    return error.problem?.detail ?? error.message;
  }
  return error instanceof Error ? error.message : "Unable to sign in. Please try again.";
}

export default function LoginPage() {
  const router = useRouter();
  const { status, recoveryPending, recoveryError, login, refreshIdentity, retryRecovery } = useAuth();
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [returnTo, setReturnTo] = useState("/");
  const [pending, setPending] = useState(false);
  const [error, setError] = useState<unknown>();
  const recoveryBlocked = recoveryPending || recoveryError !== undefined;
  const canSubmit = status === "GUEST" && !pending && !recoveryBlocked;

  useEffect(() => {
    setReturnTo(safeReturnTo(new URLSearchParams(window.location.search).get("returnTo")));
  }, []);

  const submit = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    if (!canSubmit) return;
    setPending(true);
    setError(undefined);
    try {
      await login(email, password);
      router.replace(returnTo);
    } catch (submitError) {
      setError(submitError);
    } finally {
      setPending(false);
    }
  };

  const recoveryPanel = recoveryPending || recoveryError !== undefined ? (
    <div className="mb-6 rounded-md border border-destructive p-4 text-sm" data-testid="login-recovery-status">
      <p className="text-destructive" role={recoveryPending ? "status" : "alert"}>
        {recoveryPending ? "Recovering the previous session. Sign in will be available when recovery finishes." : "Session recovery failed. Complete recovery before signing in."}
      </p>
      {!recoveryPending && <Button className="mt-3" variant="outline" onClick={() => void retryRecovery()} data-testid="login-retry-recovery">Retry recovery</Button>}
    </div>
  ) : null;

  if (status === "AUTHENTICATED") {
    return <main className="container mx-auto max-w-lg px-4 py-16"><Card><CardHeader><CardTitle>Already signed in</CardTitle></CardHeader><CardContent><p className="text-sm text-muted-foreground">You already have an active ShopHub session.</p><Link href="/" className="mt-6 inline-flex"><Button>Return to store</Button></Link></CardContent></Card></main>;
  }

  return (
    <main className="container mx-auto max-w-lg px-4 py-16">
      <Card data-testid="login-card">
        <CardHeader>
          <CardTitle>Sign in to ShopHub</CardTitle>
          <CardDescription>Use your ShopHub account credentials.</CardDescription>
        </CardHeader>
        <CardContent>
          {recoveryPanel}
          {status === "UNAVAILABLE" && recoveryError === undefined && !recoveryPending && (
            <div className="mb-6 rounded-md border border-destructive p-4 text-sm" data-testid="login-identity-unavailable">
              <p className="text-destructive" role="alert">ShopHub could not confirm the current session.</p>
              <Button className="mt-3" variant="outline" onClick={() => void refreshIdentity()} data-testid="login-retry-identity">Try again</Button>
            </div>
          )}
          {status === "INITIALIZING" && <p className="mb-4 text-sm text-muted-foreground" role="status" data-testid="login-initializing">Checking your session...</p>}
          {error !== undefined && <p className="mb-4 text-sm text-destructive" role="alert" data-testid="login-error">{errorMessage(error)}</p>}
          <form className="grid gap-4" onSubmit={submit}>
            <div className="grid gap-2"><Label htmlFor="login-email">Email</Label><Input id="login-email" data-testid="login-email" type="email" autoComplete="email" value={email} onChange={(event) => setEmail(event.target.value)} required disabled={!canSubmit} /></div>
            <div className="grid gap-2"><Label htmlFor="login-password">Password</Label><Input id="login-password" data-testid="login-password" type="password" autoComplete="current-password" value={password} onChange={(event) => setPassword(event.target.value)} required disabled={!canSubmit} /></div>
            <Button type="submit" data-testid="login-submit" disabled={!canSubmit}>{pending ? "Signing in..." : "Sign in"}</Button>
          </form>
          <p className="mt-6 text-sm text-muted-foreground">New to ShopHub? <Link className="font-medium text-primary underline-offset-4 hover:underline" href={`/register?returnTo=${encodeURIComponent(returnTo)}`} data-testid="login-register-link">Create an account</Link></p>
        </CardContent>
      </Card>
    </main>
  );
}

