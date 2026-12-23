'use client';

import type { ReactNode } from 'react';
import { DoneIcon, ICON_SIZE } from './icons';
import { join } from './join';
import { chipClasses } from './radio-field';

/**
 * A filter that is on or off (docs/08-design-system.md §6): it applies at once. A tick says that it is
 * on, so it is never mistaken for the page's main button, whose fill it does not use.
 */
export function FilterToggle({
  on,
  onChange,
  count,
  children,
}: {
  on: boolean;
  onChange: (on: boolean) => void;
  /** How many rows it would leave, as the caller writes numbers. */
  count?: ReactNode;
  children: ReactNode;
}) {
  return (
    <button
      type="button"
      aria-pressed={on}
      onClick={() => {
        onChange(!on);
      }}
      className={join(chipClasses, on && 'border-accent bg-accent-soft text-accent-text')}
    >
      {on ? <DoneIcon aria-hidden className={join(ICON_SIZE.inline, 'shrink-0')} /> : null}
      <span>{children}</span>
      {count === undefined ? null : <span className="text-caption tabular-nums">{count}</span>}
    </button>
  );
}
