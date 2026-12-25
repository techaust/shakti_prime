import type {
  AttendanceDayDto,
  AttendanceDayOff,
  LeaveScreenDto,
  MyAttendanceMonthDto,
  MyExpensesDto,
} from '@shakti/contracts';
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
import { dayWithName, monthName, monthOfDay } from '../../screens/calendar-days';
import { formatDate, formatRupees } from '../../screens/format';
import {
  claimsToDo,
  daysToPutRight,
  MY_LEAVE_HREF,
  MY_CLAIMS_HREF,
  myAttendanceHref,
  myClaimHref,
  type OwnDay,
} from '../../screens/my-work';
import { firstFailure } from '../../screens/result';
import { ReadFailed } from '../screens/read-failed';
import { CorrectDay } from './correct-day';

// The parts of My work's Overview. Each waits for its own read, so one that fails, or is slow,
// leaves the others as they are.

interface Reads {
  /** The person's months, a read for each company whose staff list has them. */
  months: Promise<ActionResult<MyAttendanceMonthDto>[]>;
  leave: Promise<ActionResult<LeaveScreenDto>>;
  claims: Promise<ActionResult<MyExpensesDto>>;
}

/** The companies' names, by their number. */
type Companies = Readonly<Record<number, string>>;

const answers = (months: readonly ActionResult<MyAttendanceMonthDto>[]) =>
  months.flatMap((read) => (read.ok ? [read.data] : []));

/** The company a month is of; none while no staff list has the person. */
const companyOf = ({ records, employeeId }: MyAttendanceMonthDto) =>
  records.find((r) => r.employeeId === employeeId)?.entityId;

/** Says which company something is about, to somebody on the staff of several. */
async function inCompanies(months: readonly MyAttendanceMonthDto[], companies: Companies) {
  const t = await getTranslations('myWork');
  const several = months.some((m) => m.records.length > 1);
  return (entityId: number | undefined, said: string) =>
    several && entityId !== undefined
      ? t('inCompany', { company: companies[entityId] ?? '', said })
      : said;
}

/** Under the title: the day, and whether the person has come in, in each of their companies. */
export async function TodayLine({
  months,
  today,
  companies,
}: Pick<Reads, 'months'> & { today: string; companies: Companies }) {
  const t = await getTranslations('myWork.today');
  const read = answers(await months);
  const inCompany = await inCompanies(read, companies);
  return [
    t('plain', { day: dayWithName(today, 'long') }),
    ...read.flatMap((month) => {
      const now = month.days.find((d) => d.date === today);
      const said = now === undefined ? undefined : saidOfToday(t, now);
      return said === undefined ? [] : [inCompany(companyOf(month), said)];
    }),
  ].join(' ');
}

type TodayWords = Awaited<ReturnType<typeof getTranslations<'myWork.today'>>>;

/** What keeps the person from having to come today. */
const saidOfDayOff = (t: TodayWords, dayOff: AttendanceDayOff) =>
  t(dayOff === 'on_leave' ? 'onLeave' : dayOff === 'holiday' ? 'holiday' : 'dayOff');

/** Where the person is today, by the rule their team's day has too (`attendancePresence()`). */
function saidOfToday(t: TodayWords, now: AttendanceDayDto): string | undefined {
  switch (now.presence) {
    case 'in':
    case 'late': {
      const time = istTime(now.firstInAt);
      const first = now.checkIns.find((c) => c.occurredAt === now.firstInAt);
      if (first?.atSite === true) return t('cameInAtSite', { time });
      return first?.placeName == null
        ? t('cameIn', { time })
        : t('cameInAt', { time, place: first.placeName });
    }
    case 'waiting':
      return [...(now.dayOff === null ? [] : [saidOfDayOff(t, now.dayOff)]), t('waiting')].join(
        ' ',
      );
    case 'away':
    case 'day_off':
      return now.dayOff === null ? undefined : saidOfDayOff(t, now.dayOff);
    case 'later':
      return t('later');
    case 'no_shift':
    case 'not_in':
      return t('notIn');
    case null:
      return undefined;
  }
}

/**
 * What waits for the person: days with no check-out, the newest day with nothing recorded, claims
 * turned down and claims not sent.
 */
export async function ForYouToDo({
  months: asked,
  claims: askedClaims,
  today,
  companies,
}: Pick<Reads, 'months' | 'claims'> & { today: string; companies: Companies }) {
  const [t, months, claims] = await Promise.all([
    getTranslations('myWork.overview'),
    asked,
    askedClaims,
  ]);
  const failure = firstFailure(...months, claims);
  const read = answers(months);
  const { noCheckOut, absent } = daysToPutRight(read);
  const [missed, ...missedToo] = absent;
  const inCompany = await inCompanies(read, companies);
  const waiting = claims.ok ? claimsToDo(claims.data, today) : [];
  const count = noCheckOut.length + (missed === undefined ? 0 : 1) + waiting.length;
  return (
    <Section title={t('toDo')} {...(count === 0 ? {} : { note: String(count) })}>
      {failure === undefined ? null : <ReadFailed title={t('toDoFailed')} failure={failure} />}
      {count === 0 && failure === undefined ? (
        <p className="text-text-muted">{t('nothing')}</p>
      ) : null}
      {count === 0 ? null : (
        <TodoList label={t('toDoLabel')}>
          {noCheckOut.map(({ day, employeeId, entityId }) => (
            <TodoItem
              key={`${employeeId}/${day.date}`}
              icon={<AttendanceIcon />}
              title={t('noCheckOut', { day: dayWithName(day.date, 'long') })}
              detail={inCompany(
                entityId,
                t(day.status === 'half_day' ? 'noCheckOutNote' : 'noCheckOutPlain'),
              )}
              action={<CorrectDay employeeId={employeeId} day={day} />}
            />
          ))}
          {missed === undefined ? null : (
            <TodoItem
              key={`${missed.employeeId}/${missed.day.date}`}
              icon={<AttendanceIcon />}
              title={t('missed', { day: dayWithName(missed.day.date, 'long') })}
              detail={
                <>
                  {inCompany(missed.entityId, t('missedNote'))}{' '}
                  {missedToo[0] === undefined
                    ? null
                    : t.rich('missedMore', {
                        count: missedToo.length,
                        a: (chunks) => (
                          <Link
                            className="text-accent-text underline"
                            href={daysOf(missedToo[0], read, today)}
                          >
                            {chunks}
                          </Link>
                        ),
                      })}
                </>
              }
              action={<CorrectDay employeeId={missed.employeeId} day={missed.day} />}
            />
          )}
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

/** The month a day stands in under Attendance, in the company it is of. */
function daysOf(own: OwnDay | undefined, read: readonly MyAttendanceMonthDto[], today: string) {
  if (own === undefined) return myAttendanceHref();
  const month = monthOfDay(own.day.date);
  const first = read[0]?.records[0]?.entityId;
  return myAttendanceHref(
    month === monthOfDay(today) ? undefined : month,
    own.entityId === first ? undefined : String(own.entityId),
  );
}

/** What a person wrote, closed with a full stop where another sentence follows it. */
const endedSentence = (words: string) =>
  /[.!?…]$/.test(words) || words === '' ? words : `${words}.`;

/** What leave is left, by kind, in each company whose staff list has the person. */
export async function LeaveLeft({
  leave: asked,
  companies,
}: Pick<Reads, 'leave'> & { companies: Companies }) {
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

/** The month so far in numbers, as the attendance read counts them, in each of their companies. */
export async function MonthSoFar({
  months,
  month,
  companies,
}: Pick<Reads, 'months'> & { month: string; companies: Companies }) {
  const [t, words, reads] = await Promise.all([
    getTranslations('myWork.overview'),
    getTranslations('myWork'),
    months,
  ]);
  const name = monthName(month).split(' ')[0] ?? '';
  const title = t('month', { month: name });
  // The first read is of this month; one that failed has no month of its own to tell.
  const [first] = reads;
  if (first === undefined) return null;
  if (!first.ok) {
    return (
      <Section title={title}>
        <Failed title={t('monthFailed')} answer={first} />
      </Section>
    );
  }
  const days = (count: number) => words('days', { count });
  return answers(reads)
    .filter((read) => read.month === month)
    .map((read, i) => {
      const { totals, workingDays, leaveDays, records } = read;
      if (totals === null || workingDays === null || leaveDays === null) {
        return <NotOnStaff key={title} title={title} />;
      }
      const entityId = companyOf(read);
      const several = records.length > 1 && entityId !== undefined;
      const rest = [
        { id: 'halfDays', count: totals.halfDays },
        { id: 'late', count: totals.late },
        { id: 'onLeave', count: leaveDays },
        { id: 'absent', count: totals.absent },
        { id: 'waiting', count: totals.waitingReview },
      ] as const;
      return (
        <Section
          key={read.employeeId}
          title={
            several ? t('monthIn', { month: name, company: companies[entityId] ?? '' }) : title
          }
          {...(i === 0 ? { link: <Link href={myAttendanceHref()}>{words('yourDays')}</Link> } : {})}
        >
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
    });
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
