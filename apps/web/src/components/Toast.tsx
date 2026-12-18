import { createContext, useCallback, useContext, useMemo, useState, type ReactNode } from 'react';
import { AlertIcon, CheckIcon, CloseIcon } from './icons.js';

type Kind = 'success' | 'error';
interface ToastItem {
  id: number;
  kind: Kind;
  text: string;
}

const ToastContext = createContext<(kind: Kind, text: string) => void>(() => undefined);

/** `const toast = useToast(); toast('success', 'Agent saved')` after a save or a delete. */
export const useToast = () => useContext(ToastContext);

const VISIBLE_MS = 4000;
let nextId = 1;

export function ToastProvider({ children }: { children: ReactNode }) {
  const [items, setItems] = useState<ToastItem[]>([]);
  const dismiss = useCallback((id: number) => {
    setItems((current) => current.filter((t) => t.id !== id));
  }, []);
  const show = useCallback(
    (kind: Kind, text: string) => {
      const id = nextId++;
      setItems((current) => [...current, { id, kind, text }]);
      // Errors stay until dismissed, so nobody misses one.
      if (kind === 'success')
        window.setTimeout(() => {
          dismiss(id);
        }, VISIBLE_MS);
    },
    [dismiss],
  );
  const value = useMemo(() => show, [show]);
  return (
    <ToastContext.Provider value={value}>
      {children}
      {/* Always in the page, so screen readers announce what is added to it. */}
      <div
        aria-live="polite"
        role="status"
        className="pointer-events-none fixed bottom-6 right-6 z-50 flex w-80 flex-col gap-3"
      >
        {items.map((t) => (
          <div
            key={t.id}
            className="pointer-events-auto flex items-start gap-3 rounded-card border border-line bg-surface p-4 shadow-card"
          >
            <span className={t.kind === 'success' ? 'text-ok' : 'text-danger'}>
              {t.kind === 'success' ? <CheckIcon /> : <AlertIcon />}
            </span>
            <p className="flex-1">
              <span className="sr-only">{t.kind === 'success' ? 'Done: ' : 'Error: '}</span>
              {t.text}
            </p>
            <button
              type="button"
              onClick={() => {
                dismiss(t.id);
              }}
              aria-label="Dismiss message"
              className="rounded-md text-ink-faint hover:text-ink"
            >
              <CloseIcon />
            </button>
          </div>
        ))}
      </div>
    </ToastContext.Provider>
  );
}
