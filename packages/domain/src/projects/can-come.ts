import type { RequestTx } from '@shakti/db';
import { sql } from 'drizzle-orm';
import type { AwayFact, GeoPoint, GoneFact, NotGoing, VisitFact } from './schedule';

/**
 * Whether a person can come at an hour (docs/runs/phase7/fu-booked-and-away.md): the one read the
 * board, the clash check, a booking, a crew and the free times ask. The rule of who cannot come, and
 * why, stands in the database (`app.who_cannot_come()`); what stands in a visit's way is named from
 * these facts by `findScheduleConflicts()` and `whoCannotGo()` alone.
 */

export const pointOf = (lat: string | null, lng: string | null): GeoPoint | null =>
  lat === null || lng === null ? null : { lat: Number(lat), lng: Number(lng) };

/** Time away the schedule holds, with the company it was recorded in. */
export type ScheduledAway = AwayFact & { id: string; entityId: number };

/** A visit the schedule holds, with the company it is of. */
export type ScheduledVisit = VisitFact & { entityId: number };

/** The people's visits not cancelled and their time away (`app.schedule_busy()`), in every company. */
async function busyFacts(
  tx: RequestTx,
  people: readonly string[],
  from: Date,
  to: Date,
): Promise<{ visits: ScheduledVisit[]; away: ScheduledAway[] }> {
  if (people.length === 0) return { visits: [], away: [] };
  const rows = (await tx.execute(
    sql`select person_id::text as person_id, kind, item_id::text as item_id, entity_id, starts_at, ends_at,
               lat::text as lat, lng::text as lng, away_kind
          from app.schedule_busy(${`{${[...new Set(people)].join(',')}}`}::uuid[],
                                 ${from.toISOString()}::timestamptz, ${to.toISOString()}::timestamptz)`,
  )) as unknown as {
    person_id: string;
    kind: 'slot' | 'away';
    item_id: string;
    entity_id: number;
    starts_at: Date | string;
    ends_at: Date | string;
    lat: string | null;
    lng: string | null;
    away_kind: 'leave' | 'training' | 'other' | null;
  }[];
  const visits = new Map<string, ScheduledVisit & { personIds: string[] }>();
  const away: ScheduledAway[] = [];
  for (const r of rows) {
    const startsAt = new Date(r.starts_at);
    const endsAt = new Date(r.ends_at);
    if (r.kind === 'away') {
      away.push({
        id: r.item_id,
        personId: r.person_id,
        entityId: r.entity_id,
        startsAt,
        endsAt,
        // Another company's time away comes with no kind (`app.schedule_busy()`).
        kind: r.away_kind,
      });
      continue;
    }
    const known = visits.get(r.item_id);
    if (known) {
      if (!known.personIds.includes(r.person_id)) known.personIds.push(r.person_id);
    } else {
      visits.set(r.item_id, {
        id: r.item_id,
        entityId: r.entity_id,
        personIds: [r.person_id],
        startsAt,
        endsAt,
        point: pointOf(r.lat, r.lng),
      });
    }
  }
  return { visits: [...visits.values()], away };
}

/** What says who of the people can come when: their visits, their time away, and who goes on none. */
export interface ComingFacts {
  visits: ScheduledVisit[];
  /** Time away the schedule holds. */
  away: ScheduledAway[];
  /** Leave asked for and not answered: no kind, no reason, no company. */
  asked: AwayFact[];
  /** When they can go on no visit of the company, whatever the time. */
  gone: GoneFact[];
}

/**
 * The facts of people between two times, at most 15 days apart, for a visit of the company
 * (`app.schedule_busy()` and `app.schedule_people()`).
 */
export async function comingFacts(
  tx: RequestTx,
  entityId: number,
  people: readonly string[],
  from: Date,
  to: Date,
): Promise<ComingFacts> {
  if (people.length === 0) return { visits: [], away: [], asked: [], gone: [] };
  const busy = await busyFacts(tx, people, from, to);
  const rows = (await tx.execute(
    sql`select person_id::text as person_id, why, starts_at, ends_at
          from app.schedule_people(${entityId}::smallint,
                                   ${`{${[...new Set(people)].join(',')}}`}::uuid[],
                                   ${from.toISOString()}::timestamptz, ${to.toISOString()}::timestamptz)`,
  )) as unknown as {
    person_id: string;
    why: 'no_role' | 'left' | 'no_sign_in' | 'asked';
    starts_at: Date | string;
    ends_at: Date | string;
  }[];
  const facts: ComingFacts = { ...busy, asked: [], gone: [] };
  for (const r of rows) {
    const time = {
      personId: r.person_id,
      startsAt: new Date(r.starts_at),
      endsAt: new Date(r.ends_at),
    };
    if (r.why === 'asked') facts.asked.push({ ...time, id: null, kind: null, asked: true });
    else facts.gone.push({ ...time, why: r.why === 'no_sign_in' ? 'no_sign_in' : 'left' });
  }
  return facts;
}

/** Everything that keeps them from a free time: away, asked to be away, and no visit of theirs at all. */
export const notFree = (facts: ComingFacts): AwayFact[] => [
  ...facts.away,
  ...facts.asked,
  ...facts.gone.map(({ personId, startsAt, endsAt }) => ({
    id: null,
    personId,
    startsAt,
    endsAt,
    kind: null,
  })),
];

/**
 * Which of `people` can go on no visit of the company as things stand now (`app.people_not_going()`):
 * whoever left, has no role there that opens a project, or cannot sign in yet. For the lists people
 * are chosen from; a visit is held to its own hours (`comingFacts()`).
 */
export async function peopleNotGoing(
  tx: RequestTx,
  entityId: number,
  people: readonly string[],
): Promise<Map<string, NotGoing>> {
  if (people.length === 0) return new Map();
  const rows = (await tx.execute(
    sql`select person_id::text as person_id, why
          from app.people_not_going(${entityId}::smallint,
                                    ${`{${[...new Set(people)].join(',')}}`}::uuid[])`,
  )) as unknown as { person_id: string; why: NotGoing }[];
  return new Map(rows.map((r) => [r.person_id, r.why]));
}

/**
 * Leave of a visit's people that meets it and that the board does not say yet, approved or asked for
 * (`app.leave_meeting_visit()`): the schedule holds the leave only of people who go on visits, and
 * this visit may be the first of somebody, whose leave its own event brings a moment later. Read
 * only as a visit or a crew is saved, by whoever saves it, so nobody can look up a person's leave
 * day by day with the board's check.
 */
export async function leaveMeeting(
  tx: RequestTx,
  plan: { entityId: number; startsAt: Date; endsAt: Date },
  people: readonly string[],
): Promise<AwayFact[]> {
  if (people.length === 0) return [];
  const rows = (await tx.execute(
    sql`select person_id::text as person_id, away_kind
          from app.leave_meeting_visit(${plan.entityId}::smallint,
                                       ${`{${[...new Set(people)].join(',')}}`}::uuid[],
                                       ${plan.startsAt.toISOString()}::timestamptz,
                                       ${plan.endsAt.toISOString()}::timestamptz)`,
  )) as unknown as { person_id: string; away_kind: 'leave' | 'asked' | null }[];
  return rows.map((r) => ({
    id: null,
    personId: r.person_id,
    startsAt: plan.startsAt,
    endsAt: plan.endsAt,
    kind: r.away_kind === 'asked' ? null : r.away_kind,
    ...(r.away_kind === 'asked' ? { asked: true } : {}),
  }));
}

/** The key of one person on one visit. */
const holding = (slotId: string, personId: string) => `${slotId}:${personId}`;

/** The visits still to come of a company whose person cannot come. */
export interface VisitsWithoutPerson {
  /** Their ids, the soonest first. */
  slotIds: string[];
  /** Whether this person cannot come on this visit. */
  has: (slotId: string, personId: string) => boolean;
}

/**
 * The company's visits to come, kept or confirmed, whose person, by name or in the crew, cannot come
 * at their hour (`app.visits_needing_somebody()`), for whoever books its visits or reads its projects.
 */
export async function visitsWithoutPerson(
  tx: RequestTx,
  entityId: number,
): Promise<VisitsWithoutPerson> {
  const rows = (await tx.execute(
    sql`select slot_id::text as slot_id, person_id::text as person_id
          from app.visits_needing_somebody(${entityId}::smallint)`,
  )) as unknown as { slot_id: string; person_id: string }[];
  const held = new Set(rows.map((r) => holding(r.slot_id, r.person_id)));
  return {
    slotIds: [...new Set(rows.map((r) => r.slot_id))],
    has: (slotId, personId) => held.has(holding(slotId, personId)),
  };
}
