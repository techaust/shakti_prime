'use client';

import { FormReady } from '@shakti/ui/form-ready';
import { useRef, type ComponentProps } from 'react';
import { buttonLook, type ButtonSize, type ButtonVariant } from './button-look';

/**
 * The button of the public screens and the root error screen (docs/08-design-system.md §6), kept
 * apart from `form.tsx` so a screen that needs only the button loads nothing else.
 */
export function Button({
  children,
  variant = 'primary',
  size = 'default',
  pending = false,
  className = '',
  onClick,
  ...props
}: ComponentProps<'button'> & {
  variant?: ButtonVariant;
  size?: ButtonSize;
  pending?: boolean;
}) {
  const label = useRef<HTMLSpanElement>(null);
  return (
    <button
      {...props}
      // While an answer is on its way the button stays focusable, so focus is not lost, and a
      // second press does nothing (AUDIT M50).
      aria-disabled={pending || props.disabled === true || undefined}
      disabled={props.disabled}
      aria-busy={pending || undefined}
      onClick={(e) => {
        if (pending) {
          e.preventDefault();
          return;
        }
        onClick?.(e);
      }}
      className={`disabled:opacity-60 aria-disabled:opacity-60 ${buttonLook(variant, size)} ${className}`}
    >
      <span ref={label}>{children}</span>
      {props.type === 'submit' ? <FormReady inside={label} /> : null}
    </button>
  );
}
