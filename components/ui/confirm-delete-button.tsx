"use client";

import { useState } from "react";
import { Button } from "./primitives";
import { ConfirmDialog } from "./ConfirmDialog";

/**
 * A delete (or other hard-to-undo) button that asks first, in a modal.
 *
 * Every admin list (items, activities, videos, courses, rules) used to call
 * its handler on the first click, and then briefly "armed" on a second click
 * of the same button. A modal says exactly what is about to happen and to
 * what, which a relabelled button cannot, and it works the same by touch.
 */
export function ConfirmDeleteButton({
  onConfirm,
  label = "Delete",
  title = "Delete this?",
  description = "This can't be undone.",
  confirmLabel = "Delete",
  tone = "danger",
  size = "sm",
  className,
}: {
  onConfirm: () => void | Promise<void>;
  label?: string;
  title?: string;
  description?: React.ReactNode;
  confirmLabel?: string;
  tone?: "danger" | "neutral";
  size?: "sm" | "md" | "lg";
  className?: string;
}) {
  const [open, setOpen] = useState(false);
  const [busy, setBusy] = useState(false);

  async function confirm() {
    setBusy(true);
    try {
      await onConfirm();
    } finally {
      setBusy(false);
      setOpen(false);
    }
  }

  return (
    <>
      <Button
        type="button"
        size={size}
        variant="ghost"
        className={className}
        onClick={() => setOpen(true)}
        style={tone === "danger" ? { color: "var(--st-consult)" } : undefined}
      >
        {label}
      </Button>
      <ConfirmDialog
        open={open}
        title={title}
        description={description}
        confirmLabel={confirmLabel}
        tone={tone}
        busy={busy}
        onConfirm={confirm}
        onCancel={() => setOpen(false)}
      />
    </>
  );
}
