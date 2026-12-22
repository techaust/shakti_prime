'use client';

import type { DispatchListDto } from '@shakti/contracts';
import { Button } from '@shakti/ui';
import { useTranslations } from 'next-intl';
import { useState } from 'react';
import { listDispatches } from '../../actions/dispatch';
import type { DispatchView } from '../../screens/dispatch';
import { FailureMessage } from '../screens/failure';
import { useQuery } from '../screens/use-command';
import { DispatchTable } from './dispatch-table';

/**
 * One section of a company's dispatches (docs/03-roadmap-appendix/phase3.md §8.1): how many wait in
 * a section that is work to do, the oldest first, and the next page added below until every one is
 * shown.
 */
export function DispatchList({
  initial,
  entityId,
  view,
}: {
  initial: DispatchListDto;
  entityId: number;
  view: DispatchView;
}) {
  const t = useTranslations('dispatch');
  const common = useTranslations('common');
  const [rows, setRows] = useState(initial.items);
  const [next, setNext] = useState(initial.next);
  const { load, pending, failure } = useQuery<DispatchListDto>();
  return (
    <div className="flex flex-col gap-3">
      {view === 'delivered_today' || !initial.waiting ? null : (
        <p className="text-text-muted text-sm">
          {t(`waiting.${view}`, { count: initial.waiting })}
        </p>
      )}
      <DispatchTable rows={rows} caption={t(`views.${view}`)} empty={t(`empty.${view}`)} />
      <FailureMessage failure={failure} />
      {next === null ? null : (
        <div>
          <Button
            variant="secondary"
            pending={pending}
            onClick={() => {
              load(
                () => listDispatches({ entityId, view, limit: 50, after: next }),
                (page) => {
                  setRows((current) => [...current, ...page.items]);
                  setNext(page.next);
                },
              );
            }}
          >
            {common('loadMore')}
          </Button>
        </div>
      )}
    </div>
  );
}
