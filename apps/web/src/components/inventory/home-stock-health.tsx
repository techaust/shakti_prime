'use client';

import type { InventoryHomeDto, InventoryHomeFigure } from '@shakti/contracts';
import { Skeleton } from '@shakti/ui';
import type { Route } from 'next';
import { useEffect, useState } from 'react';
import { readInventoryHome } from '../../actions/inventory-reports';
import type { ActionResult } from '../../actions/result';
import { FailureMessage } from '../screens/failure';
import { FoldedFigures, HomeFigures, type HomeFigure } from './home-tile';
import { settle } from '../screens/settle';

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
  title,
  zero,
}: {
  entityId: number;
  figures: readonly InventoryHomeFigure[];
  labels: Partial<Record<InventoryHomeFigure, string>>;
  hrefs: Partial<Record<InventoryHomeFigure, Route>>;
  loading: string;
  hiddenByCount: string;
  /** What these figures are about, for their list's name. */
  title: string;
  /** What the folded line of the figures of zero says, for one, two and so on. */
  zero: readonly string[];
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
      <div role="status" aria-label={loading} className="flex flex-col gap-2">
        {figures.map((f) => (
          <Skeleton key={f} className="h-11 rounded-md" />
        ))}
      </div>
    );
  }
  if (!answer.ok) {
    return (
      <FailureMessage failure={{ error: answer.error, reference: answer.reference, attempt: 1 }} />
    );
  }
  const read = figures.flatMap((f): HomeFigure[] => {
    const href = hrefs[f];
    const count = answer.data.figures[f];
    return href === undefined || count === undefined
      ? []
      : [{ key: f, label: labels[f] ?? '', count, href }];
  });
  return (
    <>
      {answer.data.hiddenByCount ? <p className="text-text-muted">{hiddenByCount}</p> : null}
      <HomeFigures label={title} figures={read} />
      <FoldedFigures figures={read} names={zero} />
    </>
  );
}
