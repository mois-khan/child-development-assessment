"use client";

import { useEffect, useState } from "react";
import { createPortal } from "react-dom";
import { Button, Card } from "./primitives";
import { IconClose } from "./icons";

export interface ConfirmDialogProps {
  open: boolean;
  title: string;
  description?: React.ReactNode;
  confirmLabel?: string;
  cancelLabel?: string;
  /** "danger" (default) is red; "neutral" for reversible changes such as reactivating. */
  tone?: "danger" | "neutral";
  busy?: boolean;
  onConfirm: () => void | Promise<void>;
  onCancel: () => void;
}

/**
 * The one confirmation modal for every destructive or hard-to-undo action
 * (removing a person, deleting content, suspending a school, resetting a
 * password). Rendered through a portal so no parent's overflow or filter can
 * clip it; Escape and a click outside cancel; focus starts on Cancel so a
 * stray Enter never confirms.
 */
export function ConfirmDialog({
  open,
  title,
  description,
  confirmLabel = "Confirm",
  cancelLabel = "Cancel",
  tone = "danger",
  busy = false,
  onConfirm,
  onCancel,
}: ConfirmDialogProps) {
  const [mounted, setMounted] = useState(false);
  useEffect(() => setMounted(true), []);

  useEffect(() => {
    if (!open) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape" && !busy) onCancel();
    };
    window.addEventListener("keydown", onKey);
    const prev = document.body.style.overflow;
    document.body.style.overflow = "hidden";
    return () => {
      window.removeEventListener("keydown", onKey);
      document.body.style.overflow = prev;
    };
  }, [open, busy, onCancel]);

  if (!open || !mounted) return null;

  const danger = tone === "danger";
  return createPortal(
    <div
      className="fixed inset-0 z-[60] flex items-center justify-center overflow-y-auto bg-black/45 p-4 backdrop-blur-sm"
      role="alertdialog"
      aria-modal="true"
      aria-labelledby="confirm-dialog-title"
      onClick={(e) => {
        if (e.target === e.currentTarget && !busy) onCancel();
      }}
    >
      <Card variant="clay" className="w-full max-w-sm !p-6 shadow-2xl">
        <div className="flex items-start justify-between gap-3">
          <h2 id="confirm-dialog-title" className="text-lg font-bold text-ink">
            {title}
          </h2>
          <button
            type="button"
            className="-mr-1 -mt-1 rounded-lg p-1 text-ink-3 transition-colors hover:bg-surface-2 hover:text-ink disabled:opacity-50"
            onClick={onCancel}
            disabled={busy}
            aria-label="Close"
          >
            <IconClose size={20} />
          </button>
        </div>
        {description && <div className="mt-2 text-sm leading-relaxed text-ink-2">{description}</div>}
        <div className="mt-6 flex items-center justify-end gap-2.5">
          <Button type="button" variant="ghost" size="sm" onClick={onCancel} disabled={busy} autoFocus>
            {cancelLabel}
          </Button>
          <Button
            type="button"
            variant="primary"
            size="sm"
            onClick={onConfirm}
            disabled={busy}
            style={danger ? { background: "var(--st-consult)", color: "#fff" } : undefined}
          >
            {busy ? "Working…" : confirmLabel}
          </Button>
        </div>
      </Card>
    </div>,
    document.body,
  );
}

export interface ConfirmOptions {
  title: string;
  description?: React.ReactNode;
  confirmLabel?: string;
  tone?: "danger" | "neutral";
}

/**
 * Promise-style confirmation for handlers that already read top to bottom:
 *
 *   const { confirm, dialog } = useConfirm();
 *   if (!(await confirm({ title: "Remove Asha?" }))) return;
 *   …render {dialog} once in the component.
 */
export function useConfirm() {
  const [state, setState] = useState<(ConfirmOptions & { resolve: (ok: boolean) => void }) | null>(null);

  function confirm(options: ConfirmOptions): Promise<boolean> {
    return new Promise((resolve) => setState({ ...options, resolve }));
  }
  function settle(ok: boolean) {
    state?.resolve(ok);
    setState(null);
  }

  const dialog = (
    <ConfirmDialog
      open={state !== null}
      title={state?.title ?? ""}
      description={state?.description}
      confirmLabel={state?.confirmLabel}
      tone={state?.tone}
      onConfirm={() => settle(true)}
      onCancel={() => settle(false)}
    />
  );
  return { confirm, dialog };
}
