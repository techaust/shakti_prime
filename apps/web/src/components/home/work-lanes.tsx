import type { HomeMarkDto } from '@shakti/contracts';
import type { DayLane, DayMark } from '@shakti/ui/day-line';
import { getTranslations } from 'next-intl/server';
import type { Route } from 'next';
import { purchaseHref, PURCHASES_PATH } from '../../screens/buying-links';
import { formatCount, formatTime } from '../../screens/format';
import { withQuery } from '../../screens/grown-list';
import type { DaySection } from '../../screens/home';
import { addPeople, minutesToday, visitTone } from '../../screens/home-day';
import { homeListHref, type HomeReach } from '../../screens/home-waiting';
import { atWorkToday, engineerLanes, listCompany } from '../../screens/home-work';
import { istDay } from '../../screens/ist';
import { firstFailure } from '../../screens/result';
import { visitDayHref, visitHref } from '../../screens/visit-links';
import { LINK_IN_WORDS } from './link';
import { visitNamer } from './project-manager';
import {
  readGoodsIn,
  readMoneyDay,
  readNow,
  readOwnWork,
  readScheduleToday,
  readStaffToday,
} from './reads';
import { ScreenLink } from './screen-link';
import { homeWords } from './words';

// The lanes the homes of the work add to the day line (docs/runs/phase7/vs-home-work.md). A read
// that fails leaves its lane out: the part it belongs to says so in its own place.

/** A mark that may run through the whole line, for a person away the whole day. */
type WorkMark = DayMark & { through?: true };

/** A lane of the work, and what stands behind it that the read itself left out. */
export interface WorkLane {
  lane: Omit<DayLane, 'items'> & { items: readonly WorkMark[] };
  /** Marks beyond those of the lane, and the list that holds them all where it opens. */
  rest?: { count: number; href: Route | undefined };
}

/** What the day begins with on the line, for a thing known only up to now. */
const MORNING = 9 * 60;

/** Goods that came in, at their hour, and those expected today, which have none. */
async function comingIn(reach: HomeReach, now: Date): Promise<WorkLane[]> {
  const goods = await readGoodsIn();
  if (!goods.ok) return [];
  const t = await getTranslations('home.day');
  const marks = goods.data.flatMap((g) => g.today.map((m) => ({ ...m, entityId: g.entityId })));
  if (marks.length === 0) return [];
  const list = listCompany(goods.data, reach, 'procurement');
  const mark = (m: HomeMarkDto & { entityId: number }): DayMark => {
    const from = m.allDay ? undefined : minutesToday(m.startsAt, now);
    return {
      id: m.id,
      text:
        from === undefined
          ? t('expectedFrom', { vendor: m.name ?? '' })
          : (m.name ?? m.number ?? ''),
      state: m.tone === 'done' ? 'done' : 'next',
      stateText: t(m.tone === 'done' ? 'tone.cameIn' : 'tone.expected'),
      timeText:
        from === undefined ? t('times.allDay') : t('times.at', { from: formatTime(m.startsAt) }),
      ...(from === undefined ? {} : { from }),
      ...(reach.opens(m.entityId, 'procurement') ? { href: purchaseHref(m.opens) } : {}),
    };
  };
  return [
    {
      lane: { id: 'coming_in', name: t('lanes.coming_in'), items: marks.map(mark) },
      rest: {
        count: goods.data.reduce((n, g) => n + g.more, 0),
        href: list && withQuery(PURCHASES_PATH, { ...list, view: 'due' }),
      },
    },
  ];
}

/** A lane for each person on a visit or away, and how many others the schedule has. */
async function engineers(
  reach: HomeReach,
  now: Date,
): Promise<{ lanes: WorkLane['lane'][]; more: number }> {
  const days = await readScheduleToday();
  if (!days.ok) return { lanes: [], more: 0 };
  const t = await getTranslations('home.day');
  const clash = await getTranslations('home.clash');
  const nameOf = await visitNamer(await homeWords(now));
  const { lanes, more } = engineerLanes(days.data, now);
  return {
    more: more + days.data.reduce((n, d) => n + d.moreLanes, 0),
    lanes: lanes.map((lane): WorkLane['lane'] => {
      const visits = lane.visits.map((v): DayMark => {
        const from = minutesToday(v.startsAt, now) ?? 0;
        const to = minutesToday(v.endsAt, now);
        return {
          id: v.id,
          text: nameOf(v),
          state: v.clashes ? 'late' : v.state === 'done' ? 'done' : 'next',
          stateText: v.clashes
            ? clash('word')
            : t(
                v.state === 'done'
                  ? 'tone.done'
                  : v.state === 'proposed'
                    ? 'tone.proposed'
                    : `tone.${visitTone(v, now)}`,
              ),
          timeText: t('times.span', { from: formatTime(v.startsAt), to: formatTime(v.endsAt) }),
          from,
          ...(to === undefined || to <= from ? {} : { to }),
          ...(reach.opens(v.entityId, 'projects-schedule')
            ? { href: visitHref(v.entityId, v.id) }
            : {}),
        };
      });
      const away = lane.away.map((a, i): WorkMark => {
        const from = minutesToday(a.startsAt, now);
        const to = minutesToday(a.endsAt, now);
        // Away since before today, or into tomorrow, is the whole of the line on that side.
        const whole = from === undefined && to === undefined;
        return {
          id: `away-${String(i)}`,
          text: t('away'),
          state: 'next',
          stateText: t('tone.away'),
          timeText: whole
            ? t('times.allDay')
            : from === undefined
              ? t('times.until', { to: formatTime(a.endsAt) })
              : to === undefined
                ? t('times.since', { from: formatTime(a.startsAt) })
                : t('times.span', { from: formatTime(a.startsAt), to: formatTime(a.endsAt) }),
          ...(whole ? { through: true } : { from: from ?? 0, ...(to === undefined ? {} : { to }) }),
        };
      });
      const [first] = lane.visits;
      return {
        id: lane.person.id,
        name: lane.person.name,
        items: [...visits, ...away],
        ...(lane.more === 0 || first === undefined
          ? {}
          : {
              more: (
                <ScreenLink
                  opens={reach.opens(lane.entityId, 'projects-schedule')}
                  href={visitDayHref(lane.entityId, first.startsAt)}
                  className={LINK_IN_WORDS}
                >
                  {t('more', { count: formatCount(lane.more) })}
                </ScreenLink>
              ),
            }),
      };
    }),
  };
}

/** The engineer's own hours at work today, from their check-in. */
async function ownHours(now: Date): Promise<DayLane[]> {
  const own = await readOwnWork();
  if (!own.ok) return [];
  const t = await getTranslations('home.day');
  const today = istDay(now);
  const day = own.data
    .flatMap((o) => o.month?.days ?? [])
    .find((d) => d.date === today && d.firstInAt !== null);
  const hours = atWorkToday(day, now);
  if (day?.firstInAt == null || hours === undefined) return [];
  return [
    {
      id: 'at_work',
      name: t('lanes.at_work'),
      items: [
        {
          id: 'at_work',
          text: t('checkedIn', { time: formatTime(day.firstInAt) }),
          state: 'done',
          stateText: t(hours.out ? 'tone.wentHome' : 'tone.atWork'),
          timeText:
            hours.out && day.lastOutAt !== null
              ? t('times.span', {
                  from: formatTime(day.firstInAt),
                  to: formatTime(day.lastOutAt),
                })
              : t('times.since', { from: formatTime(day.firstInAt) }),
          from: hours.from,
          ...(hours.to > hours.from ? { to: hours.to } : {}),
        },
      ],
    },
  ];
}

/** The reminders sent today, and when Tally was last read. */
async function moneyToday(now: Date): Promise<DayLane[]> {
  const days = await readMoneyDay();
  if (!days.ok || days.data.length === 0) return [];
  const t = await getTranslations('home.day');
  const sent = days.data.map((d) => d.work.reminders).filter((r) => r.count > 0);
  const count = sent.reduce((n, r) => n + r.count, 0);
  const times = sent.flatMap((r) => [r.from ?? [], r.to ?? []].flat()).sort();
  const [first] = times;
  const last = times.at(-1);
  const lanes: DayLane[] = [];
  if (first !== undefined && last !== undefined) {
    const from = minutesToday(first, now);
    const to = minutesToday(last, now);
    lanes.push({
      id: 'reminders',
      name: t('lanes.reminders'),
      items: [
        {
          id: 'reminders',
          text: t('remindersSent', { count }),
          state: 'done',
          stateText: t('tone.done'),
          timeText:
            formatTime(first) === formatTime(last)
              ? t('times.at', { from: formatTime(first) })
              : t('times.span', { from: formatTime(first), to: formatTime(last) }),
          ...(from === undefined ? {} : { from }),
          ...(from === undefined || to === undefined || to <= from ? {} : { to }),
        },
      ],
    });
  }
  // The company whose Tally was read longest ago speaks for all of them; one never read has no
  // connector yet, and says nothing about today.
  const [read] = days.data.flatMap((d) => d.lastReadAt ?? []).sort();
  if (read !== undefined) {
    const at = minutesToday(read, now);
    const words = await homeWords(now);
    lanes.push({
      id: 'tally',
      name: t('lanes.tally'),
      items: [
        {
          id: 'tally',
          text: at === undefined ? t('tallyNotToday') : t('tallyRead', { time: formatTime(read) }),
          state: at === undefined ? 'next' : 'done',
          stateText: t(at === undefined ? 'tone.notYet' : 'tone.done'),
          timeText: t('times.lastRead', { when: words.when(read) }),
          ...(at === undefined ? {} : { from: Math.min(MORNING, at), to: at }),
        },
      ],
    });
  }
  return lanes;
}

/** The day's people: at work, not in yet, and on leave. */
async function staff(now: Date): Promise<WorkLane['lane'][]> {
  const days = await readStaffToday();
  if (!days.ok || days.data.length === 0) return [];
  const t = await getTranslations('home.day');
  const people = days.data.map((d) => d.people);
  const sum = addPeople(people);
  const minute = minutesToday(now.toISOString(), now) ?? 0;
  const lanes: WorkLane['lane'][] = [];
  if (sum.atWork > 0) {
    lanes.push({
      id: 'staff_at_work',
      name: t('lanes.at_work'),
      items: [
        {
          id: 'staff_at_work',
          text: t('people', { count: sum.atWork }),
          state: 'done',
          stateText: t('tone.atWork'),
          timeText: t('times.soFar'),
          ...(minute > MORNING ? { from: MORNING, to: minute } : {}),
        },
      ],
    });
  }
  if (sum.notIn > 0) {
    const [first] = people.flatMap((p) => p.notIn.at ?? []).sort();
    const from = first === undefined ? undefined : minutesToday(first, now);
    lanes.push({
      id: 'not_in',
      name: t('lanes.not_in'),
      items: [
        {
          id: 'not_in',
          text: t('people', { count: sum.notIn }),
          state: 'late',
          stateText: t('tone.late'),
          timeText:
            first === undefined || from === undefined
              ? t('times.allDay')
              : t('times.since', { from: formatTime(first) }),
          ...(from === undefined || from >= minute ? {} : { from, to: minute }),
          href: homeListHref('people_not_in', { figureOf: 'hr' }),
        },
      ],
    });
  }
  if (sum.onLeave > 0) {
    lanes.push({
      id: 'on_leave',
      name: t('lanes.on_leave'),
      items: [
        {
          id: 'on_leave',
          text: t('people', { count: sum.onLeave }),
          state: 'next',
          stateText: t('tone.away'),
          timeText: t('times.allDay'),
          through: true,
        },
      ],
    });
  }
  return lanes;
}

/**
 * The lanes of the person's roles among these, how many people have no room on the line, and the
 * first of their reads that failed, so that a line without a lane is not said to be an empty day.
 */
export async function workLanes(
  sections: readonly DaySection[],
  reach: HomeReach,
): Promise<{
  lanes: WorkLane[];
  more: number;
  failure: ReturnType<typeof firstFailure>;
}> {
  const now = await readNow();
  const has = (...of: DaySection[]) => of.some((s) => sections.includes(s));
  const none = Promise.resolve<WorkLane['lane'][]>([]);
  const [goods, visits, own, money, day] = await Promise.all([
    has('store', 'inventory') ? comingIn(reach, now) : [],
    has('project') ? engineers(reach, now) : { lanes: [], more: 0 },
    has('field') ? ownHours(now) : none,
    has('accounts') ? moneyToday(now) : none,
    has('hr') ? staff(now) : none,
  ]);
  // Each is the read its lane was made of, so none of them is asked for twice.
  const reads = await Promise.all([
    has('store', 'inventory') ? readGoodsIn() : undefined,
    has('project') ? readScheduleToday() : undefined,
    has('field') ? readOwnWork() : undefined,
    has('accounts') ? readMoneyDay() : undefined,
    has('hr') ? readStaffToday() : undefined,
  ]);
  const failure = firstFailure(...reads.flatMap((r) => r ?? []));
  const others = [...visits.lanes, ...own, ...money, ...day].map((lane) => ({ lane }));
  return { lanes: [...goods, ...others], more: visits.more, failure };
}
