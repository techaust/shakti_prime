'use client';

import { Button } from '@shakti/ui';
import type { ReactNode } from 'react';

/** The foot of a list: how many are shown, and the button for more while there are any. */
export function ListFoot({
  shown,
  soFar,
  moreLabel,
  onMore,
  pending,
}: {
  /** In words, once all are shown. */
  shown: ReactNode;
  /** In words, while more follow: how many stand there (`ShownOf`). */
  soFar?: ReactNode;
  moreLabel: ReactNode;
  onMore: (() => void) | undefined;
  pending: boolean;
}) {
  return (
    <div className="text-text-muted flex flex-wrap items-center justify-between gap-3">
      <p role="status">{onMore === undefined ? shown : soFar}</p>
      {onMore === undefined ? null : (
        <Button variant="secondary" pending={pending} onClick={onMore} className="max-md:w-full">
          {moreLabel}
        </Button>
      )}
    </div>
  );
}
