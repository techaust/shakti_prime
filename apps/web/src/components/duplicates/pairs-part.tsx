'use client';

import { lazy, Suspense, type ComponentProps } from 'react';

const PairsList = lazy(() => import('./pairs-list').then((m) => ({ default: m.PairsList })));

/** The pairs, fetched with the one view of the customers list that shows them. */
export function PairsPart(props: ComponentProps<typeof PairsList>) {
  return (
    <Suspense fallback={null}>
      <PairsList {...props} />
    </Suspense>
  );
}
