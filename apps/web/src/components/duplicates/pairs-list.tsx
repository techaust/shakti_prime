'use client';

import type { DuplicatePageDto, DuplicateRowDto } from '@shakti/contracts';
import { Button, EmptyState, StatusBadge } from '@shakti/ui';
import { PlainTable, type PlainTableColumn } from '@shakti/ui/plain-table';
import { useTranslations } from 'next-intl';
import Link from 'next/link';
import { listDuplicates } from '../../actions/duplicates';
import { formatCount } from '../../screens/format-count';
import { pairHref, sureness } from '../../screens/pairs';
import { PartFailure, SignalPlace } from '../calling/signal';
import { ListFoot } from '../screens/list-foot';
import { usePages } from '../screens/use-pages';
import { useReasonWords } from './pair-words';

/**
 * The pairs that may be one record, the surest first: a view of the customers list
 * (docs/runs/phase7/vs-customers.md, point 14). Each opens on a page of its own, where the two
 * stand side by side; pairs of leads are in the same list.
 */
export function PairsList({
  initial,
  companies,
}: {
  initial: DuplicatePageDto;
  companies: Readonly<Record<number, string>> | undefined;
}) {
  const t = useTranslations('pairs');
  const why = useReasonWords();
  const pages = usePages(initial, (cursor) => listDuplicates({ limit: 25, cursor }));
  const both = (row: DuplicateRowDto) => ({
    first: row.first.accountName,
    second: row.second.accountName,
  });
  const sure = (row: DuplicateRowDto) => {
    const { key, tone } = sureness(row.confidence);
    return <StatusBadge tone={tone}>{t(`sure.${key}`)}</StatusBadge>;
  };
  const columns: PlainTableColumn<DuplicateRowDto>[] = [
    {
      id: 'two',
      header: t('columns.two'),
      primary: true,
      cell: (row) => (
        <span className="flex min-w-0 flex-col items-start gap-0.5">
          <Link
            href={pairHref(row.entityId, row.id)}
            className="font-semibold underline-offset-4 hover:underline"
          >
            {t('and', both(row))}
          </Link>
          <span className="text-text-muted text-body-dense font-normal">
            {[
              row.kind === 'customer'
                ? t('customers')
                : t('leads', { work: row.first.pipelineName ?? '' }),
              companies?.[row.entityId],
            ]
              .filter((part) => part !== undefined)
              .join(', ')}
          </span>
        </span>
      ),
    },
    { id: 'why', header: t('columns.why'), phonePlace: 'own', phoneLabel: null, cell: why },
    { id: 'sure', header: t('columns.sure'), phonePlace: 'line', phoneLabel: null, cell: sure },
  ];
  if (pages.items.length === 0) return <EmptyState message={t('empty')} />;
  return (
    <SignalPlace>
      <div className="flex min-w-0 flex-col gap-4">
        <PlainTable
          caption={t('caption')}
          columns={columns}
          rows={pages.items}
          rowKey={(row) => row.id}
          actions={{
            label: t('columns.actions'),
            cell: (row) => (
              <Button asChild variant="secondary" size="sm">
                <Link
                  href={pairHref(row.entityId, row.id)}
                  aria-label={t('compareName', both(row))}
                >
                  {t('compare')}
                </Link>
              </Button>
            ),
          }}
        />
        <PartFailure
          failure={pages.failure}
          {...(pages.more === undefined ? {} : { onRetry: pages.more })}
        />
        <ListFoot
          shown={t('allShown', {
            count: pages.items.length,
            shown: formatCount(pages.items.length),
          })}
          soFar={t('soFar', { shown: formatCount(pages.items.length) })}
          moreLabel={t('showMore')}
          onMore={pages.more}
          pending={pages.pending}
        />
      </div>
    </SignalPlace>
  );
}
