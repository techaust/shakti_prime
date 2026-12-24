import type { LeaveScreenDto, MyAttendanceMonthDto, MyExpensesDto } from '@shakti/contracts';
import { Button } from '@shakti/ui';
import { Facts } from '@shakti/ui/facts';
import { AttendanceIcon, ExpensesIcon } from '@shakti/ui/icons';
import { Section } from '@shakti/ui/section';
import { TodoItem, TodoList } from '@shakti/ui/todo-list';
import { getTranslations } from 'next-intl/server';
import Link from 'next/link';
import type { ReactNode } from 'react';
import type { ActionResult } from '../../actions/result';
import { istDate, istTime } from '../../screens/attendance';
import { dayWithName, monthName } from '../../screens/calendar-days';
import { formatDate, formatRupees } from '../../screens/format';
import {
  claimsToDo,
  daysWithoutCheckOut,
  MY_LEAVE_HREF,
  MY_CLAIMS_HREF,
  myAttendanceHref,
  myClaimHref,
} from '../../screens/my-work';
import { firstFailure } from '../../screens/result';
import { ReadFailed } from '../screens/read-failed';
import { CorrectDay } from './correct-day';

// The parts of My work's Overview. Each waits for its own read, so one that fails, or is slow,
// leaves the others as they are.

interface Reads {
  months: Promise<ActionResult<MyAttendanceMonthDto>[]>;
  leave: Promise<ActionResult<LeaveScreenDto>>;
  claims: Promise<ActionResult<MyExpensesDto>>;
}

/** Under the title: the day, and whether the person has come in. */
export async function TodayLine({ months, today }: Pick<Reads, 'months'> & { today: string }) {
  const t = await getTranslations('myWork.today');
  const day = dayWithName(today, 'long');
  const [month] = await months;
  const now = month?.ok === true ? month.data.days.find((d) => d.date === today) : undefined;
  if (now === undefined) return t('plain', { day });
  if (now.firstInAt !== null) {
    const time = istTime(now.firstInAt);
    const first = now.checkIns.find((c) => c.occurredAt === now.firstInAt);
    if (first?.atSite === true) return t('cameInAtSite', { day, time });
    return first?.placeName == null
      ? t('cameIn', { day, time })
      : t('cameInAt', { day, time, place: first.placeName });
  }
  switch (now.status) {
    case 'waiting_review':
      return t('waiting', { day });
    case 'on_leave':
      return t('onLeave', { day });
    case 'holiday':
      return t('holiday', { day });
    case 'weekly_off':
      return t('dayOff', { day });
    default:
      return t('notIn', { day });
  }
}

/** What waits for the person: days with no check-out, claims turned down and claims not sent. */
export async function ForYouToDo({
  months: asked,
  claims: askedClaims,
  today,
}: Pick<Reads, 'months' | 'claims'> & { today: string }) {
  const [t, months, claims] = await Promise.all([
    getTranslations('myWork.overview'),
    asked,
    askedClaims,
  ]);
  const failure = firstFailure(...months, claims);
  const days = daysWithoutCheckOut(months.flatMap((m) => (m.ok ? [m.data] : [])));
  const waiting = claims.ok ? claimsToDo(claims.data, today) : [];
  const count = days.length + waiting.length;
  return (
    <Section title={t('toDo')} {...(count === 0 ? {} : { note: String(count) })}>
      {failure === undefined ? null : <ReadFailed title={t('toDoFailed')} failure={failure} />}
      {count === 0 && failure === undefined ? (
        <p className="text-text-muted">{t('nothing')}</p>
      ) : null}
      {count === 0 ? null : (
        <TodoList label={t('toDoLabel')}>
          {days.map(({ day, employeeId }) => (
            <TodoItem
              key={day.date}
              icon={<AttendanceIcon />}
              title={t('noCheckOut', { day: dayWithName(day.date, 'long') })}
              detail={t(day.status === 'half_day' ? 'noCheckOutNote' : 'noCheckOutPlain')}
              action={<CorrectDay employeeId={employeeId} day={day} />}
            />
          ))}
          {waiting.map((item) => {
            const { claim } = item;
            const total = formatRupees(claim.total);
            const started = istDate(claim.createdAt);
            return item.kind === 'draft' ? (
              <TodoItem
                key={claim.id}
                icon={<ExpensesIcon />}
                title={t('notSent')}
                detail={t('notSentNote', {
                  count: claim.lines.length,
                  total,
                  day: formatDate(claim.updatedAt),
                })}
                action={
                  <Button asChild variant="secondary" size="sm">
                    <Link href={myClaimHref(claim.id)} aria-label={t('finishLabel', { total })}>
                      {t('finish')}
                    </Link>
                  </Button>
                }
              />
            ) : (
              <TodoItem
                key={claim.id}
                icon={<ExpensesIcon />}
                title={t('turnedDown', { day: formatDate(started) })}
                detail={t('turnedDownNote', {
                  reason: endedSentence(item.progress.rejectionReason ?? ''),
                  total,
                })}
                action={
                  <Button asChild variant="secondary" size="sm">
                    <Link
                      href={myClaimHref(claim.id)}
                      aria-label={t('openLabel', { day: formatDate(started) })}
                    >
                      {t('open')}
                    </Link>
                  </Button>
                }
              />
            );
          })}
        </TodoList>
      )}
    </Section>
  );
}

/** What a person wrote, closed with a full stop where another sentence follows it. */
const endedSentence = (words: string) =>
  /[.!?…]$/.test(words) || words === '' ? words : `${words}.`;

/** What leave is left, by kind, in each company whose staff list has the person. */
export async function LeaveLeft({
  leave: asked,
  companies,
}: Pick<Reads, 'leave'> & { companies: Readonly<Record<number, string>> }) {
  const [t, words, leave] = await Promise.all([
    getTranslations('myWork.overview'),
    getTranslations('myWork'),
    asked,
  ]);
  const link = <Link href={MY_LEAVE_HREF}>{words('yourLeave')}</Link>;
  if (!leave.ok) {
    return (
      <Section title={t('leaveLeft')}>
        <Failed title={t('leaveFailed')} answer={leave} />
      </Section>
    );
  }
  const { own, balances } = leave.data;
  if (own.length === 0) return <NotOnStaff title={t('leaveLeft')} />;
  return own.map((record, i) => {
    const kinds = balances.filter((b) => b.employeeId === record.id);
    return (
      <Section
        key={record.id}
        title={
          own.length > 1
            ? t('leaveLeftIn', { company: companies[record.entityId] ?? '' })
            : t('leaveLeft')
        }
        {...(i === 0 ? { link } : {})}
      >
        {kinds.length === 0 ? (
          <p className="text-text-muted">{t('noLeaveKinds')}</p>
        ) : (
          <Facts
            items={kinds.map((b) => ({
              id: b.leaveTypeId,
              label: b.leaveTypeName,
              value: words('days', { count: b.days }),
              numeric: true,
            }))}
          />
        )}
      </Section>
    );
  });
}

/** The month so far in numbers, as the attendance read counts them. */
export async function MonthSoFar({ months, month }: Pick<Reads, 'months'> & { month: string }) {
  const [t, words, [read]] = await Promise.all([
    getTranslations('myWork.overview'),
    getTranslations('myWork'),
    months,
  ]);
  const title = t('month', { month: monthName(month).split(' ')[0] ?? '' });
  if (read === undefined) return null;
  if (!read.ok) {
    return (
      <Section title={title}>
        <Failed title={t('monthFailed')} answer={read} />
      </Section>
    );
  }
  const { totals, workingDays } = read.data;
  if (totals === null || workingDays === null) return <NotOnStaff title={title} />;
  const days = (count: number) => words('days', { count });
  const rest = [
    { id: 'halfDays', count: totals.halfDays },
    { id: 'late', count: totals.late },
    { id: 'onLeave', count: totals.onLeave },
    { id: 'absent', count: totals.absent },
    { id: 'waiting', count: totals.waitingReview },
  ] as const;
  return (
    <Section title={title} link={<Link href={myAttendanceHref()}>{words('yourDays')}</Link>}>
      <Facts
        items={[
          {
            id: 'present',
            label: t('present'),
            value: t('presentOf', { days: totals.daysPresent, count: workingDays }),
            numeric: true,
          },
          // Half days and check-ins that wait are said when there are some.
          ...rest
            .filter(({ id, count }) => count > 0 || (id !== 'halfDays' && id !== 'waiting'))
            .map(({ id, count }) => ({ id, label: t(id), value: days(count), numeric: true })),
        ]}
      />
    </Section>
  );
}

/** Money on its way to the person: the claims approved and not paid yet. */
export async function MoneyToYou({ claims: asked }: Pick<Reads, 'claims'>) {
  const [t, words, claims] = await Promise.all([
    getTranslations('myWork.overview'),
    getTranslations('myWork'),
    asked,
  ]);
  if (!claims.ok) {
    return (
      <Section title={t('money')}>
        <Failed title={t('moneyFailed')} answer={claims} />
      </Section>
    );
  }
  const { toPay } = claims.data;
  return (
    <Section title={t('money')} link={<Link href={MY_CLAIMS_HREF}>{words('yourClaims')}</Link>}>
      {toPay.claims === 0 ? (
        <p className="text-text-muted">{t('noMoney')}</p>
      ) : (
        <Facts
          items={[
            {
              id: 'claims',
              label: t('toPay', { count: toPay.claims }),
              value: formatRupees(toPay.total),
              numeric: true,
            },
          ]}
        />
      )}
    </Section>
  );
}

function Failed({ title, answer }: { title: string; answer: ActionResult<unknown> }): ReactNode {
  const failure = firstFailure(answer);
  return failure === undefined ? null : <ReadFailed title={title} failure={failure} />;
}

/** In place of a person's days or leave while no staff list has them. */
async function NotOnStaff({ title }: { title: string }) {
  const t = await getTranslations('myWork.notOnStaff');
  return (
    <Section title={title}>
      <p className="text-text-muted">{t('note')}</p>
    </Section>
  );
}
