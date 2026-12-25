"use client";

import { useEffect, useRef, useState } from "react";
import Link from "next/link";
import { useParams } from "next/navigation";
import { Input } from "@/components/ui/input";
import { apiClient } from "@/lib/api-client/client";
import { RequestAbortedError, RestApiError } from "@/lib/api-client/errors";
import { ConfirmationDialog } from "@/app/admin/_components/ConfirmationDialog";
import { useAdminAuthorization } from "@/app/admin/_components/AdminAuthorizationRecovery";
import { useAuth } from "@/context/AuthContext";

type UserRole = "CUSTOMER" | "ADMIN";
type UserStatus = "ACTIVE" | "INACTIVE";
type User = Readonly<{
  id: string; firstName: string; lastName: string; email: string; role: UserRole;
  status: UserStatus; createdAt: string; updatedAt: string; deactivatedAt: string | null;
}>;
type DialogAction = "role" | "deactivate";

function errorText(error: unknown): string {
  return error instanceof RestApiError ? error.problem?.detail ?? error.message : "The request could not be completed.";
}

function accessCode(error: unknown): string | null {
  return error instanceof RestApiError && (error.status === 401 || error.status === 403) ? error.problem?.code ?? `HTTP_${error.status}` : null;
}

function isUser(value: unknown): value is User {
  if (value === null || typeof value !== "object") return false;
  const user = value as Record<string, unknown>;
  return typeof user.id === "string" && typeof user.firstName === "string" && typeof user.lastName === "string" && typeof user.email === "string" && (user.role === "CUSTOMER" || user.role === "ADMIN") && (user.status === "ACTIVE" || user.status === "INACTIVE") && typeof user.createdAt === "string" && typeof user.updatedAt === "string" && (user.deactivatedAt === null || typeof user.deactivatedAt === "string");
}

function UserDetailsContent() {
  const params = useParams<{ userId: string }>();
  const userId = params.userId;
  const [user, setUser] = useState<User | null>(null);
  const [profile, setProfile] = useState({ firstName: "", lastName: "", email: "" });
  const [role, setRole] = useState<UserRole>("CUSTOMER");
  const [loading, setLoading] = useState(true);
  const [notFound, setNotFound] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [success, setSuccess] = useState<string | null>(null);
  const [dialog, setDialog] = useState<DialogAction | null>(null);
  const [dialogError, setDialogError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const mutationLockRef = useRef(false);
  const readControllerRef = useRef<AbortController | null>(null);
  const { reportAuthorizationError } = useAdminAuthorization();
  const { user: authenticatedUser, refreshIdentity } = useAuth();

  useEffect(() => {
    const controller = new AbortController();
    let active = true;
    readControllerRef.current?.abort();
    readControllerRef.current = controller;
    setUser(null); setProfile({ firstName: "", lastName: "", email: "" }); setRole("CUSTOMER");
    setLoading(true); setNotFound(false); setError(null); setSuccess(null); setDialog(null); setDialogError(null);
    void apiClient.request<User>(`/users/${encodeURIComponent(userId)}`, { signal: controller.signal })
      .then((value) => {
        if (!active || controller.signal.aborted) return;
        if (!isUser(value)) { setError("The server returned an invalid user representation."); return; }
        setUser(value); setProfile({ firstName: value.firstName, lastName: value.lastName, email: value.email }); setRole(value.role);
      })
      .catch((reason) => {
        if (!active || controller.signal.aborted || reason instanceof RequestAbortedError) return;
        const code = accessCode(reason);
        if (code) { reportAuthorizationError(reason); setError(errorText(reason)); }
        else if (reason instanceof RestApiError && reason.status === 404) setNotFound(true);
        else setError(errorText(reason));
      })
      .finally(() => { if (active && !controller.signal.aborted) setLoading(false); });
    return () => { active = false; controller.abort(); };
  }, [userId, reportAuthorizationError]);

  function applyUser(value: unknown, message: string, syncProfile: boolean) {
    if (!isUser(value)) { setError("The server returned an invalid user representation."); return; }
    if (syncProfile) {
      setProfile({ firstName: value.firstName, lastName: value.lastName, email: value.email });
    } else if (user) {
      setProfile((current) => ({
        firstName: current.firstName === user.firstName ? value.firstName : current.firstName,
        lastName: current.lastName === user.lastName ? value.lastName : current.lastName,
        email: current.email === user.email ? value.email : current.email,
      }));
    }
    setUser(value); setRole(value.role); setSuccess(message); setError(null);
  }

  function handleAccessFailure(reason: unknown): boolean {
    const code = accessCode(reason);
    if (!code) return false;
    reportAuthorizationError(reason); readControllerRef.current?.abort(); setDialog(null); setDialogError(null); return true;
  }

  async function saveProfile(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!user || mutationLockRef.current) return;
    const body: Record<string, string> = {};
    if (profile.firstName !== user.firstName) body.firstName = profile.firstName.trim();
    if (profile.lastName !== user.lastName) body.lastName = profile.lastName.trim();
    if (profile.email !== user.email) body.email = profile.email.trim();
    if (Object.keys(body).length === 0) { setSuccess("No profile changes to save."); return; }
    if ((body.firstName !== undefined && body.firstName.length < 1) || (body.lastName !== undefined && body.lastName.length < 1) || (body.email !== undefined && (!body.email.includes("@") || body.email.length > 254))) { setError("Please enter valid profile values."); return; }
    mutationLockRef.current = true; setBusy(true); setError(null); setSuccess(null);
    try { const value = await apiClient.request<User>(`/users/${encodeURIComponent(user.id)}`, { method: "PATCH", body }); applyUser(value, "User profile updated successfully.", true); }
    catch (reason) { if (!handleAccessFailure(reason)) setError(errorText(reason)); }
    finally { mutationLockRef.current = false; setBusy(false); }
  }

  async function confirmAction() {
    if (!user || !dialog || mutationLockRef.current || (dialog === "role" && role === user.role)) return;
    mutationLockRef.current = true; setBusy(true); setDialogError(null); setError(null);
    try {
      const value = dialog === "role"
        ? await apiClient.request<User>(`/users/${encodeURIComponent(user.id)}/role`, { method: "PUT", body: { role } })
        : await apiClient.request<User>(`/users/${encodeURIComponent(user.id)}/deactivate`, { method: "POST" });
      const action = dialog;
      setDialog(null); applyUser(value, action === "role" ? "User role updated successfully." : "User deactivated successfully.", false);
      if (authenticatedUser?.id === value.id && (action === "deactivate" || value.role !== "ADMIN")) {
        await refreshIdentity();
      }
    } catch (reason) { if (!handleAccessFailure(reason)) setDialogError(errorText(reason)); }
    finally { mutationLockRef.current = false; setBusy(false); }
  }

  if (loading) return <main><p role="status">Loading user...</p></main>;
  if (notFound) return <main><p role="alert">User not found.</p><Link className="mt-4 inline-flex underline" href="/admin/users">Back to Users List</Link></main>;
  if (error && !user) return <main><p role="alert" className="text-sm text-destructive"><span data-testid="admin-error-code">{error}</span></p><Link className="mt-4 inline-flex underline" href="/admin/users">Back to Users List</Link></main>;
  if (!user) return <main><p role="alert">The administrative user representation is unavailable.</p></main>;

  return (
    <main aria-labelledby="admin-user-title">
      <Link className="mb-6 inline-flex underline" href="/admin/users">Back to Users List</Link>
      <h1 id="admin-user-title" className="mb-6 text-3xl font-bold">User details</h1>
      {success && <p data-testid="admin-success-message" role="status" className="mb-4 text-sm text-green-700">{success}</p>}
      {error && <p role="alert" className="mb-4 text-sm text-destructive"><span data-testid="admin-error-code">{error}</span></p>}
      <section className="mb-6 rounded-xl border p-6"><h2 className="text-lg font-semibold">Account</h2><dl className="mt-4 grid gap-3 md:grid-cols-2"><div><dt className="font-medium">ID</dt><dd>{user.id}</dd></div><div><dt className="font-medium">Role</dt><dd>{user.role}</dd></div><div><dt className="font-medium">Status</dt><dd>{user.status}</dd></div><div><dt className="font-medium">Created</dt><dd>{user.createdAt}</dd></div><div><dt className="font-medium">Updated</dt><dd>{user.updatedAt}</dd></div>{user.deactivatedAt && <div><dt className="font-medium">Deactivated</dt><dd>{user.deactivatedAt}</dd></div>}</dl></section>
      <form data-testid="admin-user-profile-form" className="mb-6 grid max-w-xl gap-4 rounded-xl border p-6" onSubmit={saveProfile}><h2 className="text-lg font-semibold">Profile</h2><label className="grid gap-1 text-sm">First name<Input value={profile.firstName} onChange={(event) => setProfile((current) => ({ ...current, firstName: event.target.value }))} disabled={busy} /></label><label className="grid gap-1 text-sm">Last name<Input value={profile.lastName} onChange={(event) => setProfile((current) => ({ ...current, lastName: event.target.value }))} disabled={busy} /></label><label className="grid gap-1 text-sm">Email<Input type="email" value={profile.email} onChange={(event) => setProfile((current) => ({ ...current, email: event.target.value }))} disabled={busy} /></label><button data-testid="admin-user-profile-submit" type="submit" disabled={busy} className="rounded-md bg-primary px-4 py-2 text-sm text-primary-foreground">{busy ? "Saving..." : "Save Profile"}</button></form>
      <section className="mb-6 max-w-xl rounded-xl border p-6"><h2 className="text-lg font-semibold">Administration</h2><div className="mt-4 grid gap-4"><label className="grid gap-1 text-sm">Role<select data-testid="admin-user-role" value={role} onChange={(event) => setRole(event.target.value as UserRole)} disabled={busy} className="rounded-md border bg-background px-3 py-2"><option value="CUSTOMER">Customer</option><option value="ADMIN">Admin</option></select></label><button data-testid="admin-user-role-submit" type="button" disabled={busy || role === user.role} onClick={() => { setDialogError(null); setDialog("role"); }} className="rounded-md border px-4 py-2 text-sm">Change Role</button><button data-testid="admin-user-deactivate" type="button" disabled={busy || user.status === "INACTIVE"} onClick={() => { setDialogError(null); setDialog("deactivate"); }} className="rounded-md border px-4 py-2 text-sm">Deactivate User</button></div></section>
      <ConfirmationDialog open={dialog !== null} title={dialog === "role" ? "Change user role" : "Deactivate user"} message={dialog === "role" ? `Change the role of ${user.email} from ${user.role} to ${role}?` : `Deactivate ${user.email}? The account will become inactive and will no longer be able to sign in. The user record will not be deleted.`} confirmLabel={dialog === "role" ? "Change Role" : "Deactivate"} busy={busy} error={dialogError} onConfirm={confirmAction} onCancel={() => { if (!busy) setDialog(null); }} />
    </main>
  );
}

export default function UserDetailsPage() {
  return <UserDetailsContent key={useParams<{ userId: string }>().userId} />;
}
