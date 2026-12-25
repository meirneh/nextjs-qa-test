"use client";

import { useEffect, useRef, useState } from "react";
import type { FormEvent } from "react";
import { useRouter } from "next/navigation";
import { useAuth } from "@/context/AuthContext";
import type { AuthUser } from "@/context/AuthContext";
import { safeReturnTo } from "@/lib/auth-navigation";
import { apiClient } from "@/lib/api-client/client";
import { NetworkError, RequestAbortedError, RestApiError } from "@/lib/api-client/errors";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { OrderHistory } from "@/app/account/_components/OrderHistory";

type ProfileForm = {
  firstName: string;
  lastName: string;
  email: string;
};

type ProfileUpdateState = "IDLE" | "SYNC_PENDING" | "SYNCED" | "SYNC_FAILED";

type ProfileOperation = {
  actorKey: string;
  userId: string;
  controller: AbortController;
  phase: "PATCH" | "SYNC";
};

function formFromUser(user: AuthUser | undefined): ProfileForm {
  return {
    firstName: user?.firstName ?? "",
    lastName: user?.lastName ?? "",
    email: user?.email ?? "",
  };
}

function validateProfileForm(form: ProfileForm): string | undefined {
  const firstName = form.firstName.trim();
  const lastName = form.lastName.trim();
  const email = form.email.trim();

  if (Array.from(firstName).length < 1 || Array.from(firstName).length > 80) {
    return "First Name must contain between 1 and 80 characters.";
  }
  if (Array.from(lastName).length < 1 || Array.from(lastName).length > 80) {
    return "Last Name must contain between 1 and 80 characters.";
  }
  if (
    email.length < 1
    || email.length > 254
    || !/^[\x21-\x7e]+$/.test(email)
    || !/^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(email)
  ) {
    return "Enter a valid email address of at most 254 characters.";
  }

  return undefined;
}

function profileErrorMessage(error: unknown): string {
  if (error instanceof RestApiError) {
    if (error.status === 409 && error.problem?.code === "EMAIL_ALREADY_EXISTS") {
      return "An account with this email already exists.";
    }
    if (error.status === 401) {
      return "Your session could not be verified. Please sign in again.";
    }
    return error.problem?.detail ?? "Unable to update your profile.";
  }
  if (error instanceof NetworkError) return "Unable to reach the profile service.";
  return "Unable to update your profile.";
}

const syncUnavailableMessage = "Profile update is confirmed, but identity synchronization is unavailable. Use the recovery action to try again.";
const syncFailedMessage = "Profile update is confirmed, but identity synchronization failed. Try again.";

export default function AccountPage() {
  const router = useRouter();
  const {
    status,
    user,
    identityRevision,
    recoveryPending,
    recoveryError,
    refreshIdentity,
    recoverSession,
    retryRecovery,
  } = useAuth();
  const actorKey = status === "AUTHENTICATED"
    ? `${identityRevision}:account:${user?.id ?? "unknown"}`
    : status === "GUEST"
      ? `${identityRevision}:guest`
      : undefined;
  const [editing, setEditing] = useState(false);
  const [form, setForm] = useState<ProfileForm>(() => formFromUser(user));
  const [formActorKey, setFormActorKey] = useState<string>();
  const [saving, setSaving] = useState(false);
  const [formError, setFormError] = useState<string>();
  const [updateError, setUpdateError] = useState<string>();
  const [profileUpdateState, setProfileUpdateState] = useState<ProfileUpdateState>("IDLE");
  const [profileMessage, setProfileMessage] = useState<string>();
  const [profileMessageUserId, setProfileMessageUserId] = useState<string>();
  const [syncError, setSyncError] = useState<string>();
  const operationRef = useRef<ProfileOperation | undefined>(undefined);
  const actorKeyRef = useRef<string | undefined>(actorKey);
  const statusRef = useRef(status);
  const userIdRef = useRef(user?.id);
  const previousAuthenticatedUserIdRef = useRef<string | undefined>(
    status === "AUTHENTICATED" ? user?.id : undefined,
  );

  actorKeyRef.current = actorKey;
  statusRef.current = status;
  userIdRef.current = user?.id;

  const isCurrentOperation = (operation: ProfileOperation) => operationRef.current === operation;
  const isCurrentPatch = (operation: ProfileOperation) => (
    isCurrentOperation(operation)
    && statusRef.current === "AUTHENTICATED"
    && userIdRef.current === operation.userId
    && actorKeyRef.current === operation.actorKey
  );
  const isCurrentSynchronization = (operation: ProfileOperation) => (
    isCurrentOperation(operation)
    && statusRef.current === "AUTHENTICATED"
    && userIdRef.current === operation.userId
  );

  const abortOperation = (operation?: ProfileOperation) => {
    if (operation !== undefined && operationRef.current !== operation) return;
    operation?.controller.abort();
    operationRef.current = undefined;
    setSaving(false);
  };

  const clearProfileLocalState = () => {
    setEditing(false);
    setForm(formFromUser(user));
    setFormActorKey(undefined);
    setFormError(undefined);
    setUpdateError(undefined);
    setProfileUpdateState("IDLE");
    setProfileMessage(undefined);
    setProfileMessageUserId(undefined);
    setSyncError(undefined);
  };

  const completeSynchronization = (operation: ProfileOperation) => {
    if (!isCurrentSynchronization(operation)) return;
    operationRef.current = undefined;
    setSaving(false);
    setProfileUpdateState("SYNCED");
    setProfileMessage("Profile updated successfully.");
    setProfileMessageUserId(operation.userId);
    setSyncError(undefined);
  };

  const failSynchronization = (operation: ProfileOperation, message: string) => {
    if (!isCurrentOperation(operation)) return;
    const belongsToCurrentActor = (
      statusRef.current === "AUTHENTICATED"
      && userIdRef.current === operation.userId
    );
    operation.controller.abort();
    operationRef.current = undefined;
    setSaving(false);
    setProfileUpdateState("SYNC_FAILED");
    setProfileMessage(belongsToCurrentActor ? message : undefined);
    setProfileMessageUserId(belongsToCurrentActor ? operation.userId : undefined);
    setSyncError(message);
  };

  useEffect(() => {
    if (status !== "GUEST") return;
    const returnTo = safeReturnTo("/account");
    router.replace(`/login?returnTo=${encodeURIComponent(returnTo)}`);
  }, [router, status]);

  useEffect(() => {
    const operation = operationRef.current;
    const authenticatedUserId = status === "AUTHENTICATED" ? user?.id : undefined;
    const authenticatedUserChanged = previousAuthenticatedUserIdRef.current !== authenticatedUserId;
    previousAuthenticatedUserIdRef.current = authenticatedUserId;

    if (authenticatedUserChanged) {
      abortOperation(operation);
      clearProfileLocalState();
      return;
    }

    if (operation === undefined) return;

    if (operation.phase === "SYNC" && status === "AUTHENTICATED" && user?.id === operation.userId) {
      return;
    }

    const patchActorChanged = operation.phase === "PATCH"
      && (actorKey !== operation.actorKey || status !== "AUTHENTICATED" || user?.id !== operation.userId);
    const actorChanged = status === "GUEST"
      || (status === "AUTHENTICATED" && user?.id !== operation.userId);
    if (patchActorChanged || actorChanged) {
      abortOperation(operation);
      clearProfileLocalState();
    }
  }, [actorKey, status, user]);

  useEffect(() => () => operationRef.current?.controller.abort(), []);

  const beginEditing = () => {
    if (user === undefined || actorKey === undefined || saving || profileUpdateState === "SYNC_PENDING") return;
    setForm(formFromUser(user));
    setFormActorKey(actorKey);
    setFormError(undefined);
    setUpdateError(undefined);
    setProfileUpdateState("IDLE");
    setProfileMessage(undefined);
    setProfileMessageUserId(undefined);
    setSyncError(undefined);
    setEditing(true);
  };

  const cancelEditing = () => {
    if (saving) return;
    setForm(formFromUser(user));
    setFormActorKey(actorKey);
    setFormError(undefined);
    setUpdateError(undefined);
    setEditing(false);
  };

  const synchronizeIdentity = async (operation: ProfileOperation) => {
    try {
      const synchronizedStatus = await refreshIdentity();
      if (!isCurrentOperation(operation)) return;
      if (synchronizedStatus === "AUTHENTICATED" && isCurrentSynchronization(operation)) {
        completeSynchronization(operation);
      } else {
        failSynchronization(operation, syncUnavailableMessage);
      }
    } catch {
      failSynchronization(operation, syncFailedMessage);
    }
  };

  const retryIdentitySynchronization = () => {
    if (status !== "AUTHENTICATED" || user?.role !== "CUSTOMER" || actorKey === undefined || saving) return;

    const operation: ProfileOperation = {
      actorKey,
      userId: user.id,
      controller: new AbortController(),
      phase: "SYNC",
    };
    operationRef.current?.controller.abort();
    operationRef.current = operation;
    setSaving(true);
    setProfileUpdateState("SYNC_PENDING");
    setProfileMessage("Profile update confirmed. Synchronizing identity...");
    setProfileMessageUserId(user.id);
    setSyncError(undefined);
    void synchronizeIdentity(operation);
  };

  const handleSave = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    if (saving || status !== "AUTHENTICATED" || user?.role !== "CUSTOMER" || actorKey === undefined) return;

    const validationError = validateProfileForm(form);
    if (validationError !== undefined) {
      setFormError(validationError);
      setUpdateError(undefined);
      return;
    }

    const operation: ProfileOperation = {
      actorKey,
      userId: user.id,
      controller: new AbortController(),
      phase: "PATCH",
    };
    operationRef.current?.controller.abort();
    operationRef.current = operation;
    setSaving(true);
    setFormError(undefined);
    setUpdateError(undefined);
    setProfileUpdateState("IDLE");
    setProfileMessage(undefined);
    setProfileMessageUserId(undefined);
    setSyncError(undefined);

    try {
      await apiClient.request<AuthUser>("/users/me", {
        method: "PATCH",
        body: {
          firstName: form.firstName.trim(),
          lastName: form.lastName.trim(),
          email: form.email.trim(),
        },
        signal: operation.controller.signal,
      });
    } catch (error) {
      if (!isCurrentPatch(operation)) return;
      operationRef.current = undefined;
      setSaving(false);
      if (error instanceof RequestAbortedError) return;
      if (error instanceof RestApiError && error.status === 401) {
        void recoverSession();
        return;
      }
      setUpdateError(profileErrorMessage(error));
      return;
    }

    if (!isCurrentPatch(operation)) return;

    operation.phase = "SYNC";
    setEditing(false);
    setFormActorKey(undefined);
    setProfileUpdateState("SYNC_PENDING");
    setProfileMessage("Profile update confirmed. Synchronizing identity...");
    setProfileMessageUserId(operation.userId);
    setSyncError(undefined);
    await synchronizeIdentity(operation);
  };

  const localStateBelongsToUser = status === "AUTHENTICATED" && profileMessageUserId === user?.id;
  const formBelongsToActor = formActorKey === actorKey;
  const visibleFormError = formBelongsToActor ? (formError ?? updateError) : undefined;
  const visibleProfileMessage = localStateBelongsToUser ? profileMessage : undefined;

  if (status === "INITIALIZING") {
    return (
      <main className="container mx-auto px-4 py-16" data-testid="account-initializing">
        <p role="status">Checking session...</p>
      </main>
    );
  }

  if (status === "GUEST") {
    return (
      <main className="container mx-auto px-4 py-16" data-testid="account-redirecting">
        <p role="status">Redirecting to login...</p>
      </main>
    );
  }

  if (status === "UNAVAILABLE") {
    return (
      <main className="container mx-auto px-4 py-16" data-testid="account-unavailable">
        <Card className="mx-auto max-w-lg">
          <CardHeader>
            <CardTitle>My Account</CardTitle>
            <CardDescription>{syncError ?? "Authentication is currently unavailable."}</CardDescription>
          </CardHeader>
          <CardContent>
            {recoveryPending ? (
              <p role="status">Recovering session...</p>
            ) : (
              <Button
                type="button"
                data-testid={recoveryError !== undefined ? "account-retry-recovery" : "account-retry-identity"}
                onClick={() => void (recoveryError !== undefined ? retryRecovery() : refreshIdentity())}
              >
                Try again
              </Button>
            )}
          </CardContent>
        </Card>
      </main>
    );
  }

  if (status === "AUTHENTICATED" && user?.role === "ADMIN") {
    return (
      <main className="container mx-auto px-4 py-16" data-testid="account-admin-forbidden">
        <Card className="mx-auto max-w-lg">
          <CardHeader>
            <CardTitle>My Account</CardTitle>
            <CardDescription>Customer Account access is not available for administrator users.</CardDescription>
          </CardHeader>
        </Card>
      </main>
    );
  }

  if (status !== "AUTHENTICATED" || user?.role !== "CUSTOMER") {
    return (
      <main className="container mx-auto px-4 py-16" data-testid="account-unavailable">
        <p role="alert">Account information is unavailable.</p>
      </main>
    );
  }

  const showEditMode = editing && formBelongsToActor && profileUpdateState === "IDLE";

  return (
    <main className="container mx-auto px-4 py-16" data-testid="account-page">
      <Card className="mx-auto max-w-lg">
        <CardHeader>
          <CardTitle>My Account</CardTitle>
          <CardDescription>Your authenticated ShopHub customer account.</CardDescription>
        </CardHeader>
        <CardContent>
          {showEditMode ? (
            <form className="space-y-4" onSubmit={(event) => void handleSave(event)} data-testid="account-profile-form">
              <div className="space-y-2">
                <Label htmlFor="account-first-name">First Name</Label>
                <Input
                  id="account-first-name"
                  data-testid="account-first-name"
                  value={form.firstName}
                  onChange={(event) => setForm((current) => ({ ...current, firstName: event.target.value }))}
                  disabled={saving}
                  maxLength={80}
                  required
                />
              </div>
              <div className="space-y-2">
                <Label htmlFor="account-last-name">Last Name</Label>
                <Input
                  id="account-last-name"
                  data-testid="account-last-name"
                  value={form.lastName}
                  onChange={(event) => setForm((current) => ({ ...current, lastName: event.target.value }))}
                  disabled={saving}
                  maxLength={80}
                  required
                />
              </div>
              <div className="space-y-2">
                <Label htmlFor="account-email">Email</Label>
                <Input
                  id="account-email"
                  data-testid="account-email"
                  type="email"
                  value={form.email}
                  onChange={(event) => setForm((current) => ({ ...current, email: event.target.value }))}
                  disabled={saving}
                  maxLength={254}
                  required
                />
              </div>
              {visibleFormError !== undefined && (
                <p className="text-sm text-destructive" role="alert" data-testid="account-profile-error">
                  {visibleFormError}
                </p>
              )}
              <div className="flex gap-3">
                <Button type="submit" data-testid="account-save-profile" disabled={saving}>
                  {saving ? "Saving..." : "Save Changes"}
                </Button>
                <Button type="button" variant="outline" data-testid="account-cancel-edit" onClick={cancelEditing} disabled={saving}>
                  Cancel
                </Button>
              </div>
            </form>
          ) : (
            <div className="space-y-4">
              {profileUpdateState === "SYNC_PENDING" && visibleProfileMessage !== undefined && (
                <p className="text-sm text-muted-foreground" role="status" data-testid="account-profile-sync-pending">{visibleProfileMessage}</p>
              )}
              {profileUpdateState === "SYNC_FAILED" && visibleProfileMessage !== undefined && (
                <p className="text-sm text-destructive" role="alert" data-testid="account-profile-sync-error">{visibleProfileMessage}</p>
              )}
              {profileUpdateState === "SYNCED" && visibleProfileMessage !== undefined && (
                <p className="text-sm text-green-700" role="status" data-testid="account-profile-success">{visibleProfileMessage}</p>
              )}
              <div className="space-y-3">
                <div>
                  <p className="text-sm text-muted-foreground">Name</p>
                  <p className="font-medium" data-testid="account-user-name">{user.firstName} {user.lastName}</p>
                </div>
                <div>
                  <p className="text-sm text-muted-foreground">Email</p>
                  <p className="font-medium" data-testid="account-user-email">{user.email}</p>
                </div>
              </div>
              {profileUpdateState === "SYNC_FAILED" ? (
                <Button type="button" data-testid="account-retry-profile-sync" onClick={retryIdentitySynchronization} disabled={saving}>
                  Retry identity synchronization
                </Button>
              ) : profileUpdateState === "SYNC_PENDING" ? (
                <Button type="button" variant="outline" data-testid="account-retry-profile-sync" onClick={retryIdentitySynchronization} disabled={saving}>
                  Retry identity synchronization
                </Button>
              ) : (
                <Button type="button" data-testid="account-edit-profile" onClick={beginEditing}>
                  Edit Profile
                </Button>
              )}
            </div>
          )}
        </CardContent>
      </Card>
      <div className="mx-auto mt-6 max-w-lg">
        <OrderHistory />
      </div>
    </main>
  );
}
