import type { HomeLaneDto, HomeMarkDto } from '@shakti/contracts';
import { DayLine, type DayLane, type DayMark } from '@shakti/ui/day-line';
import { join, roomForLinks } from '@shakti/ui/join';
import { getTranslations } from 'next-intl/server';
import type { Route } from 'next';
import Link from 'next/link';
import type { ComponentProps } from 'react';
import { callerQueueHref } from '../../screens/calling';
import { customerHref } from '../../screens/customers';
import { dispatchHref } from '../../screens/dispatch';
import { formatCount, formatTime } from '../../screens/format';
import type { DaySection } from '../../screens/home';
import {
  callerLanes,
  dayFrame,
  hoursBeside,
  mergeLanes,
  minutesToday,
} from '../../screens/home-day';
import {
  homeListHref,
  lateCallsHref,
  lineHref,
  waitingLines,
  type HomeReach,
  type WaitingLine,
} from '../../screens/home-waiting';
import { projectHref } from '../../screens/projects';
import { quoteHref } from '../../screens/quotes';
import { firstFailure } from '../../screens/result';
import { FailedPart } from './home-part';
import { readLanes, readNow, readTeamQueues, readWaiting } from './reads';
import { homeWords } from './words';
import { workLanes } from './work-lanes';

const STATE = { done: 'done', to_come: 'next', late: 'late', proposed: 'next' } as const;

/** The menu screen that opens a lane's records, and the whole of what the line has no room for. */
const LANES = {
  callbacks: { screen: 'customers', all: '/calling', allScreen: 'calling' },
  quotes: { screen: 'quotes', all: homeListHref('quotes_lapsing_today'), allScreen: 'home' },
  visits: { screen: 'projects', all: '/projects/schedule', allScreen: 'projects-schedule' },
  left: {
    screen: 'inventory-dispatch',
    all: '/inventory/dispatch',
    allScreen: 'inventory-dispatch',
  },
  to_leave: {
    screen: 'inventory-dispatch',
    all: '/inventory/dispatch',
    allScreen: 'inventory-dispatch',
  },
} as const satisfies Record<
  HomeLaneDto['lane'],
  { screen: string; all: string; allScreen: string }
>;

function markHref(
  lane: HomeLaneDto['lane'],
  mark: HomeMarkDto,
  entityId: number,
  reach: HomeReach,
): Route | undefined {
  if (!reach.opens(entityId, LANES[lane].screen)) return undefined;
  if (lane === 'callbacks') {
    return mark.accountId === null ? undefined : customerHref(mark.accountId, entityId);
  }
  if (lane === 'quotes') return quoteHref(entityId, mark.opens);
  return lane === 'visits' ? projectHref(entityId, mark.opens) : dispatchHref(mark.opens);
}

/** The app's own link in the shape the kit's line asks for: an address that may be missing. */
function MarkLink({ href = '', className, title, children }: ComponentProps<'a'>) {
  return (
    <Link href={href} className={className} title={title}>
      {children}
    </Link>
  );
}

/**
 * The person's day (docs/08-design-system.md §6, the day line): what has a time the product
 * records, a lane a kind of work, or a lane a caller for a team lead; and what has waited since an
 * hour of today, from that hour to now.
 */
export async function HomeDay({
  sections,
  reach,
}: {
  sections: readonly DaySection[];
  reach: HomeReach;
}) {
  const isLead = sections.includes('lead');
  const [day, waiting, queues, now, work] = await Promise.all([
    readLanes(),
    readWaiting(),
    isLead ? readTeamQueues() : undefined,
    readNow(),
    workLanes(sections, reach),
  ]);
  // What waits and the team's queues say so in their own place when they cannot be read; the day's
  // own lanes stand without them.
  if (!day.ok) return <FailedPart part="day" failure={firstFailure(day)} />;
  const t = await getTranslations('home.day');
  const words = await homeWords(now);
  const nowMinute = minutesToday(now.toISOString(), now) ?? 0;
  /** Each lane's own company: a merged lane holds marks of several. */
  const entityOf = new Map(
    day.data.lanes.flatMap((l) => l.marks.map((m) => [m.id, l.entityId] as const)),
  );

  const toMark = (lane: HomeLaneDto['lane'], m: HomeMarkDto): DayMark => {
    const from = m.allDay ? undefined : minutesToday(m.startsAt, now);
    const to = m.endsAt === null || from === undefined ? undefined : minutesToday(m.endsAt, now);
    const name =
      m.name ?? (lane === 'left' || lane === 'to_leave' ? dispatchName(m.number) : t('noCustomer'));
    const text =
      lane === 'visits'
        ? m.step === null
          ? t('visitStep', { place: m.place ?? name })
          : t('visit', { step: words.step(m.step), place: m.place ?? name })
        : name;
    const href = markHref(lane, m, entityOf.get(m.id) ?? 0, reach);
    return {
      id: m.id,
      text,
      state: STATE[m.tone],
      stateText: t(lane === 'to_leave' && m.tone === 'late' ? 'tone.stopped' : `tone.${m.tone}`),
      timeText:
        m.allDay || (from === undefined && m.endsAt === null)
          ? t('times.allDay')
          : m.endsAt === null
            ? t('times.at', { from: formatTime(m.startsAt) })
            : t('times.span', { from: words.time(m.startsAt), to: words.time(m.endsAt) }),
      ...(from === undefined ? {} : { from }),
      ...(to === undefined || from === undefined || to <= from ? {} : { to }),
      ...(href === undefined ? {} : { href }),
    };
  };
  const dispatchName = (number: string | null) => t('dispatch', { number: number ?? '' });

  /** A line of what waits as one mark: from when the first came today, up to now. */
  const waitMark = (line: WaitingLine, text: string, late: boolean): DayMark => {
    const from = minutesToday(line.at, now);
    const href = lineHref(line, reach, now);
    return {
      id: line.kind,
      text,
      state: late ? 'late' : 'next',
      stateText: t(late ? 'tone.late' : 'tone.to_come'),
      timeText:
        from === undefined ? t('times.allDay') : t('times.since', { from: formatTime(line.at) }),
      ...(from === undefined || from >= nowMinute ? {} : { from, to: nowMinute }),
      ...(href === undefined ? {} : { href }),
    };
  };

  const lines = waitingLines(waiting.ok ? waiting.data : []);
  const waits = await getTranslations('home.waiting.kind');
  const merged = mergeLanes(day.data.lanes);
  const kinds: DayLane[] = merged
    .filter((l) => l.person === null)
    .map((lane) => {
      const rule = LANES[lane.lane];
      const more = lane.more > 0 ? t('more', { count: formatCount(lane.more) }) : undefined;
      return {
        id: lane.lane,
        name: t(`lanes.${lane.lane}`),
        items: lane.marks.map((m) => toMark(lane.lane, m)),
        ...(more === undefined
          ? {}
          : {
              more: reach.viewed.some((id) => reach.opens(id, rule.allScreen)) ? (
                <Link href={rule.all as Route}>{more}</Link>
              ) : (
                more
              ),
            }),
      };
    });
  const line = (kind: WaitingLine['kind']) => lines.find((l) => l.kind === kind);
  // A few callers of a team, whoever has something late first: a lane of its own for each of them
  // stands on the queues.
  const team = isLead
    ? callerLanes(merged, line('team_calls_late')?.people ?? [], now)
    : { lanes: [], more: 0 };
  const callers = team.lanes.map(({ person, entityId, late, next, more }): DayLane => {
    const items = next.map((m) => toMark('callbacks', m));
    if (late?.only !== undefined) items.unshift(toMark('callbacks', late.only));
    else if (late !== undefined) {
      const { count, first, at } = late.person;
      items.unshift({
        id: `late-${person.id}`,
        text: t(first === count ? 'firstCalls' : 'lateCalls', { count }),
        state: 'late',
        stateText: t('tone.late'),
        timeText: t('times.since', { from: words.time(at) }),
        from: late.from,
        ...(late.from < nowMinute ? { to: nowMinute } : {}),
        href: lateCallsHref(late.person, queues?.ok === true ? queues.data : []).href,
      });
    }
    return {
      id: person.id,
      name: person.name,
      items,
      ...(more === 0
        ? {}
        : {
            more: (
              <Link href={callerQueueHref(person.id, entityId)}>
                {t('more', { count: formatCount(more) })}
              </Link>
            ),
          }),
    };
  });
  const moreCallers = team.more + day.data.moreCallers;
  const lanes = [...kinds, ...work.lanes, ...callers];
  const fresh = line('leads_new');
  const handed = line('leads_handed_over');
  if (fresh !== undefined || handed !== undefined) {
    // Under the callbacks: both are the calls of the day.
    lanes.splice(lanes.findIndex((l) => l.id === 'callbacks') + 1, 0, {
      id: 'new_leads',
      name: t('lanes.new_leads'),
      items: [
        ...(fresh === undefined
          ? []
          : [waitMark(fresh, t('newLeads', { count: fresh.count }), fresh.past > 0)]),
        ...(handed === undefined
          ? []
          : [waitMark(handed, t('handedOver', { count: handed.count }), false)]),
      ],
    });
  }
  const late = line('first_calls_late');
  if (late !== undefined) {
    lanes.push({
      id: 'late',
      name: t('lanes.late'),
      items: [waitMark(late, waits('first_calls_late.short', { count: late.count }), true)],
    });
  }
  // Goods that cannot leave stand beside those that may, for who enters the number.
  const stopped = line('dispatches_without_eway');
  if (stopped !== undefined && (sections.includes('inventory') || sections.includes('accounts'))) {
    const text =
      stopped.count === 1 && stopped.rows[0] !== undefined
        ? t('noNumber', { who: words.who(stopped.rows[0]) })
        : t('noNumbers', { count: stopped.count });
    lanes.splice(lanes.findIndex((l) => l.id === 'to_leave') + 1, 0, {
      id: 'eway',
      name: t('lanes.eway'),
      items: [{ ...waitMark(stopped, text, true), stateText: t('tone.stopped') }],
    });
  }
  const minutes = lanes.flatMap((l) => l.items.flatMap((m) => [m.from ?? [], m.to ?? []].flat()));
  const frame = dayFrame([...minutes, nowMinute]);
  const clock = (at: number) =>
    `${String(Math.floor(at / 60)).padStart(2, '0')}:${String(at % 60).padStart(2, '0')}`;
  return (
    <div className="flex flex-col gap-2">
      <DayLine
        label={t('line')}
        from={frame.from}
        to={frame.to}
        hours={hoursBeside(frame.hours, nowMinute).map((at) => ({ at, text: clock(at) }))}
        now={{ at: nowMinute, text: t('now', { time: clock(nowMinute) }) }}
        lanes={lanes}
        emptyText={t('empty')}
        linkAs={MarkLink}
      />
      {work.more > 0 ? (
        <p className={join('text-accent-text text-body-dense', roomForLinks)}>
          <Link href="/projects/schedule" className="underline-offset-4 hover:underline">
            {t('morePeople', { count: work.more })}
          </Link>
        </p>
      ) : null}
      {moreCallers > 0 ? (
        <p className={join('text-accent-text text-body-dense', roomForLinks)}>
          <Link href="/calling" className="underline-offset-4 hover:underline">
            {t('moreCallers', { count: moreCallers })}
          </Link>
        </p>
      ) : null}
    </div>
  );
}
