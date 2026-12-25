import type { LeaveToDecideDto } from '@shakti/contracts';
import { Section } from '@shakti/ui/section';
import { getTranslations } from 'next-intl/server';
import { readLeaveAway } from '../../actions/hr';
import { WEEKDAYS } from '../../screens/calendar-days';
import { formatDate } from '../../screens/format';
import { awayInWeeks, twoWeeksFrom } from '../../screens/leave';
import { firstFailure } from '../../screens/result';
import { ReadFailed } from '../screens/read-failed';
import { leaveSpan } from './leave-to-decide';

const LOOK = {
  approved: 'bg-accent',
  waits: 'border-warning bg-warning-soft border-2',
} as const;

/** The strip's columns: the name over the days, and beside them where the strip has the room. */
const COLUMNS =
  'grid grid-cols-[repeat(14,minmax(0,1fr))] gap-x-0.5 gap-y-1 @xl:grid-cols-[9rem_repeat(14,minmax(0,1fr))]';

/**
 * Who is away in two weeks, a row a person and a square a day, of the people the reader may see. It
 * says that somebody is away and never what kind of leave it is. A screen reader is told each
 * person's days as a sentence, not square by square.
 */
export async function AwayStrip({
  entityId,
  around,
  today,
  waiting,
  title,
}: {
  entityId: number;
  /** A day of the first of the two weeks. */
  around: string;
  today: string;
  /** What waits for the reader, of which this company's shows as asked for. */
  waiting: readonly LeaveToDecideDto[];
  title: string;
}) {
  const days = twoWeeksFrom(around);
  const [first = around, last = around] = [days[0], days.at(-1)];
  const [t, span, read] = await Promise.all([
    getTranslations('leaveToDecide.strip'),
    leaveSpan(),
    readLeaveAway({ entityId, fromDate: first, toDate: last }),
  ]);
  const failure = firstFailure(read);
  if (!read.ok) {
    return failure === undefined ? null : <ReadFailed title={t('failed')} failure={failure} />;
  }
  const people = awayInWeeks(
    days,
    read.data.people,
    waiting.filter((r) => r.entityId === entityId),
  );
  // The read names so many people at most and counts them all; the ones it names are all shown.
  const more = read.data.peopleCount - new Set(read.data.people.map((p) => p.employeeId)).size;
  return (
    <Section title={title} note={t('span', { from: formatDate(first), to: formatDate(last) })}>
      {people.length === 0 ? (
        <p className="text-text-muted">{t('nobody')}</p>
      ) : (
        <div className="@container flex max-w-3xl flex-col gap-3">
          <div aria-hidden className={`${COLUMNS} text-text-muted text-caption text-center`}>
            <span className="hidden @xl:block" />
            {days.map((day, i) => (
              <span
                key={day}
                className={
                  day === today ? 'border-accent text-accent-text border-b-2 font-semibold' : ''
                }
              >
                <span className="block">{WEEKDAYS[i % 7]?.short.charAt(0)}</span>
                <span className="block tabular-nums">{Number(day.slice(8))}</span>
              </span>
            ))}
          </div>
          <ul className="flex flex-col gap-1.5">
            {people.map((person) => (
              <li key={person.employeeId}>
                <span className="sr-only">
                  {person.spells
                    .map((s) =>
                      t(s.state === 'approved' ? 'saidApproved' : 'saidWaits', {
                        person: person.name,
                        span: span(s.from, s.to),
                      }),
                    )
                    .join('. ')}
                </span>
                <span aria-hidden className={`${COLUMNS} items-center`}>
                  <span className="text-body-dense col-span-full truncate @xl:col-span-1">
                    {person.name}
                  </span>
                  {days.map((day) => {
                    const spell = person.spells.find((s) => s.from <= day && day <= s.to);
                    return (
                      <span
                        key={day}
                        className={`h-5 rounded-sm ${
                          spell === undefined ? 'bg-surface-2' : LOOK[spell.state]
                        }`}
                      />
                    );
                  })}
                </span>
              </li>
            ))}
          </ul>
          <p
            aria-hidden
            className="text-text-muted text-body-dense flex flex-wrap items-center gap-x-4 gap-y-1"
          >
            {(['approved', 'waits'] as const).map((state) => (
              <span key={state} className="flex items-center gap-1.5">
                <span className={`${LOOK[state]} size-3 shrink-0 rounded-sm`} />
                {t(state)}
              </span>
            ))}
          </p>
        </div>
      )}
      {more > 0 ? <p>{t('more', { count: more })}</p> : null}
      {read.data.wholeCompany ? null : <p className="text-text-muted">{t('ofYours')}</p>}
    </Section>
  );
}
