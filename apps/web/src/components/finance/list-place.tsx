import type { ReactNode } from 'react';
import { LIST_PLACE } from './list-place-id';

/**
 * A list whose rows ask before they act (`useAsking`): when an act takes its row out of the list,
 * the keyboard's place goes to the list and not to the top of the page (WCAG 2.4.3).
 */
export function ListPlace({ label, children }: { label: string; children: ReactNode }) {
  return (
    <div
      id={LIST_PLACE}
      role="group"
      aria-label={label}
      tabIndex={-1}
      className="flex min-w-0 flex-col gap-5 outline-none"
    >
      {children}
    </div>
  );
}
