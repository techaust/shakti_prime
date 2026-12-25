import type { ReactNode } from 'react';

// The first of a list stands open beside it until a person chooses one, where there is room; a
// phone shows the list alone (`ListBeside`). The address names none, so the way back still leads to
// the list, and nothing moves the focus.

/** On the list's box: the row with `data-first` looks chosen where its item stands beside it. */
export const FIRST_ROW =
  '@2xl:[&_[data-first]]:border-accent @2xl:[&_[data-first]]:bg-accent-soft @2xl:[&_[data-first]]:border-l-2 @2xl:[&_[data-first]]:pl-3';

/** The first item, given to `ListBeside` as what stands there while nothing is chosen. */
export function FirstOpen({ label, children }: { label: string; children: ReactNode }) {
  return (
    <section aria-label={label} data-first-open="" className="contents">
      {children}
    </section>
  );
}

/** Whether the first item is in sight, for a key that would act on it. */
export const firstInSight = (within: ParentNode | null): boolean =>
  (within?.querySelector('[data-first-open]')?.getClientRects().length ?? 0) > 0;
