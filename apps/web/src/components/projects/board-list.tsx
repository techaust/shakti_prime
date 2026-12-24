'use client';

import type { ProjectBoardInput, ProjectBoardRowDto } from '@shakti/contracts';
import { StatusBadge } from '@shakti/ui';
import { PlainTable, type PlainTableColumn } from '@shakti/ui/plain-table';
import { useTranslations } from 'next-intl';
import { loadProjectBoard } from '../../actions/project-board';
import { formatDate } from '../../screens/format';
import { waitTone, type ProjectView } from '../../screens/project-list';
import { projectHref } from '../../screens/projects';
import { istTime } from '../../screens/schedule';
import { LoadMore } from './load-more';
import { ProjectName, useProjectName } from './project-name';
import { RowAction } from './row-action';
import { useMoreRows } from './use-more-rows';
import { useWaitingWords } from './use-waiting-words';

/**
 * Needs attention or Going on: each project with the step it is at, what it waits for, its next
 * visit, how long it has waited and the one button that moves it on
 * (docs/runs/phase7/vs-projects.md, point 3). On a phone each is a card.
 */
export function BoardList({
  view,
  first,
  cursor,
  read,
  companies,
}: {
  view: Extract<ProjectView, 'attention' | 'going'>;
  first: readonly ProjectBoardRowDto[];
  cursor: string | null;
  /** What the first page was read by, for the ones after it. */
  read: ProjectBoardInput;
  /** Company names by id, when more than one company is chosen. */
  companies: Readonly<Record<number, string>> | undefined;
}) {
  const t = useTranslations('projects.list');
  const words = useWaitingWords();
  const nameOf = useProjectName();
  const list = useMoreRows({ rows: first, cursor }, async (after) => {
    const page = await loadProjectBoard({ ...read, cursor: after });
    return page.ok
      ? { ok: true, data: { rows: page.data.rows, cursor: page.data.nextCursor } }
      : page;
  });

  const columns: PlainTableColumn<ProjectBoardRowDto>[] = [
    {
      id: 'customer',
      header: t('columns.customer'),
      primary: true,
      cell: (row) => (
        <ProjectName
          project={row}
          href={projectHref(row.entityId, row.id, { from: view })}
          company={companies?.[row.entityId]}
        />
      ),
    },
    {
      id: 'step',
      header: t('columns.step'),
      cell: (row) =>
        row.step.key === null ? (
          t(row.flow === 'surya_ghar' ? 'stepsNotStarted' : 'stepsDone')
        ) : (
          <>
            {words.placeName(row)}
            <span className="text-text-muted text-body-dense block">
              {t('stepOf', { number: row.step.number, total: row.step.total })}
            </span>
          </>
        ),
    },
    {
      id: 'waits',
      header: t('columns.waits'),
      cell: (row) => (
        <span className="flex min-w-0 flex-col items-start gap-1">
          <StatusBadge tone={waitTone(row)}>{words.badge(row)}</StatusBadge>
          <span className="text-text-muted text-body-dense line-clamp-2" data-dynamic>
            {words.line(row)}
          </span>
        </span>
      ),
    },
    {
      id: 'visit',
      header: t('columns.visit'),
      numeric: true,
      cell: ({ nextVisit }) =>
        nextVisit === null ? (
          <span className="text-text-muted">{t('noVisit')}</span>
        ) : (
          <span data-dynamic>
            {formatDate(nextVisit.startsAt)}
            <span className="text-text-muted text-body-dense block whitespace-normal">
              {nextVisit.who === null
                ? istTime(nextVisit.startsAt)
                : t('visitTime', { from: istTime(nextVisit.startsAt), who: nextVisit.who })}
            </span>
          </span>
        ),
    },
    {
      id: 'waiting',
      header: t('columns.waiting'),
      numeric: true,
      cell: (row) => (
        <span className={row.late ? 'text-danger' : undefined} data-dynamic>
          {row.daysWaited === 0 ? t('today') : t('days', { count: row.daysWaited })}
          {row.late ? <span className="text-body-dense block font-medium">{t('late')}</span> : null}
        </span>
      ),
    },
  ];

  return (
    <div className="flex min-w-0 flex-col gap-4">
      <PlainTable
        caption={t(`caption.${view}`)}
        columns={columns}
        rows={list.rows}
        rowKey={(row) => row.id}
        actions={{
          label: t('columns.action'),
          cell: (row) => <RowAction row={row} name={nameOf(row)} from={view} words={words} />,
        }}
      />
      <LoadMore list={list} />
    </div>
  );
}
