import type { ButtonHTMLAttributes, ReactNode } from 'react';
import { Link, type LinkProps } from 'react-router-dom';

type Variant = 'primary' | 'secondary' | 'danger' | 'quiet';

const BASE =
  'inline-flex items-center justify-center gap-2 rounded-lg px-3.5 py-2 text-body font-medium ' +
  'transition-colors disabled:cursor-not-allowed disabled:opacity-60';
const VARIANTS: Record<Variant, string> = {
  primary: 'bg-accent text-white hover:bg-accent-strong',
  secondary: 'border border-line bg-surface text-ink hover:bg-canvas',
  danger: 'bg-danger text-white hover:brightness-90',
  quiet: 'text-accent hover:bg-accent-soft',
};

export const buttonClass = (variant: Variant = 'secondary', extra = '') =>
  `${BASE} ${VARIANTS[variant]} ${extra}`;

interface ButtonProps extends ButtonHTMLAttributes<HTMLButtonElement> {
  variant?: Variant;
  /** Shown instead of the label while a save is running; the button is disabled meanwhile. */
  busyLabel?: string;
  busy?: boolean;
  children: ReactNode;
}

export function Button({ variant, busy, busyLabel, children, className, ...rest }: ButtonProps) {
  return (
    <button
      type="button"
      {...rest}
      disabled={(busy ?? false) || rest.disabled}
      className={buttonClass(variant, className)}
    >
      {busy === true ? (busyLabel ?? 'Saving…') : children}
    </button>
  );
}

/** A link that looks like a button, for navigation such as "New case". */
export function ButtonLink({
  variant,
  className,
  ...rest
}: LinkProps & { variant?: Variant; className?: string }) {
  return <Link {...rest} className={buttonClass(variant, className)} />;
}
