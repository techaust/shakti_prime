'use client';

import { useAfterPage } from './use-after-page';

const loadGuard = () => import('./no-signal').then((m) => m.NoSignalGuard);

/** `NoSignalGuard`, for every page of the BOS, once the page works. */
export function NoSignalLater() {
  const Guard = useAfterPage(loadGuard);
  return Guard === undefined ? null : <Guard />;
}
