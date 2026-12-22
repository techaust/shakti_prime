'use client';

import type { ReturnListDto } from '@shakti/contracts';
import { Button } from '@shakti/ui';
import { useTranslations } from 'next-intl';
import { useState } from 'react';
import { listReturns } from '../../actions/returns';
import type { ReturnView } from '../../screens/returns';
import { FailureMessage } from '../screens/failure';
import { useQuery } from '../screens/use-command';
import { ReturnTable } from './return-table';

/**
 * One section of a company's returns (docs/03-roadmap-appendix/phase3.md §9.1), of one kind or
 * both: how many are open, the oldest first, and the next page added below until every one is
 * shown.
 */
export function ReturnList({
  initial,
  entityId,
  view,
  kind,
}: {
  initial: ReturnListDto;
  entityId: number;
  view: ReturnView;
  /** One kind only; both when not given. */
  kind?: 'customer' | 'supplier' | undefined;
}) {
  const t = useTranslations('returns');
  const common = useTranslations('common');
  const [rows, setRows] = useState(initial.items);
  const [next, setNext] = useState(initial.next);
  const { load, pending, failure } = useQuery<ReturnListDto>();
  return (
    <div className="flex flex-col gap-3">
      {initial.waiting ? (
        <p className="text-text-muted text-sm">{t('waiting', { count: initial.waiting })}</p>
      ) : null}
      <ReturnTable rows={rows} caption={t(`views.${view}`)} empty={t(`empty.${view}`)} />
      <FailureMessage failure={failure} />
      {next === null ? null : (
        <div>
          <Button
            variant="secondary"
            pending={pending}
            onClick={() => {
              load(
                () =>
                  listReturns({
                    entityId,
                    view,
                    ...(kind === undefined ? {} : { kind }),
                    limit: 50,
                    after: next,
                  }),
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
