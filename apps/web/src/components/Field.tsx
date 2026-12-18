import { useId, type ReactNode } from 'react';

export const inputClass =
  'block w-full rounded-lg border border-line bg-surface px-3 py-2 text-body text-ink ' +
  'placeholder:text-ink-faint aria-[invalid=true]:border-danger';

/**
 * A labelled form control with an optional hint and an inline error. The error sits under the
 * field, is tied to it with aria-describedby and is announced when it appears.
 */
export function Field({
  label,
  hint,
  error,
  children,
}: {
  label: string;
  hint?: string;
  error?: string;
  /** Gets the props to spread on the input, select or textarea. */
  children: (control: {
    id: string;
    'aria-invalid': boolean;
    'aria-describedby': string | undefined;
  }) => ReactNode;
}) {
  const id = useId();
  const described = [hint && `${id}-hint`, error && `${id}-error`].filter(Boolean).join(' ');
  return (
    <div>
      <label htmlFor={id} className="mb-1.5 block font-medium">
        {label}
      </label>
      {children({
        id,
        'aria-invalid': error !== undefined,
        'aria-describedby': described === '' ? undefined : described,
      })}
      {hint !== undefined && (
        <p id={`${id}-hint`} className="mt-1.5 text-small text-ink-faint">
          {hint}
        </p>
      )}
      <p id={`${id}-error`} role="alert" className="mt-1.5 text-small font-medium text-danger">
        {error}
      </p>
    </div>
  );
}
