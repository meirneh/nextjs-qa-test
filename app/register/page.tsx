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
  if (error instanceof RestApiError) return error.problem?.detail ?? error.message;
  return error instanceof Error ? error.message : "Unable to create the account. Please try again.";
}

export default function RegisterPage() {
  const router = useRouter();
  const { status, recoveryPending, recoveryError, register, refreshIdentity, retryRecovery } = useAuth();
  const [firstName, setFirstName] = useState("");
  const [lastName, setLastName] = useState("");
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [returnTo, setReturnTo] = useState("/");
  const [pending, setPending] = useState(false);
  const [success, setSuccess] = useState(false);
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
    setSuccess(false);
    try {
      await register({ firstName, lastName, email, password });
      setSuccess(true);
    } catch (submitError) {
      setError(submitError);
    } finally {
      setPending(false);
    }
  };

  const recoveryPanel = recoveryPending || recoveryError !== undefined ? (
    <div className="mb-6 rounded-md border border-destructive p-4 text-sm" data-testid="register-recovery-status">
      <p className="text-destructive" role={recoveryPending ? "status" : "alert"}>
        {recoveryPending ? "Recovering the previous session. Registration will be available when recovery finishes." : "Session recovery failed. Complete recovery before registering."}
      </p>
      {!recoveryPending && <Button className="mt-3" variant="outline" onClick={() => void retryRecovery()} data-testid="register-retry-recovery">Retry recovery</Button>}
    </div>
  ) : null;

  if (status === "AUTHENTICATED") {
    return <main className="container mx-auto max-w-lg px-4 py-16"><Card><CardHeader><CardTitle>Already signed in</CardTitle></CardHeader><CardContent><p className="text-sm text-muted-foreground">Log out before creating another ShopHub account.</p><Link href="/" className="mt-6 inline-flex"><Button>Return to store</Button></Link></CardContent></Card></main>;
  }

  if (success) {
    return <main className="container mx-auto max-w-lg px-4 py-16"><Card data-testid="register-success"><CardHeader><CardTitle>Account created</CardTitle><CardDescription>Your ShopHub account was created successfully.</CardDescription></CardHeader><CardContent><Link href={`/login?returnTo=${encodeURIComponent(returnTo)}`}><Button data-testid="register-continue-login">Continue to Login</Button></Link></CardContent></Card></main>;
  }

  return (
    <main className="container mx-auto max-w-lg px-4 py-16">
      <Card data-testid="register-card">
        <CardHeader>
          <CardTitle>Create a ShopHub account</CardTitle>
          <CardDescription>Register as a customer to continue shopping.</CardDescription>
        </CardHeader>
        <CardContent>
          {recoveryPanel}
          {status === "UNAVAILABLE" && recoveryError === undefined && !recoveryPending && (
            <div className="mb-6 rounded-md border border-destructive p-4 text-sm" data-testid="register-identity-unavailable">
              <p className="text-destructive" role="alert">ShopHub could not confirm the current session.</p>
              <Button className="mt-3" variant="outline" onClick={() => void refreshIdentity()} data-testid="register-retry-identity">Try again</Button>
            </div>
          )}
          {status === "INITIALIZING" && <p className="mb-4 text-sm text-muted-foreground" role="status" data-testid="register-initializing">Checking your session...</p>}
          {error !== undefined && <p className="mb-4 text-sm text-destructive" role="alert" data-testid="register-error">{errorMessage(error)}</p>}
          <form className="grid gap-4" onSubmit={submit}>
            <div className="grid gap-2"><Label htmlFor="register-first-name">First Name</Label><Input id="register-first-name" data-testid="register-first-name" autoComplete="given-name" value={firstName} onChange={(event) => setFirstName(event.target.value)} required disabled={!canSubmit} /></div>
            <div className="grid gap-2"><Label htmlFor="register-last-name">Last Name</Label><Input id="register-last-name" data-testid="register-last-name" autoComplete="family-name" value={lastName} onChange={(event) => setLastName(event.target.value)} required disabled={!canSubmit} /></div>
            <div className="grid gap-2"><Label htmlFor="register-email">Email</Label><Input id="register-email" data-testid="register-email" type="email" autoComplete="email" value={email} onChange={(event) => setEmail(event.target.value)} required disabled={!canSubmit} /></div>
            <div className="grid gap-2"><Label htmlFor="register-password">Password</Label><Input id="register-password" data-testid="register-password" type="password" autoComplete="new-password" value={password} onChange={(event) => setPassword(event.target.value)} required disabled={!canSubmit} /></div>
            <Button type="submit" data-testid="register-submit" disabled={!canSubmit}>{pending ? "Creating account..." : "Create account"}</Button>
          </form>
          <p className="mt-6 text-sm text-muted-foreground">Already have an account? <Link className="font-medium text-primary underline-offset-4 hover:underline" href={`/login?returnTo=${encodeURIComponent(returnTo)}`} data-testid="register-login-link">Sign in</Link></p>
        </CardContent>
      </Card>
    </main>
  );
}

