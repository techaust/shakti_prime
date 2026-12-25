'use client';

import type { FinishedProjectDto, FinishedProjectsInput } from '@shakti/contracts';
import { CardList, StatusBadge } from '@shakti/ui';
import { PlainTable, type PlainTableColumn } from '@shakti/ui/plain-table';
import { useTranslations } from 'next-intl';
import { loadFinishedProjects } from '../../actions/project-board';
import { PROJECT_ORDER_CANCELLED_REASON } from '../../screens/contract-values';
import { formatDate } from '../../screens/format';
import { PROJECT_STATE_TONE, projectHref } from '../../screens/projects';
import { LoadMore } from './load-more';
import { ProjectName } from './project-name';
import { useMoreRows } from './use-more-rows';

/** Finished: the completed and the cancelled projects, the newest first, with why one was cancelled. */
export function FinishedList({
  first,
  cursor,
  read,
  companies,
}: {
  first: readonly FinishedProjectDto[];
  cursor: string | null;
  read: FinishedProjectsInput;
  companies: Readonly<Record<number, string>> | undefined;
}) {
  const t = useTranslations('projects');
  const list = useMoreRows({ rows: first, cursor }, async (after) => {
    const page = await loadFinishedProjects({ ...read, cursor: after });
    return page.ok
      ? { ok: true, data: { rows: page.data.items, cursor: page.data.nextCursor } }
      : page;
  });
  const named = (row: FinishedProjectDto) => (
    <ProjectName
      project={row}
      href={projectHref(row.entityId, row.id, { from: 'finished' })}
      company={companies?.[row.entityId]}
    />
  );
  const result = (row: FinishedProjectDto) => (
    <span className="flex min-w-0 flex-col items-start gap-1">
      <StatusBadge tone={PROJECT_STATE_TONE[row.state]}>
        {t(`finishedView.${row.state}`)}
      </StatusBadge>
      {row.cancelReason === null ? null : (
        <span className="text-text-muted text-body-dense line-clamp-2">
          {row.cancelReason === PROJECT_ORDER_CANCELLED_REASON
            ? t('finishedView.withOrder')
            : row.cancelReason}
        </span>
      )}
    </span>
  );
  const ended = (row: FinishedProjectDto) => <span data-dynamic>{formatDate(row.endedAt)}</span>;
  const columns: PlainTableColumn<FinishedProjectDto>[] = [
    {
      id: 'customer',
      header: t('list.columns.customer'),
      primary: true,
      cell: named,
    },
    {
      id: 'result',
      header: t('list.columns.result'),
      cell: result,
    },
    {
      id: 'manager',
      header: t('list.columns.manager'),
      cell: (row) => row.ownerName ?? t('page.ownerNone'),
    },
    {
      id: 'ended',
      header: t('list.columns.ended'),
      numeric: true,
      cell: ended,
    },
  ];
  return (
    <div className="flex min-w-0 flex-col gap-4">
      <div className="max-md:hidden">
        <PlainTable
          caption={t('list.caption.finished')}
          columns={columns}
          rows={list.rows}
          rowKey={(row) => row.id}
        />
      </div>
      <CardList
        label={t('list.caption.finished')}
        items={list.rows.map((row) => ({
          key: row.id,
          title: named(row),
          fields: [
            {
              id: 'result',
              label: t('list.columns.result'),
              labelHidden: true,
              value: result(row),
            },
            {
              id: 'ended',
              label: t('list.columns.ended'),
              labelHidden: true,
              place: 'end',
              value: ended(row),
            },
          ],
        }))}
      />
      <LoadMore list={list} />
    </div>
  );
}
