import { DomainError } from '@shakti/contracts';
import type { RequestTx } from '@shakti/db';
import { sql } from 'drizzle-orm';
import type { CommandContext } from '../../command/context';
import type { AwayFact, GeoPoint, ScheduleFacts, VisitFact } from '../../projects/schedule';
import { requireEntity } from '../crm/opportunity-shared';

/**
 * What the WhatsApp Concierge's visit tool shares (J9, docs/03-roadmap-appendix/phase4.md §8.2):
 * the chat its run is bound to, the chat's customer's projects waiting for a visit
 * (`app.visit_projects()`), and the company's Field Engineers' busy times
 * (`app.visit_offer_busy()`), all read through narrow definers, since the Concierge holds no
 * project or schedule grant. Nothing here reads the customer's words.
 */

/** A project of the chat's own customer whose current step waits for a visit. */
export interface VisitProject {
  projectId: string;
  projectNo: string;
  milestoneId: string;
  stepKey: string;
  stepTitle: string | null;
  point: GeoPoint | null;
}

const pointOf = (lat: string | null, lng: string | null): GeoPoint | null =>
  lat === null || lng === null ? null : { lat: Number(lat), lng: Number(lng) };

/**
 * The tool acts only for the chat its run is bound to, in a company of the request: a chat named
 * otherwise (another chat, or a run bound to none) is refused.
 */
export async function requireBoundThread(
  ctx: CommandContext,
  entityId: number,
  threadId: string,
): Promise<void> {
  requireEntity(ctx, entityId);
  const [bound] = (await ctx.tx.execute(
    sql`select app.agent_thread_id()::text as thread_id`,
  )) as unknown as { thread_id: string | null }[];
  if (bound?.thread_id !== threadId) {
    throw new DomainError('forbidden', 'the tool acts only for the chat its run is bound to', {
      reason: 'visit_thread_unbound',
    });
  }
}

/** The chat's customer's projects waiting for a visit, oldest first (`app.visit_projects()`). */
export async function visitProjects(tx: RequestTx): Promise<VisitProject[]> {
  const rows = (await tx.execute(
    sql`select project_id::text as project_id, project_no, milestone_id::text as milestone_id,
               step_key, step_title, lat::text as lat, lng::text as lng
          from app.visit_projects()`,
  )) as unknown as {
    project_id: string;
    project_no: string;
    milestone_id: string;
    step_key: string;
    step_title: string | null;
    lat: string | null;
    lng: string | null;
  }[];
  return rows.map((r) => ({
    projectId: r.project_id,
    projectNo: r.project_no,
    milestoneId: r.milestone_id,
    stepKey: r.step_key,
    stepTitle: r.step_title,
    point: pointOf(r.lat, r.lng),
  }));
}

/**
 * Holds the project's picks for the rest of the transaction, so of two picks at once, of one offer
 * or of two, in one chat or in two of the customer's, the second waits and then reads what the
 * first left. Taken before the pick's first check: every statement sees only what was committed
 * when it began, so checks made on both sides of the other's commit would contradict each other.
 */
export async function lockVisitPicks(tx: RequestTx, projectId: string): Promise<void> {
  await tx.execute(
    sql`select pg_advisory_xact_lock(hashtextextended(${`visit-picks:${projectId}`}, 0))`,
  );
}

/** The project the tool may offer a visit to now, or `visit_project_missing`. */
export async function requireVisitProject(tx: RequestTx, projectId: string): Promise<VisitProject> {
  const found = (await visitProjects(tx)).find((p) => p.projectId === projectId);
  if (found === undefined) {
    throw new DomainError('not_found', "no project of the chat's customer waits for a visit", {
      reason: 'visit_project_missing',
    });
  }
  return found;
}

/** Kilometres per degree of latitude, as `distanceKm()` reckons a great circle. */
const KM_PER_DEGREE = (6371 * Math.PI) / 180;

/**
 * A point as far from `site` as a visit is, due north of it: the conflict check and the slot finder
 * reckon travel only between the visit planned at `site` and each other visit, so the distance is
 * all they need, and the Concierge never holds another customer's coordinates (the review's
 * finding 7).
 */
export function pointAtDistance(site: GeoPoint | null, km: number | null): GeoPoint | null {
  if (site === null || km === null) return null;
  return { lat: site.lat + km / KM_PER_DEGREE, lng: site.lng };
}

/**
 * The company's Field Engineers and their visits and time away in every company between two times
 * (`app.visit_offer_busy()`), as the slot finder and the conflict check read them for a visit at
 * the project's site: each other visit by its distance from that site, never its place.
 */
export async function visitBusy(
  tx: RequestTx,
  project: Pick<VisitProject, 'projectId' | 'point'>,
  from: Date,
  to: Date,
): Promise<{ engineers: string[]; facts: ScheduleFacts }> {
  const rows = (await tx.execute(
    sql`select person_id::text as person_id, kind, item_id::text as item_id, starts_at, ends_at,
               distance_km
          from app.visit_offer_busy(${project.projectId}::uuid, ${from.toISOString()}::timestamptz,
                                    ${to.toISOString()}::timestamptz)`,
  )) as unknown as {
    person_id: string;
    kind: 'engineer' | 'slot' | 'away';
    item_id: string | null;
    starts_at: Date | string | null;
    ends_at: Date | string | null;
    distance_km: number | string | null;
  }[];
  const engineers: string[] = [];
  const visits = new Map<string, VisitFact & { personIds: string[] }>();
  const away: AwayFact[] = [];
  for (const r of rows) {
    if (r.kind === 'engineer') {
      engineers.push(r.person_id);
      continue;
    }
    if (r.starts_at === null || r.ends_at === null) continue;
    const startsAt = new Date(r.starts_at);
    const endsAt = new Date(r.ends_at);
    if (r.kind === 'away') {
      away.push({ id: r.item_id, personId: r.person_id, startsAt, endsAt, kind: null });
      continue;
    }
    if (r.item_id === null) continue;
    const known = visits.get(r.item_id);
    if (known) {
      if (!known.personIds.includes(r.person_id)) known.personIds.push(r.person_id);
    } else {
      visits.set(r.item_id, {
        id: r.item_id,
        personIds: [r.person_id],
        startsAt,
        endsAt,
        point: pointAtDistance(
          project.point,
          r.distance_km === null ? null : Number(r.distance_km),
        ),
      });
    }
  }
  return { engineers: engineers.sort(), facts: { visits: [...visits.values()], away } };
}
