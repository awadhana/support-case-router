import { useEffect, useRef } from 'react';
import { Button } from './Button.js';

/**
 * Asks before a delete. A native modal dialog: focus stays inside, Escape cancels, and focus
 * returns to the button that opened it. Cancel is focused first, so Enter never deletes by accident.
 */
export function ConfirmDialog({
  open,
  title,
  body,
  confirmLabel,
  busy,
  onConfirm,
  onCancel,
}: {
  open: boolean;
  title: string;
  /** What will be deleted and what that means. */
  body: string;
  confirmLabel: string;
  busy?: boolean;
  onConfirm: () => void;
  onCancel: () => void;
}) {
  const ref = useRef<HTMLDialogElement>(null);
  useEffect(() => {
    const dialog = ref.current;
    if (dialog === null) return;
    if (open && !dialog.open) dialog.showModal();
    if (!open && dialog.open) dialog.close();
  }, [open]);
  return (
    <dialog
      ref={ref}
      aria-labelledby="confirm-title"
      aria-describedby="confirm-body"
      onCancel={(event) => {
        event.preventDefault();
        onCancel();
      }}
      className="m-auto w-full max-w-md rounded-card border border-line bg-surface p-6 shadow-card"
    >
      <h2 id="confirm-title" className="text-section font-semibold">
        {title}
      </h2>
      <p id="confirm-body" className="mt-2 text-ink-soft">
        {body}
      </p>
      <div className="mt-6 flex justify-end gap-3">
        <Button autoFocus onClick={onCancel}>
          Cancel
        </Button>
        <Button variant="danger" busy={busy} busyLabel="Deleting…" onClick={onConfirm}>
          {confirmLabel}
        </Button>
      </div>
    </dialog>
  );
}
