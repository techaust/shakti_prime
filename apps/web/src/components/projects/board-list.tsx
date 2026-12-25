'use client';

import type { ProjectBoardInput, ProjectBoardRowDto } from '@shakti/contracts';
import { CardList, StatusBadge } from '@shakti/ui';
import { PlainTable, type PlainTableColumn } from '@shakti/ui/plain-table';
import { useTranslations } from 'next-intl';
import dynamic from 'next/dynamic';
import { loadProjectBoard } from '../../actions/project-board';
import { formatDate } from '../../screens/format';
import { waitTone, type ProjectView } from '../../screens/project-list';
import { projectHref } from '../../screens/projects';
import { istTime } from '../../screens/visit-links';
import { ProjectName, useProjectName } from './project-name';
import { RowAction } from './row-action';
import { useMoreRows } from './use-more-rows';
import { useWaitingWords, type WaitingWords } from './use-waiting-words';

const LoadMore = dynamic(() => import('./load-more').then((m) => m.LoadMore));

/** What a project waits for: the badge, and the words under it. */
function WaitsFor({ row, words }: { row: ProjectBoardRowDto; words: WaitingWords }) {
  return (
    <span className="flex min-w-0 flex-col items-start gap-1">
      <StatusBadge tone={waitTone(row)}>{words.badge(row)}</StatusBadge>
      <span className="text-text-muted text-body-dense line-clamp-2" data-dynamic>
        {words.line(row)}
      </span>
    </span>
  );
}

/** How long it has waited, and that it is late. */
function Waited({ row }: { row: ProjectBoardRowDto }) {
  const t = useTranslations('projects.list');
  return (
    <span className={row.late ? 'text-danger' : undefined} data-dynamic>
      {row.daysWaited === 0 ? t('today') : t('days', { count: row.daysWaited })}
      {row.late ? <span className="text-body-dense block font-medium">{t('late')}</span> : null}
    </span>
  );
}

/**
 * Needs attention or Going on: each project with the step it is at, what it waits for, its next
 * visit, how long it has waited and the one button that moves it on
 * (docs/runs/phase7/vs-projects.md, point 3). On a phone each is three short
 * lines with the button beside them, so that several stand on the screen at once.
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
      cell: (row) => <WaitsFor row={row} words={words} />,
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
      cell: (row) => <Waited row={row} />,
    },
  ];

  return (
    <div className="flex min-w-0 flex-col gap-4">
      <div className="max-xl:hidden">
        <PlainTable
          caption={t(`caption.${view}`)}
          columns={columns}
          rows={list.rows}
          rowKey={(row) => row.id}
          actions={{
            label: t('columns.action'),
            cell: (row) => (
              <span className="inline-block min-w-38">
                <RowAction row={row} name={nameOf(row)} from={view} words={words} />
              </span>
            ),
          }}
        />
      </div>
      {/* The table's columns do not fit a tablet or a small window, which gets the lines too. */}
      <CardList
        className="md:flex xl:hidden"
        label={t(`caption.${view}`)}
        items={list.rows.map((row) => ({
          key: row.id,
          title: (
            <ProjectName
              project={row}
              href={projectHref(row.entityId, row.id, { from: view })}
              company={companies?.[row.entityId]}
              step={words.placeName(row)}
            />
          ),
          fields: [
            {
              id: 'waits',
              label: t('columns.waits'),
              labelHidden: true,
              value: <WaitsFor row={row} words={words} />,
            },
            {
              id: 'waiting',
              label: t('columns.waiting'),
              labelHidden: true,
              place: 'end',
              value: <Waited row={row} />,
            },
          ],
          actions: <RowAction row={row} name={nameOf(row)} from={view} words={words} />,
        }))}
      />
      <LoadMore list={list} />
    </div>
  );
}
