'use client';

import { lazy, Suspense, type ComponentProps } from 'react';
import type { ReadAgain } from './read-again';

const Now = lazy(() => import('./read-again').then((m) => ({ default: m.ReadAgain })));

/** `ReadAgain` for a page of a form, whose code comes only when its record did not. */
export function ReadAgainLater(props: ComponentProps<typeof ReadAgain>) {
  return (
    <Suspense>
      <Now {...props} />
    </Suspense>
  );
}
