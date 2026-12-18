import { useEffect, useRef, type ReactNode } from 'react';
import { CloseIcon } from './icons.js';

/**
 * A panel that slides over the right edge for editing one record. A native modal dialog, so
 * focus stays inside, Escape closes it, and focus returns to where it was.
 */
export function SidePanel({
  open,
  title,
  onClose,
  children,
}: {
  open: boolean;
  title: string;
  onClose: () => void;
  children: ReactNode;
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
      aria-labelledby="side-panel-title"
      onCancel={(e) => {
        e.preventDefault();
        onClose();
      }}
      className="m-0 ml-auto h-screen max-h-none w-full max-w-xl overflow-y-auto border-l border-line bg-surface p-0 text-ink shadow-card"
    >
      {open && (
        <>
          <header className="sticky top-0 z-10 flex items-center justify-between gap-4 border-b border-line bg-surface px-6 py-4">
            <h2 id="side-panel-title" className="text-section font-semibold">
              {title}
            </h2>
            <button
              type="button"
              onClick={onClose}
              aria-label="Close"
              className="rounded-lg p-2 text-ink-soft hover:bg-canvas hover:text-ink"
            >
              <CloseIcon />
            </button>
          </header>
          <div className="px-6 py-6">{children}</div>
        </>
      )}
    </dialog>
  );
}
