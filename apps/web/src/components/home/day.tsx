import type { HomeLaneDto, HomeMarkDto } from '@shakti/contracts';
import { DayLine, type DayLane, type DayMark } from '@shakti/ui/day-line';
import { join, roomForLinks } from '@shakti/ui/join';
import { getTranslations } from 'next-intl/server';
import type { Route } from 'next';
import Link from 'next/link';
import type { ComponentProps } from 'react';
import { customerHref } from '../../screens/customers';
import { dispatchHref } from '../../screens/dispatch';
import { formatCount, formatTime } from '../../screens/format';
import type { DaySection } from '../../screens/home';
import {
  callerLanes,
  dayFrame,
  hoursBeside,
  inRows,
  mergeLanes,
  minutesToday,
  rowsOfStore,
  visitTone,
} from '../../screens/home-day';
import {
  homeListHref,
  lateCallsHref,
  lineHref,
  waitingLines,
  type HomeReach,
  type WaitingLine,
} from '../../screens/home-waiting';
import { istDay } from '../../screens/ist';
import { projectHref } from '../../screens/projects';
import { quoteHref } from '../../screens/quotes';
import { firstFailure } from '../../screens/result';
import { withQuery } from '../../screens/grown-list';
import { scheduleHref } from '../../screens/visit-links';
import { FailedPart } from './home-part';
import { LINK_IN_WORDS } from './link';
import { readLanes, readNow, readTeamQueues, readWaiting } from './reads';
import { ScreenLink } from './screen-link';
import { homeWords } from './words';
import { workLanes, type WorkLane } from './work-lanes';

const STATE = { done: 'done', to_come: 'next', late: 'late', proposed: 'next' } as const;

/** The menu screen that opens a lane's records. */
const LANES = {
  callbacks: 'customers',
  quotes: 'quotes',
  visits: 'projects',
  left: 'inventory-dispatch',
  to_leave: 'inventory-dispatch',
} as const satisfies Record<HomeLaneDto['lane'], string>;

/**
 * The page that holds what a lane has no room for; undefined where none does. Calling holds what
 * is due now and callbacks come later, so only Converting shows those; the schedule and the
 * dispatches show one company at a time; and what left today stands partly among the delivered.
 */
function restHref(
  lane: HomeLaneDto['lane'],
  entityIds: readonly number[],
  day: string,
  reach: HomeReach,
): Route | undefined {
  if (lane === 'callbacks') {
    return reach.page('converter', 'converting') ? '/converting' : undefined;
  }
  if (lane === 'quotes') return homeListHref('quotes_lapsing_today', { figureOf: 'converter' });
  const [entityId, ...others] = entityIds;
  if (entityId === undefined || others.length > 0) return undefined;
  if (lane === 'visits') {
    return reach.opens(entityId, 'projects-schedule')
      ? scheduleHref({ entityId, tab: 'day', day })
      : undefined;
  }
  return lane === 'to_leave' && reach.opens(entityId, 'inventory-dispatch')
    ? withQuery('/inventory/dispatch', {
        company: String(entityId),
        view: 'to_do',
        kind: 'ready',
      })
    : undefined;
}

function markHref(
  lane: HomeLaneDto['lane'],
  mark: HomeMarkDto,
  entityId: number,
  reach: HomeReach,
): Route | undefined {
  if (!reach.opens(entityId, LANES[lane])) return undefined;
  if (lane === 'callbacks') {
    return mark.accountId === null ? undefined : customerHref(mark.accountId, entityId);
  }
  if (lane === 'quotes') return quoteHref(entityId, mark.opens);
  if (lane !== 'visits') return dispatchHref(mark.opens);
  // A project they are not among the people of names no customer to them, and does not open.
  return mark.name === null ? undefined : projectHref(entityId, mark.opens);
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
  const marked = day.data.lanes.some((l) => l.marks.length > 0);
  // With nothing else on the line, a lane that could not be read is not an hour with nothing in it.
  if (work.failure !== undefined && work.lanes.length === 0 && !marked) {
    return <FailedPart part="day" failure={work.failure} />;
  }
  const t = await getTranslations('home.day');
  const words = await homeWords(now);
  const nowMinute = minutesToday(now.toISOString(), now) ?? 0;
  /** Each lane's own company: a merged lane holds marks of several. */
  const entityOf = new Map(
    day.data.lanes.flatMap((l) => l.marks.map((m) => [m.id, l.entityId] as const)),
  );

  /** A visit nobody has marked done, which the schedule and its engineer are told of alike. */
  const isOpenVisit = (lane: HomeLaneDto['lane'], m: HomeMarkDto) =>
    lane === 'visits' && (m.tone === 'to_come' || m.tone === 'late') && !m.allDay;
  /** The state in words: goods that are packed are not to come, nor is a visit that has begun. */
  const toneOf = (lane: HomeLaneDto['lane'], m: HomeMarkDto) => {
    if (lane === 'to_leave' && m.tone === 'late') return 'stopped';
    if (lane === 'to_leave' && m.tone === 'to_come') return 'packed';
    return isOpenVisit(lane, m) ? visitTone(m, now) : m.tone;
  };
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
      state: isOpenVisit(lane, m) ? 'next' : STATE[m.tone],
      stateText: t(`tone.${toneOf(lane, m)}`),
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
    .map((lane) => ({
      id: lane.lane,
      name: t(`lanes.${lane.lane}`),
      items: lane.marks.map((m) => toMark(lane.lane, m)),
    }));
  /** What a lane of a kind of work leaves out before its rows are counted, and what holds it all. */
  const restOf = (id: string): { count: number; href: Route | undefined } | undefined => {
    const lane = merged.find((l) => l.person === null && l.lane === id);
    if (lane === undefined) return work.lanes.find((w) => w.lane.id === id)?.rest;
    const of = day.data.lanes.filter(
      (l) => l.person === null && l.lane === lane.lane && l.marks.length > 0,
    );
    const entityIds = of.map((l) => l.entityId);
    return { count: lane.more, href: restHref(lane.lane, entityIds, istDay(now), reach) };
  };
  /** A lane of a kind of work, as far as its rows have room, and the way to the rest. */
  const withRoom = (
    own: DayLane,
    frame: { from: number; to: number },
    rows: number | undefined,
  ): DayLane => {
    const rest = restOf(own.id);
    if (rest === undefined) return own;
    const { shown, left } = inRows(own.items, frame, rows);
    const count = rest.count + left;
    if (count === 0) return own;
    const { href } = rest;
    const words = t('more', { count: formatCount(count) });
    return {
      ...own,
      items: shown,
      more:
        href === undefined ? (
          words
        ) : (
          <Link href={href} className={LINK_IN_WORDS}>
            {words}
          </Link>
        ),
    };
  };
  const line = (kind: WaitingLine['kind']) => lines.find((l) => l.kind === kind);
  // A few callers of a team, whoever has something late first: a lane of its own for each of them
  // stands on the queues.
  const team = isLead
    ? callerLanes(merged, line('team_calls_late')?.people ?? [], now)
    : { lanes: [], more: 0 };
  const callers = team.lanes.map(({ person, late, next, more }): DayLane => {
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
        href: lateCallsHref(late.person, queues?.ok === true ? queues.data : [], reach).href,
      });
    }
    return {
      id: person.id,
      name: person.name,
      items,
      // What comes later today is in no queue yet, so the words have no way to go.
      ...(more === 0 ? {} : { more: t('more', { count: formatCount(more) }) }),
    };
  });
  const moreCallers = team.more + day.data.moreCallers;
  const lanes: WorkLane['lane'][] = [...kinds, ...work.lanes.map((w) => w.lane), ...callers];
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
  // What holds from the start of the day to its end runs through the whole line.
  const placed = lanes.map((lane) => ({
    ...lane,
    items: lane.items.map(({ through, ...m }) => (through === true ? { ...m, ...frame } : m)),
  }));
  const rows =
    sections.includes('store') || sections.includes('inventory')
      ? rowsOfStore(
          placed.map((l) => ({ items: l.items, cuts: restOf(l.id) !== undefined })),
          frame,
        )
      : [];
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
        lanes={placed.map((lane, i) => withRoom(lane, frame, rows[i]))}
        emptyText={t('empty')}
        linkAs={MarkLink}
      />
      {work.more > 0 ? (
        <p className={join('text-text-muted text-body-dense', roomForLinks)}>
          <ScreenLink
            opens={reach.page('project', 'projects-schedule')}
            href="/projects/schedule"
            className={LINK_IN_WORDS}
          >
            {t('morePeople', { count: work.more })}
          </ScreenLink>
        </p>
      ) : null}
      {moreCallers > 0 ? (
        <p className={join('text-text-muted text-body-dense', roomForLinks)}>
          <ScreenLink
            opens={reach.page('lead', 'calling')}
            href="/calling"
            className={LINK_IN_WORDS}
          >
            {t('moreCallers', { count: moreCallers })}
          </ScreenLink>
        </p>
      ) : null}
    </div>
  );
}
