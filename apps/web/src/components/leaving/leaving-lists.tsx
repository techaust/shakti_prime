'use client';

import { lazy, Suspense, type ComponentProps } from 'react';

// Nobody is named on most days, so Home and Team members carry these lists only on a day somebody
// is. By React's `lazy`: `next/dynamic` would weigh more on Home than what it keeps off it.
const NamedLeft = lazy(() => import('./left-sign-ins').then((m) => ({ default: m.LeftSignIns })));
const NamedClosed = lazy(() =>
  import('./closed-last-night').then((m) => ({ default: m.ClosedLastNight })),
);

/** Who left and can still sign in (`left-sign-ins.tsx`), when there is anybody. */
export function LeftSignIns(props: ComponentProps<typeof NamedLeft>) {
  return props.left.people.length === 0 ? null : (
    <Suspense fallback={null}>
      <NamedLeft {...props} />
    </Suspense>
  );
}

/** Whose sign-in the night closed (`closed-last-night.tsx`), when there is anybody. */
export function ClosedLastNight(props: ComponentProps<typeof NamedClosed>) {
  return props.closed.length === 0 ? null : (
    <Suspense fallback={null}>
      <NamedClosed {...props} />
    </Suspense>
  );
}
