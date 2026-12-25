import type { LeaveRequestRowDto, LeaveScreenDto } from '@shakti/contracts';
import { EmptyState, StatusBadge, type StatusTone } from '@shakti/ui';
import { Figure, Figures } from '@shakti/ui/figure';
import { PlainTable, type PlainTableColumn } from '@shakti/ui/plain-table';
import { Section } from '@shakti/ui/section';
import { getTranslations } from 'next-intl/server';
import Link from 'next/link';
import { istDate } from '../../screens/attendance';
import { formatDate } from '../../screens/format';
import { anyOf } from '../../screens/goes-to';
import { LeaveDays } from '../hr/leave-days';
import { TakeBackLeave } from './take-back';

const STATE_TONE = {
  requested: 'warning',
  approved: 'success',
  rejected: 'danger',
  cancelled: 'neutral',
} as const satisfies Record<LeaveRequestRowDto['state'], StatusTone>;

/**
 * A person's leave in one company (docs/runs/phase7/vs-people.md point 14): what is left of each
 * kind, and what they asked for with its answer.
 */
export async function MyLeave({
  screen,
  record,
  company,
}: {
  screen: LeaveScreenDto;
  record: LeaveScreenDto['own'][number];
  /** The company's name, for a person on the staff of several. */
  company: string | undefined;
}) {
  const t = await getTranslations('myWork.leave');
  const words = await getTranslations('myWork');
  const kinds = screen.balances.filter((b) => b.employeeId === record.id);
  const requests = screen.requests.filter((r) => r.employeeId === record.id);
  return (
    <>
      <Section
        title={
          company === undefined
            ? words('overview.leaveLeft')
            : words('overview.leaveLeftIn', { company })
        }
        link={<Link href={`/hr/people/${record.id}`}>{t('record')}</Link>}
      >
        {kinds.length === 0 ? (
          <p className="text-text-muted">{t('noKinds')}</p>
        ) : (
          <Figures>
            {kinds.map((b) => (
              <Figure
                key={b.leaveTypeId}
                label={b.leaveTypeName}
                value={words('days', { count: b.days })}
                comparison={{
                  text: t(b.days > 0 ? 'left' : b.days < 0 ? 'leftBelow' : 'leftNone'),
                  sense: b.days < 0 ? 'worse' : 'same',
                }}
              />
            ))}
          </Figures>
        )}
      </Section>
      <Section title={company === undefined ? t('asked.title') : t('asked.titleIn', { company })}>
        {requests.length === 0 ? (
          <EmptyState title={t('asked.emptyTitle')} message={t('asked.emptyNote')} />
        ) : (
          <AskedFor rows={requests} goesTo={record.goesTo} />
        )}
      </Section>
    </>
  );
}

async function AskedFor({
  rows,
  goesTo,
}: {
  rows: readonly LeaveRequestRowDto[];
  goesTo: readonly string[];
}) {
  const t = await getTranslations('myWork.leave');
  const words = await getTranslations('myWork');
  const columns: PlainTableColumn<LeaveRequestRowDto>[] = [
    {
      id: 'dates',
      header: t('asked.dates'),
      primary: true,
      cell: (r) => (
        <span className="font-medium">
          <LeaveDays from={r.fromDate} to={r.toDate} />
        </span>
      ),
    },
    {
      id: 'kind',
      header: t('asked.kind'),
      cell: (r) => <span className="whitespace-nowrap">{r.leaveTypeName}</span>,
    },
    {
      id: 'days',
      header: t('asked.days'),
      align: 'end',
      numeric: true,
      cell: (r) => words('days', { count: r.days }),
    },
    {
      id: 'answer',
      header: t('asked.answer'),
      cell: (r) => <Answer request={r} goesTo={goesTo} />,
    },
  ];
  return (
    <PlainTable
      caption={t('asked.caption')}
      columns={columns}
      rows={rows}
      rowKey={(r) => r.id}
      {...(rows.some((r) => r.canTakeBack)
        ? {
            actions: {
              label: t('asked.actions'),
              cell: (r: LeaveRequestRowDto) =>
                r.canTakeBack ? <TakeBackLeave request={r} /> : null,
            },
          }
        : {})}
    />
  );
}

/** Who answers it now, what was answered and when, or why it ended early or was cancelled. */
async function Answer({
  request: r,
  goesTo,
}: {
  request: LeaveRequestRowDto;
  goesTo: readonly string[];
}) {
  const t = await getTranslations('myWork.leave');
  const cancelled = r.state === 'cancelled' && r.withdrawnAt !== null;
  const early =
    r.state === 'approved' && r.approvedToDate !== null
      ? t('endedEarly', { day: formatDate(r.toDate), was: formatDate(r.approvedToDate) })
      : undefined;
  const waitsFor =
    r.state !== 'requested'
      ? undefined
      : goesTo.length === 0
        ? t('goesToNobody')
        : t('goesTo', { names: anyOf(goesTo) });
  const reason = r.withdrawReason ?? r.decisionNote;
  const at = r.withdrawnAt ?? r.decidedAt;
  return (
    <>
      <StatusBadge tone={STATE_TONE[r.state]}>
        {t(`state.${cancelled ? 'withdrawn' : r.state}`)}
      </StatusBadge>
      {waitsFor === undefined && early === undefined && reason === null && at === null ? null : (
        <span className="text-text-muted text-body-dense block">
          {[
            waitsFor,
            early,
            at === null ? null : t('asked.on', { day: formatDate(istDate(at)) }),
            reason,
          ]
            .filter(Boolean)
            .join(' ')}
        </span>
      )}
    </>
  );
}
