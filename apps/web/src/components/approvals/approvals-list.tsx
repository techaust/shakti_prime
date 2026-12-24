'use client';

import type { ApprovalsQueueInput, ApprovalsRowDto, ApprovalsSide } from '@shakti/contracts';
import { Button, StatusBadge } from '@shakti/ui';
import { keepDates } from '@shakti/ui/keep-dates';
import { PlainTable, type PlainTableColumn } from '@shakti/ui/plain-table';
import type { Route } from 'next';
import { useTranslations } from 'next-intl';
import Link from 'next/link';
import { loadApprovalsQueue } from '../../actions/approvals';
import { paperHref, type ApprovalsFilters } from '../../screens/approvals';
import { formatTime } from '../../screens/format';
import { daysBetween, istDay } from '../../screens/ist';
import { projectFormHref, projectHref } from '../../screens/projects';
import { AskPapers } from '../projects/ask-papers';
import { LoadMore } from '../projects/load-more';
import { ProjectName, useProjectName } from '../projects/project-name';
import { useMoreRows } from '../projects/use-more-rows';
import { useRowWords } from './use-row-words';

/** Where a row's button leads; the ask is made where it stands. */
function actionHref(row: ApprovalsRowDto, filters: ApprovalsFilters): Route | undefined {
  const { entityId, projectId } = row;
  switch (row.action) {
    case 'put_right':
    case 'send':
      return projectFormHref(entityId, projectId, 'send');
    case 'record_answer':
      return projectFormHref(entityId, projectId, 'answer');
    case 'sign_off':
      return projectHref(entityId, projectId, { tab: 'checks' });
    case 'file_papers':
      return paperHref({ entityId, intakeId: row.id }, filters);
    default:
      return undefined;
  }
}

/**
 * Papers and approvals, the longest waiting first: whose they are, what they are, since when, and
 * the one button that deals with each (docs/runs/phase7/vs-visits.md, point 11).
 */
export function ApprovalsList({
  side,
  first,
  cursor,
  read,
  filters,
  today,
  companies,
}: {
  side: ApprovalsSide;
  first: readonly ApprovalsRowDto[];
  cursor: string | null;
  /** What the first page was read by, for the ones after it. */
  read: ApprovalsQueueInput;
  filters: ApprovalsFilters;
  /** Today in India, as the server has it. */
  today: string;
  /** Company names by id, when the list holds more than one company's. */
  companies: Readonly<Record<number, string>> | undefined;
}) {
  const t = useTranslations('approvals');
  const asks = useTranslations('projects.waiting.button');
  const documents = useTranslations('documents.requirement');
  const wordsOf = useRowWords();
  const nameOf = useProjectName();
  const list = useMoreRows({ rows: first, cursor }, async (after) => {
    const page = await loadApprovalsQueue({ ...read, cursor: after });
    return page.ok
      ? { ok: true, data: { rows: page.data.rows, cursor: page.data.nextCursor } }
      : page;
  });

  const columns: PlainTableColumn<ApprovalsRowDto>[] = [
    {
      id: 'customer',
      header: t('list.customer'),
      primary: true,
      cell: (row) => (
        <ProjectName
          project={row}
          href={projectHref(row.entityId, row.projectId)}
          company={companies?.[row.entityId]}
        />
      ),
    },
    {
      id: 'what',
      header: t('list.what'),
      phoneLabel: null,
      phonePlace: 'own',
      cell: (row) => {
        const { what, badge, tone, about, dated } = wordsOf(row);
        return (
          <span className="flex min-w-0 flex-col gap-0.5 [overflow-wrap:anywhere]">
            <span className="flex flex-wrap items-center gap-x-2 gap-y-1">
              <span className="font-medium">{what}</span>
              <StatusBadge tone={tone}>{badge}</StatusBadge>
            </span>
            <span
              className="text-text-muted text-body-dense line-clamp-2"
              data-dynamic={dated ? '' : undefined}
            >
              {keepDates(about)}
            </span>
          </span>
        );
      },
    },
    {
      id: 'since',
      header: t(side === 'todo' ? 'list.since' : 'list.waited'),
      numeric: true,
      phoneLabel: null,
      cell: ({ since }) => {
        const days = daysBetween(istDay(new Date(since)), today);
        return (
          <span data-dynamic>
            {days <= 0
              ? t('list.today', { time: formatTime(since) })
              : t('list.days', { count: days })}
          </span>
        );
      },
    },
  ];

  function action(row: ApprovalsRowDto) {
    if (row.action === null) return null;
    const { what } = wordsOf(row);
    const name = nameOf(row);
    if (row.kind === 'customer_asked') {
      return (
        <AskPapers
          size="sm"
          variant="secondary"
          label={asks('named', { action: asks('ask'), name })}
          asked={{
            entityId: row.entityId,
            projectId: row.projectId,
            stepKey: row.stepKey,
            customer: row.customerName,
            papers: what,
            notAsked: row.leftOut.map((key) => documents(key)).join(', '),
          }}
        />
      );
    }
    const href = actionHref(row, filters);
    if (href === undefined) return null;
    const label = t(`button.${row.action}`);
    return (
      <Button asChild size="sm" variant="secondary">
        <Link href={href} aria-label={t('button.named', { action: label, name, what })}>
          {label}
        </Link>
      </Button>
    );
  }

  return (
    <div className="flex min-w-0 flex-col gap-4">
      <PlainTable
        caption={t(side === 'todo' ? 'list.todoCaption' : 'list.waitingCaption')}
        columns={columns}
        rows={list.rows}
        rowKey={(row) => `${row.kind}:${row.id}`}
        actions={{ label: t('list.action'), cell: action }}
      />
      <LoadMore list={list} />
    </div>
  );
}
