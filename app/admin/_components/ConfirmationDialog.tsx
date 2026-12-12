"use client";

import { useEffect, useRef } from "react";

type ConfirmationDialogProps = Readonly<{
  open: boolean;
  title: string;
  message: string;
  confirmLabel: string;
  busy: boolean;
  error?: string | null;
  onConfirm: () => void;
  onCancel: () => void;
}>;

export function ConfirmationDialog({ open, title, message, confirmLabel, busy, error, onConfirm, onCancel }: ConfirmationDialogProps) {
  const dialogRef = useRef<HTMLDialogElement>(null);
  const cancelRef = useRef<HTMLButtonElement>(null);

  useEffect(() => {
    const dialog = dialogRef.current;
    if (!dialog) return;
    if (open && !dialog.open) { dialog.showModal(); cancelRef.current?.focus(); }
    if (!open && dialog.open) dialog.close();
  }, [open]);

  function handleCancel(event: React.SyntheticEvent<HTMLDialogElement>) {
    event.preventDefault();
    if (!busy) onCancel();
  }

  return (
    <dialog ref={dialogRef} aria-labelledby="admin-confirm-title" onCancel={handleCancel} className="fixed inset-0 z-50 m-auto w-[min(32rem,calc(100%-2rem))] rounded-xl border bg-background p-0 shadow-lg">
      <div className="p-6">
        <h2 id="admin-confirm-title" className="text-lg font-semibold">{title}</h2>
        <p className="mt-2 text-sm text-muted-foreground">{message}</p>
        {error && <p role="alert" className="mt-3 text-sm text-destructive"><span data-testid="admin-error-code">{error}</span></p>}
        <div className="mt-6 flex justify-end gap-3">
          <button ref={cancelRef} type="button" data-testid="admin-cancel-action" disabled={busy} onClick={onCancel} className="rounded-md border px-4 py-2 text-sm">Cancel</button>
          <button type="button" data-testid="admin-confirm-action" disabled={busy} onClick={onConfirm} className="rounded-md bg-destructive px-4 py-2 text-sm text-destructive-foreground">{busy ? "Working..." : confirmLabel}</button>
        </div>
      </div>
    </dialog>
  );
}
