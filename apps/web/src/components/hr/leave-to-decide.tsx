import type { LeaveToDecideDto } from '@shakti/contracts';
import { PlainTable } from '@shakti/ui/plain-table';
import { getTranslations } from 'next-intl/server';
import Link from 'next/link';
import { dayWithName } from '../../screens/calendar-days';
import { anyOf } from '../../screens/goes-to';
import { leaveRequestHref } from '../../screens/leave';
import { LeaveDays } from './leave-days';
import { ApproveLeave } from './leave-questions';

/** The days of leave as one phrase: "Mon 21-12-2026 to Tue 22-12-2026". */
export async function leaveSpan(): Promise<(from: string, to: string) => string> {
  const t = await getTranslations('leaveToDecide.strip');
  return (from, to) =>
    from === to ? dayWithName(from) : t('span', { from: dayWithName(from), to: dayWithName(to) });
}

/** What approving leave says under its question. */
export async function approveDetail(
  r: Pick<LeaveToDecideDto, 'leaveTypeName' | 'fromDate' | 'toDate' | 'leftAfter' | 'balance'>,
): Promise<string> {
  const [t, span] = await Promise.all([getTranslations('leaveToDecide.approve'), leaveSpan()]);
  const words = { type: r.leaveTypeName, span: span(r.fromDate, r.toDate) };
  return r.leftAfter < 0
    ? t('detailBelow', { ...words, over: Math.abs(r.leftAfter) })
    : t('detail', { ...words, after: r.leftAfter, balance: r.balance });
}

/** Who else is away on the days, as names; none when nobody is. */
export async function othersAwayWords(
  away: LeaveToDecideDto['othersAway'],
): Promise<string | undefined> {
  if (away.count === 0) return undefined;
  const t = await getTranslations('leaveToDecide');
  const names = new Intl.ListFormat('en-IN').format(away.names);
  const more = away.count - away.names.length;
  return more > 0 ? t('someoneMore', { names, count: more }) : t('someone', { names });
}

/** The leave that waits for the reader's answer, the first to begin first. */
export async function LeaveToDecide({
  rows,
  companies,
  plans,
}: {
  rows: readonly LeaveToDecideDto[];
  /** The companies' names, when the reader decides for several. */
  companies: Readonly<Record<number, string>> | undefined;
  /** The reader plans visits (`ApproveLeave`). */
  plans: boolean;
}) {
  const t = await getTranslations('leaveToDecide');
  const words = new Map(
    await Promise.all(
      rows.map(
        async (r) =>
          [
            r.id,
            { detail: await approveDetail(r), away: await othersAwayWords(r.othersAway) },
          ] as const,
      ),
    ),
  );
  return (
    <PlainTable
      caption={t('caption')}
      columns={[
        {
          id: 'person',
          header: t('person'),
          primary: true,
          cell: (r) => (
            <>
              <Link href={leaveRequestHref(r.id)} className="font-medium">
                {r.employeeName}
              </Link>
              {companies === undefined ? null : (
                <span className="text-text-muted text-body-dense block font-normal">
                  {companies[r.entityId] ?? ''}
                </span>
              )}
              {r.yours || r.goesTo.length === 0 ? null : (
                <span className="text-text-muted text-body-dense block font-normal wrap-anywhere">
                  {t('goesTo', { names: anyOf(r.goesTo) })}
                </span>
              )}
            </>
          ),
        },
        {
          id: 'dates',
          header: t('dates'),
          cell: (r) => (
            <>
              <span className="block">
                <LeaveDays from={r.fromDate} to={r.toDate} />
              </span>
              <span className="text-text-muted text-body-dense block">{r.leaveTypeName}</span>
            </>
          ),
        },
        {
          id: 'days',
          header: t('days'),
          align: 'end',
          numeric: true,
          cell: (r) => r.days,
        },
        {
          id: 'after',
          header: t('after'),
          cell: (r) => (
            <>
              {r.leftAfter < 0 ? (
                <span className="text-danger">{t('below', { over: Math.abs(r.leftAfter) })}</span>
              ) : (
                t('afterOf', { after: r.leftAfter, balance: r.balance })
              )}
              {r.otherWaitingDays === 0 ? null : (
                <span className="text-text-muted text-body-dense block">
                  {t('otherWaiting', { count: r.otherWaitingDays })}
                </span>
              )}
            </>
          ),
        },
        {
          id: 'away',
          header: t('away'),
          cell: (r) => {
            const away = words.get(r.id)?.away;
            return away === undefined ? (
              <span className="text-text-muted">{t('nobody')}</span>
            ) : (
              // Words that wrap, not a badge: a long name in one line widens a phone's page.
              <span className="text-warning font-medium wrap-anywhere">{away}</span>
            );
          },
        },
      ]}
      rows={rows}
      rowKey={(r) => r.id}
      actions={{
        label: t('actions'),
        cell: (r) =>
          r.canApprove ? (
            <ApproveLeave
              id={r.id}
              person={r.employeeName}
              days={r.days}
              detail={words.get(r.id)?.detail ?? ''}
              plans={plans}
            />
          ) : (
            <span className="text-text-muted text-body-dense">{t('someoneElse')}</span>
          ),
      }}
    />
  );
}
