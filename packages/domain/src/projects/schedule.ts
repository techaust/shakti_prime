import type { ScheduleConflictDto, UnavailabilityKind, VisitStanding } from '@shakti/contracts';
import { WORKSHOP_DEFAULTS, type ScheduleDefaults } from '../workshop-defaults';

/**
 * The scheduling board's arithmetic (J5, docs/03-roadmap-appendix/phase4.md §7.2, question 6 (a)):
 * pure, so the commands, the board and the slot finder J9 and the Orchestrator call all reckon
 * alike. Travel is the straight-line distance between two sites × the road factor ÷ the average
 * speed (`WORKSHOP_DEFAULTS.projects.schedule`, PROJ-4); no routing service is ever called.
 */

/** A site's place on the map, in degrees. */
export interface GeoPoint {
  lat: number;
  lng: number;
}

/** A visit as the check reads it: who is on it (the engineer, or every member of the crew), when and where. */
export interface VisitFact {
  id: string;
  personIds: readonly string[];
  startsAt: Date;
  endsAt: Date;
  /** The site's point; null when it has no coordinates, or is another company's. */
  point: GeoPoint | null;
}

/** A person's time away. */
export interface AwayFact {
  /** Null for approved leave the schedule does not hold yet, read as a visit or a crew is saved. */
  id: string | null;
  personId: string;
  startsAt: Date;
  endsAt: Date;
  /** Null for another company's time away, whose kind is not shown. */
  kind: UnavailabilityKind | null;
  /** Leave asked for and not answered: they may be away. */
  asked?: boolean;
}

/** When a person can go on no visit of the company: always, or from the day after their last. */
export interface GoneFact {
  personId: string;
  startsAt: Date;
  endsAt: Date;
  why: NotGoing;
}

/** The travel rule: the road factor, the average speed and the buffer between visits. */
export type TravelRule = Pick<ScheduleDefaults, 'roadFactor' | 'averageSpeedKmh' | 'bufferMin'>;

export type ScheduleConflict = ScheduleConflictDto;

/** Why a person can go on no visit: they do not go for the company then, or cannot sign in yet. */
export type NotGoing = Exclude<VisitStanding, 'goes'>;

const MINUTE_MS = 60_000;
const DAY_MS = 24 * 60 * MINUTE_MS;
/** India keeps one offset all year, with no summer time: UTC+05:30. */
const IST_OFFSET_MS = 330 * MINUTE_MS;
const EARTH_RADIUS_KM = 6371;

/** The straight-line (great-circle) distance between two points, in kilometres. */
export function distanceKm(a: GeoPoint, b: GeoPoint): number {
  const rad = (deg: number) => (deg * Math.PI) / 180;
  const dLat = rad(b.lat - a.lat);
  const dLng = rad(b.lng - a.lng);
  const h =
    Math.sin(dLat / 2) ** 2 + Math.cos(rad(a.lat)) * Math.cos(rad(b.lat)) * Math.sin(dLng / 2) ** 2;
  return 2 * EARTH_RADIUS_KM * Math.asin(Math.min(1, Math.sqrt(h)));
}

/** Minutes on the road between two sites, rounded up to the whole minute; null when either place is unknown. */
export function travelMinutes(
  from: GeoPoint | null,
  to: GeoPoint | null,
  rule: TravelRule = WORKSHOP_DEFAULTS.projects.schedule,
): number | null {
  if (from === null || to === null) return null;
  const km = distanceKm(from, to) * rule.roadFactor;
  // A hair under the next minute stays in it: 0.1 + 0.2 must not become a minute more.
  return Math.ceil(Number(((km / rule.averageSpeedKmh) * 60).toFixed(6)));
}

/** The minutes a person needs between two visits: the buffer, and the trip when both places are known. */
function neededBetween(a: VisitFact, b: VisitFact, rule: TravelRule): number {
  return rule.bufferMin + (travelMinutes(a.point, b.point, rule) ?? 0);
}

const overlaps = (a: { startsAt: Date; endsAt: Date }, b: { startsAt: Date; endsAt: Date }) =>
  a.startsAt.getTime() < b.endsAt.getTime() && b.startsAt.getTime() < a.endsAt.getTime();

/** Whole minutes from one time to a later one. */
const minutesBetween = (from: Date, to: Date) =>
  Math.floor((to.getTime() - from.getTime()) / MINUTE_MS);

/** Ties broken by time, then id, so every caller gets the same order. */
const byTimeThenId = (a: VisitFact, b: VisitFact) =>
  a.startsAt.getTime() - b.startsAt.getTime() ||
  a.endsAt.getTime() - b.endsAt.getTime() ||
  a.id.localeCompare(b.id);

/** A person's other visits, in order. */
function visitsOf(personId: string, slot: VisitFact, existing: readonly VisitFact[]): VisitFact[] {
  return existing
    .filter((v) => v.id !== slot.id && v.personIds.includes(personId))
    .sort(byTimeThenId);
}

/**
 * The person's visits just before the slot: those ending at or before its start, at the latest
 * such end. Usually one; several when the person has two visits that end at the same time, and
 * each is then checked, so which one counts as "before" never depends on the input's order.
 */
function previousOf(slot: VisitFact, visits: readonly VisitFact[]): VisitFact[] {
  const before = visits.filter((v) => v.endsAt.getTime() <= slot.startsAt.getTime());
  const latest = Math.max(...before.map((v) => v.endsAt.getTime()));
  return before.filter((v) => v.endsAt.getTime() === latest);
}

/** The person's visits just after the slot: those starting at or after its end, at the earliest such start. */
function nextOf(slot: VisitFact, visits: readonly VisitFact[]): VisitFact[] {
  const after = visits.filter((v) => v.startsAt.getTime() >= slot.endsAt.getTime());
  const earliest = Math.min(...after.map((v) => v.startsAt.getTime()));
  return after.filter((v) => v.startsAt.getTime() === earliest);
}

const KIND_ORDER = {
  cannot_go: 0,
  no_sign_in: 0,
  double_booking: 1,
  unavailable: 2,
  asked_away: 3,
  travel_time: 4,
} as const;

function conflict(
  kind: ScheduleConflict['kind'],
  personId: string,
  fields: Partial<Omit<ScheduleConflict, 'kind' | 'personId'>>,
): ScheduleConflict {
  return {
    kind,
    personId,
    slotId: null,
    // Named by the reader after the check (`nameConflictProjects()`): the pure check knows no projects.
    projectNo: null,
    customerName: null,
    unavailabilityId: null,
    unavailabilityKind: null,
    neededMin: null,
    gapMin: null,
    ...fields,
  };
}

/**
 * The people on a visit who can go on none at its hour: they left the company, have no role there
 * that opens a project, or cannot sign in yet. A visit they were given before keeps them, marked with
 * this until somebody else is chosen.
 */
export function whoCannotGo(
  slot: Pick<VisitFact, 'personIds' | 'startsAt' | 'endsAt'>,
  gone: readonly GoneFact[],
): ScheduleConflict[] {
  return [...new Set(slot.personIds)].sort().flatMap((id) => {
    const found = gone.find((g) => g.personId === id && overlaps(g, slot));
    if (found === undefined) return [];
    return [conflict(found.why === 'left' ? 'cannot_go' : found.why, id, {})];
  });
}

/**
 * What whoever is on a visit still to come is marked with where nothing else of theirs says that they
 * cannot come: they opened the project only while they were on it, and are not any more.
 */
export function offTheProject(
  slot: Pick<VisitFact, 'id' | 'personIds'>,
  found: readonly ScheduleConflict[],
  cannotCome: (slotId: string, personId: string) => boolean,
): ScheduleConflict[] {
  const said = new Set(
    found.flatMap((c) =>
      c.kind === 'cannot_go' || c.kind === 'no_sign_in' || c.kind === 'unavailable'
        ? [c.personId]
        : [],
    ),
  );
  return [...new Set(slot.personIds)]
    .sort()
    .flatMap((id) =>
      cannotCome(slot.id, id) && !said.has(id) ? [conflict('cannot_go', id, {})] : [],
    );
}

/**
 * Every conflict of a visit (question 6 (a)), named, for each person on it:
 * - `double_booking`: another visit of theirs not cancelled overlaps it;
 * - `unavailable`: they are away for part of it;
 * - `asked_away`: they asked to be away for part of it, which nobody has answered (said once);
 * - `travel_time`: the visit just before or just after leaves less than the trip between the two
 *   sites and the buffer (the buffer alone when either site has no coordinates).
 *
 * `existing` holds the people's other visits not cancelled (the slot itself is skipped by id), and
 * `unavailability` their time away. Visits that touch end to start do not overlap. Sorted by
 * person, kind and the other visit's or time away's id, so the same facts always give the same list.
 */
export function findScheduleConflicts(
  slot: VisitFact,
  existing: readonly VisitFact[],
  unavailability: readonly AwayFact[],
  travel: TravelRule = WORKSHOP_DEFAULTS.projects.schedule,
): ScheduleConflict[] {
  const found: ScheduleConflict[] = [];
  for (const personId of [...new Set(slot.personIds)].sort()) {
    const visits = visitsOf(personId, slot, existing);
    for (const v of visits) {
      if (overlaps(v, slot)) found.push(conflict('double_booking', personId, { slotId: v.id }));
    }
    const away = unavailability.filter((a) => a.personId === personId && overlaps(a, slot));
    for (const { id, kind } of away.filter((a) => a.asked !== true)) {
      found.push(
        conflict('unavailable', personId, { unavailabilityId: id, unavailabilityKind: kind }),
      );
    }
    if (away.some((a) => a.asked === true)) found.push(conflict('asked_away', personId, {}));
    const apart = visits.filter((v) => !overlaps(v, slot));
    for (const previous of previousOf(slot, apart)) {
      const neededMin = neededBetween(previous, slot, travel);
      const gapMin = minutesBetween(previous.endsAt, slot.startsAt);
      if (gapMin < neededMin) {
        found.push(conflict('travel_time', personId, { slotId: previous.id, neededMin, gapMin }));
      }
    }
    for (const next of nextOf(slot, apart)) {
      const neededMin = neededBetween(slot, next, travel);
      const gapMin = minutesBetween(slot.endsAt, next.startsAt);
      if (gapMin < neededMin) {
        found.push(conflict('travel_time', personId, { slotId: next.id, neededMin, gapMin }));
      }
    }
  }
  return found.sort(
    (a, b) =>
      a.personId.localeCompare(b.personId) ||
      KIND_ORDER[a.kind] - KIND_ORDER[b.kind] ||
      (a.slotId ?? a.unavailabilityId ?? '').localeCompare(b.slotId ?? b.unavailabilityId ?? ''),
  );
}

/**
 * The minutes of travel a visit needs from the visit before it (`schedule_slots.travel_min`): the
 * longest trip any person on it makes from their own previous visit, or null when no such trip is
 * known (no previous visit, or a place without coordinates).
 */
export function travelFromPrevious(
  slot: VisitFact,
  existing: readonly VisitFact[],
  travel: TravelRule = WORKSHOP_DEFAULTS.projects.schedule,
): number | null {
  let longest: number | null = null;
  for (const personId of new Set(slot.personIds)) {
    const visits = visitsOf(personId, slot, existing).filter((v) => !overlaps(v, slot));
    for (const previous of previousOf(slot, visits)) {
      const minutes = travelMinutes(previous.point, slot.point, travel);
      if (minutes !== null && (longest === null || minutes > longest)) longest = minutes;
    }
  }
  return longest;
}

/** Midnight IST at the start of a calendar day (`YYYY-MM-DD`), as an instant. */
export function istMidnight(day: string): Date {
  const match = /^(\d{4})-(\d{2})-(\d{2})$/.exec(day);
  if (!match) throw new RangeError(`not a day: ${day}`);
  const [, y, m, d] = match;
  return new Date(Date.UTC(Number(y), Number(m) - 1, Number(d)) - IST_OFFSET_MS);
}

/** The calendar day (`YYYY-MM-DD`) in IST of an instant. */
export function istDay(at: Date): string {
  return new Date(at.getTime() + IST_OFFSET_MS).toISOString().slice(0, 10);
}

/** The day `count` days after `day` (negative for before). */
export function addDays(day: string, count: number): string {
  return istDay(new Date(istMidnight(day).getTime() + count * DAY_MS));
}

/** What the slot finder places: the project's site and how long the visit lasts. */
export interface SlotRequest {
  point: GeoPoint | null;
  durationMin: number;
}

/** The days the finder looks in: `days` calendar days in IST from `firstDay`. */
export interface SlotWindow {
  firstDay: string;
  days: number;
}

/** The people's other visits and time away the finder works around. */
export interface ScheduleFacts {
  visits: readonly VisitFact[];
  away: readonly AwayFact[];
}

export interface SuggestOptions {
  /** The travel rule and the working day; the workshop's by default. */
  rules?: ScheduleDefaults;
  /** No time before this one is offered (now, for a booking). */
  notBefore?: Date;
  /** The most suggestions answered. */
  limit?: number;
}

/** A free time for one engineer, and the trip to it from their visit before on the same day. */
export interface SlotSuggestion {
  engineerId: string;
  startsAt: Date;
  endsAt: Date;
  /** Minutes from the visit before; null with no visit before that day, or a place unknown. */
  travelMin: number | null;
}

/** A time at which everybody asked about is free, and the longest trip to it among them. */
export type FreeTime = Omit<SlotSuggestion, 'engineerId'>;

/**
 * The times at which all of `people` are free for the visit together: for each day of the window,
 * the earliest start in each gap of the working day at which nobody has a conflict. After a visit, a
 * gap opens once the buffer and the trip to this site have passed for the person who was there.
 */
function freeTimes(
  project: SlotRequest,
  window: SlotWindow,
  people: readonly string[],
  existing: ScheduleFacts,
  options: SuggestOptions,
): FreeTime[] {
  const rules = options.rules ?? WORKSHOP_DEFAULTS.projects.schedule;
  const durationMs = project.durationMin * MINUTE_MS;
  const visits = existing.visits.filter((v) => v.personIds.some((id) => people.includes(id)));
  const away = existing.away.filter((a) => people.includes(a.personId));
  const found: FreeTime[] = [];
  for (let i = 0; i < window.days; i += 1) {
    const midnight = istMidnight(addDays(window.firstDay, i)).getTime();
    const dayStart = midnight + rules.workingDay.startMin * MINUTE_MS;
    const dayEnd = midnight + rules.workingDay.endMin * MINUTE_MS;
    // The earliest start of each gap: the day's start, the end of each time away, and the end
    // of each visit (the buffer and the trip are added below).
    const starts = new Set<number>([dayStart]);
    for (const b of [...visits, ...away]) {
      const end = b.endsAt.getTime();
      if (end > dayStart && end < dayEnd) starts.add(end);
    }
    for (const raw of [...starts].sort((a, b) => a - b)) {
      let start = Math.max(raw, options.notBefore?.getTime() ?? raw);
      const probe: VisitFact = {
        id: '',
        personIds: people,
        startsAt: new Date(start),
        endsAt: new Date(start + durationMs),
        point: project.point,
      };
      // Each person's visits before on the same day, if any, set the earliest start and the score:
      // the longest trip from any of them.
      let travelMin: number | null = null;
      for (const personId of people) {
        const before = visits.filter(
          (v) =>
            v.personIds.includes(personId) && !overlaps(v, probe) && v.endsAt.getTime() > midnight,
        );
        for (const previous of previousOf(probe, before)) {
          const trip = travelMinutes(previous.point, project.point, rules);
          if (trip !== null && (travelMin === null || trip > travelMin)) travelMin = trip;
          const ready = previous.endsAt.getTime() + (rules.bufferMin + (trip ?? 0)) * MINUTE_MS;
          start = Math.max(start, ready);
        }
      }
      const slot: VisitFact = {
        ...probe,
        startsAt: new Date(start),
        endsAt: new Date(start + durationMs),
      };
      if (start + durationMs > dayEnd) continue;
      if (findScheduleConflicts(slot, visits, away, rules).length > 0) continue;
      if (found.some((f) => f.startsAt.getTime() === start)) continue;
      found.push({ startsAt: slot.startsAt, endsAt: slot.endsAt, travelMin });
    }
  }
  return found;
}

/**
 * The first time in the window at which all of `people` are free for a visit together: what a
 * clashing visit is offered (*Move it to…*). The visit being moved is left out of `existing` by the
 * caller, so its own time counts as free. Undefined when nobody's days have room.
 */
export function firstFreeTime(
  project: SlotRequest,
  window: SlotWindow,
  people: readonly string[],
  existing: ScheduleFacts,
  options: SuggestOptions = {},
): FreeTime | undefined {
  if (people.length === 0) return undefined;
  return freeTimes(project, window, [...new Set(people)].sort(), existing, options).sort(
    (a, b) => a.startsAt.getTime() - b.startsAt.getTime(),
  )[0];
}

/**
 * Free times for a visit (docs/03-roadmap-appendix/phase4.md §7.2, PRJ-04): for each engineer and
 * each day of the window, the earliest start in each gap of their working day (09:30 to 18:00
 * IST by default) at which the visit fits with no conflict at all (`findScheduleConflicts()`
 * finds none). After a visit, a gap opens once the buffer and the trip to this site have passed.
 *
 * Ranked by the travel from the engineer's visit before on the same day, shortest first; a time
 * with no known trip (the engineer's first visit of the day, or a site without coordinates) comes
 * after every known one, since where they start from is not known. Equal scores go by the earlier
 * start, then by the engineer's id, so the order is the same every time. Nothing is saved: J9's
 * booking and the Orchestrator offer these, and a person confirms (PRJ-04).
 */
export function suggestSlots(
  project: SlotRequest,
  window: SlotWindow,
  engineers: readonly string[],
  existing: ScheduleFacts,
  options: SuggestOptions = {},
): SlotSuggestion[] {
  const limit = options.limit ?? 10;
  const found: SlotSuggestion[] = [];
  for (const engineerId of [...new Set(engineers)].sort()) {
    for (const free of freeTimes(project, window, [engineerId], existing, options)) {
      found.push({ engineerId, ...free });
    }
  }
  const score = (s: SlotSuggestion) => s.travelMin ?? Number.POSITIVE_INFINITY;
  return found
    .sort(
      (a, b) =>
        score(a) - score(b) ||
        a.startsAt.getTime() - b.startsAt.getTime() ||
        a.engineerId.localeCompare(b.engineerId),
    )
    .slice(0, limit);
}
