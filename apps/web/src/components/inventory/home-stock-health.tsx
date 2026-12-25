'use client';

import type { InventoryHomeDto, InventoryHomeFigure } from '@shakti/contracts';
import { Skeleton } from '@shakti/ui';
import type { Route } from 'next';
import { useEffect, useState } from 'react';
import { readInventoryHome } from '../../actions/inventory-reports';
import type { ActionResult } from '../../actions/result';
import { FailureMessage } from '../screens/failure';
import { settle } from '../screens/settle';
import { HomeTile, TILE_LIST } from './home-tile';

/**
 * The Inventory home's stock health (H4), read after the page through `readInventoryHome`: for a
 * counter during a live count each balance and movement these figures touch weighs the blind
 * count's policy, so the rest of the home is not held back by them. The words and addresses come
 * from the server.
 */
export function HomeStockHealth({
  entityId,
  figures,
  labels,
  hrefs,
  loading,
  hiddenByCount,
}: {
  entityId: number;
  figures: readonly InventoryHomeFigure[];
  labels: Partial<Record<InventoryHomeFigure, string>>;
  hrefs: Partial<Record<InventoryHomeFigure, Route>>;
  loading: string;
  hiddenByCount: string;
}) {
  const [answer, setAnswer] = useState<ActionResult<InventoryHomeDto>>();
  const asked = figures.join(',');
  useEffect(() => {
    let live = true;
    void settle(() => readInventoryHome({ entityId, figures: asked.split(',') })).then((result) => {
      if (live) setAnswer(result);
    });
    return () => {
      live = false;
    };
  }, [entityId, asked]);

  if (answer === undefined) {
    return (
      <div role="status" aria-label={loading} className={TILE_LIST}>
        {figures.map((f) => (
          <Skeleton key={f} className="h-24 rounded-lg" />
        ))}
      </div>
    );
  }
  if (!answer.ok) {
    return (
      <FailureMessage failure={{ error: answer.error, reference: answer.reference, attempt: 1 }} />
    );
  }
  return (
    <>
      {answer.data.hiddenByCount ? (
        <p className="text-text-muted text-sm">{hiddenByCount}</p>
      ) : null}
      <ul className={TILE_LIST}>
        {figures.map((f) => {
          const href = hrefs[f];
          const count = answer.data.figures[f];
          return href === undefined || count === undefined ? null : (
            <HomeTile key={f} label={labels[f] ?? ''} count={count} href={href} />
          );
        })}
      </ul>
    </>
  );
}
