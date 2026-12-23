'use client';

import { useId, type ReactNode } from 'react';
import { join } from './join';

/**
 * A setting that is on or off and takes effect at once (docs/08-design-system.md §6). What waits for
 * Save is a `CheckField`. The thumb's side says it, not the colour alone, and a screen reader
 * hears "on" or "off". While the change is on its way a second press does nothing.
 */
export function Switch({
  label,
  detail,
  checked,
  onCheckedChange,
  pending = false,
  disabled = false,
}: {
  label: ReactNode;
  detail?: ReactNode;
  checked: boolean;
  onCheckedChange: (checked: boolean) => void;
  pending?: boolean;
  /** Not this person's to change; the caller's `detail` says why. */
  disabled?: boolean;
}) {
  const id = useId();
  return (
    <label
      className={join(
        'max-md:min-h-control-phone flex items-center justify-between gap-4 py-1.5',
        disabled ? 'cursor-not-allowed' : 'cursor-pointer',
      )}
    >
      <span className="min-w-0">
        <span id={`${id}-label`} className="font-medium">
          {label}
        </span>
        {detail === undefined ? null : (
          <span id={`${id}-detail`} className="text-text-muted text-body-dense block">
            {detail}
          </span>
        )}
      </span>
      <span className="relative inline-flex shrink-0">
        <input
          type="checkbox"
          role="switch"
          checked={checked}
          disabled={disabled}
          aria-labelledby={`${id}-label`}
          aria-describedby={detail === undefined ? undefined : `${id}-detail`}
          aria-busy={pending || undefined}
          onChange={(event) => {
            if (!pending) onCheckedChange(event.target.checked);
          }}
          className="peer sr-only"
        />
        <span
          aria-hidden
          className={join(
            'border-border-strong bg-surface-3 h-6 w-10 rounded-full border transition-colors duration-(--motion-fast) ease-out',
            'peer-checked:border-accent peer-checked:bg-accent peer-disabled:opacity-60',
            'peer-focus-visible:outline-focus peer-focus-visible:outline-2 peer-focus-visible:outline-offset-2',
            pending && 'opacity-60',
          )}
        />
        <span
          aria-hidden
          className={join(
            'bg-text-muted absolute top-1 left-1 size-4 rounded-full transition-transform duration-(--motion-fast) ease-out',
            // A contrast theme of the system takes every fill away; it draws this border instead.
            'border border-transparent',
            'peer-checked:bg-accent-fg peer-checked:translate-x-4',
          )}
        />
      </span>
    </label>
  );
}
