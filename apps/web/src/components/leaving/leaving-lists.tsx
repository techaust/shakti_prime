'use client';

import dynamic from 'next/dynamic';
import type { ComponentProps } from 'react';

// Nobody is named on most days, so Home and Team members carry these lists only on a day somebody is.
const NamedLeft = dynamic(() => import('./left-sign-ins').then((m) => m.LeftSignIns));
const NamedClosed = dynamic(() => import('./closed-last-night').then((m) => m.ClosedLastNight));

/** Who left and can still sign in (`left-sign-ins.tsx`), when there is anybody. */
export function LeftSignIns(props: ComponentProps<typeof NamedLeft>) {
  return props.left.people.length === 0 ? null : <NamedLeft {...props} />;
}

/** Whose sign-in the last night closed (`closed-last-night.tsx`), when there is anybody. */
export function ClosedLastNight(props: ComponentProps<typeof NamedClosed>) {
  return props.closed.length === 0 ? null : <NamedClosed {...props} />;
}
