import {
  DomainError,
  hasGrant,
  ProjectVisitsDto,
  ProjectVisitsInput,
  StepVisitsDto,
  StepVisitsInput,
  SUBSIDY_VISIT_STAGES,
  SubsidyVisitStageSchema,
  VisitBookedCheckDto,
  VisitBookedCheckInput,
  VisitCancelCheckDto,
  VisitCancelCheckInput,
  VisitContactDto,
  VisitsToComeDto,
  type ProjectVisitDto,
} from '@shakti/contracts';
import { schema, type RequestContext } from '@shakti/db';
import { and, asc, desc, eq, gt, inArray, isNull, ne, sql } from 'drizzle-orm';
import { checkPermission, isAgent } from '../../command/run-command';
import { stepVisits, subsidyVisitOpen } from '../../commands/projects/schedule-shared';
import { visitsWithoutPerson } from '../../projects/can-come';
import { callOptOut } from '../calls/consent';
import { parseQueryInput } from '../parse-input';

/**
 * A project's own visits (docs/03-roadmap-appendix/phase4.md §7.2, PRD PRJ-04): what its page says
 * of them and what Book a visit opens for, and the customer's number a visit's details show. The
 * board's reads are in `schedule-board.ts`.
 */

type VisitReadContext = Pick<RequestContext, 'tx' | 'principal' | 'entityIds'>;

/** The most visits of one project its page reads. */
const VISITS_MAX = 50;

function requireCompany(ctx: VisitReadContext, entityId: number): void {
  if (!ctx.entityIds.includes(entityId)) {
    throw new DomainError('forbidden', 'entity outside the request scope', { entityId });
  }
}

/** A project's visits not cancelled, the latest first (`schedule_slots_project_idx`). */
export function projectVisitsQuery(
  ctx: Pick<RequestContext, 'tx'>,
  entityId: number,
  projectId: string,
) {
  const s = schema.scheduleSlots;
  const m = schema.projectMilestones;
  return ctx.tx
    .select({
      id: s.id,
      subsidyStage: s.subsidyStage,
      // One of the two is always there (`schedule_slots_purpose_check`).
      stepKey: sql<string>`coalesce(${m.key}, ${s.subsidyStage})`,
      stepTitle: m.title,
      who: sql<string | null>`coalesce(${schema.principals.displayName}, ${schema.crews.name})`,
      startsAt: s.startsAt,
      endsAt: s.endsAt,
      state: s.state,
    })
    .from(s)
    .leftJoin(m, eq(m.id, s.milestoneId))
    .leftJoin(schema.principals, eq(schema.principals.id, s.engineerId))
    .leftJoin(schema.crews, eq(schema.crews.id, s.crewId))
    .where(and(eq(s.projectId, projectId), eq(s.entityId, entityId), ne(s.state, 'cancelled')))
    .orderBy(desc(s.startsAt), desc(s.id))
    .limit(VISITS_MAX);
}

/** What a visit booked now would be for; null when nothing is left to visit the project for. */
async function nextPurpose(
  ctx: VisitReadContext,
  project: { id: string; flow: string; state: string },
): Promise<ProjectVisitsDto['next']> {
  if (project.state !== 'active') return null;
  if (project.flow === 'surya_ghar') {
    const a = schema.subsidyApplications;
    const [flow] = await ctx.tx
      .select({ state: a.state })
      .from(a)
      .where(eq(a.projectId, project.id))
      .limit(1);
    const stage =
      flow && SUBSIDY_VISIT_STAGES.find((candidate) => subsidyVisitOpen(flow.state, candidate));
    return stage === undefined
      ? null
      : { milestoneId: null, subsidyStage: stage, stepKey: stage, stepTitle: null };
  }
  const m = schema.projectMilestones;
  const [step] = await ctx.tx
    .select({ id: m.id, key: m.key, title: m.title })
    .from(m)
    .where(and(eq(m.projectId, project.id), eq(m.state, 'open')))
    .orderBy(asc(m.position))
    .limit(1);
  return step
    ? { milestoneId: step.id, subsidyStage: null, stepKey: step.key, stepTitle: step.title }
    : null;
}

/**
 * A project's visits as its page says them, for whoever reads the project; one the caller does not
 * read, or of another company, is not found.
 */
export async function projectVisits(
  ctx: VisitReadContext,
  rawInput: unknown,
  now = new Date(),
): Promise<ProjectVisitsDto> {
  const input = parseQueryInput(ProjectVisitsInput, rawInput, 'projects.visits.list');
  checkPermission(ctx.principal, 'projects.read', 'own');
  requireCompany(ctx, input.entityId);
  const p = schema.projects;
  const [project] = await ctx.tx
    .select({ id: p.id, projectNo: p.projectNo, flow: p.flow, state: p.state })
    .from(p)
    .where(and(eq(p.id, input.projectId), eq(p.entityId, input.entityId)))
    .limit(1);
  if (!project) {
    throw new DomainError('not_found', 'project not found', { reason: 'project_missing' });
  }
  const rows = await projectVisitsQuery(ctx, input.entityId, project.id);
  // Told to whoever reads the company's projects; whoever reads their own alone is on them.
  const without = hasGrant(ctx.principal.permissions, 'projects.read', 'entity')
    ? new Set((await visitsWithoutPerson(ctx.tx, input.entityId)).slotIds)
    : new Set<string>();
  const visits = rows.map((r): ProjectVisitDto => ({
    ...r,
    subsidyStage: SubsidyVisitStageSchema.nullable().parse(r.subsidyStage),
    startsAt: r.startsAt.toISOString(),
    endsAt: r.endsAt.toISOString(),
    state: r.state as ProjectVisitDto['state'],
    needsSomebody: without.has(r.id),
  }));
  const undone = visits.filter((v) => v.state !== 'done').reverse();
  const ended = (v: ProjectVisitDto) => Date.parse(v.endsAt) <= now.getTime();
  return ProjectVisitsDto.parse({
    projectId: project.id,
    projectNo: project.projectNo,
    next: await nextPurpose(ctx, project),
    open: undone.filter((v) => !ended(v)),
    passed: undone.filter(ended),
    lastDone: visits.find((v) => v.state === 'done') ?? null,
  });
}

/** The visits still to come of one project, counted (`schedule_slots_project_idx`). */
export function visitsToComeQuery(
  ctx: Pick<RequestContext, 'tx'>,
  entityId: number,
  projectId: string,
) {
  const p = schema.projects;
  const s = schema.scheduleSlots;
  return ctx.tx
    .select({
      toCome: sql<number>`count(${s.id})::int`,
      told: sql<number>`(count(${s.id}) filter (where ${s.state} = 'confirmed'))::int`,
    })
    .from(p)
    .leftJoin(
      s,
      and(
        eq(s.projectId, p.id),
        eq(s.entityId, p.entityId),
        inArray(s.state, ['proposed', 'confirmed']),
        gt(s.startsAt, sql`now()`),
      ),
    )
    .where(and(eq(p.id, projectId), eq(p.entityId, entityId)))
    .groupBy(p.id);
}

/**
 * How many visits still to come the end of the project would cancel now, and how many of them are
 * confirmed, whose engineers or crews are told: what the question before it says, read when it opens
 * (docs/03-roadmap-appendix/phase4.md §7.2). It counts what `app.cancel_visits_of_ended_project()`
 * cancels, so it is for a person who reads every visit of the company.
 */
export async function visitsToCome(
  ctx: VisitReadContext,
  rawInput: unknown,
): Promise<VisitsToComeDto> {
  const input = parseQueryInput(ProjectVisitsInput, rawInput, 'projects.visits.to_come');
  checkPermission(ctx.principal, 'projects.read', 'entity');
  requireCompany(ctx, input.entityId);
  const [row] = await visitsToComeQuery(ctx, input.entityId, input.projectId);
  if (!row) {
    throw new DomainError('not_found', 'project not found', { reason: 'project_missing' });
  }
  return VisitsToComeDto.parse(row);
}

/**
 * Whether the customer would be told on WhatsApp of a visit of the project cancelled now, or of its
 * confirmed visits still to come when the project ends (no visit named): what the
 * question before a cancel says, by the queue's own rules (`app.visit_cancel_check()`). For a person
 * who books the company's visits or runs its projects, never an agent; it names no customer and no
 * number, so it asks for neither right. A project of another company is not found.
 */
export async function visitCancelCheck(
  ctx: VisitReadContext,
  rawInput: unknown,
): Promise<VisitCancelCheckDto> {
  const input = parseQueryInput(VisitCancelCheckInput, rawInput, 'projects.visits.cancel_check');
  if (isAgent(ctx.principal)) {
    throw new DomainError('forbidden', 'a visit is cancelled by people, not agents');
  }
  if (!hasGrant(ctx.principal.permissions, 'projects.schedule.write', 'entity')) {
    checkPermission(ctx.principal, 'projects.write', 'entity');
  }
  requireCompany(ctx, input.entityId);
  const [row] = (await ctx.tx.execute(
    sql`select app.visit_cancel_check(${input.entityId}::smallint, ${input.projectId}::uuid,
                                      ${input.slotId}::uuid) as answer`,
  )) as unknown as { answer: string | null }[];
  if (row?.answer == null) {
    throw new DomainError('not_found', 'project not found', { reason: 'project_missing' });
  }
  return VisitCancelCheckDto.parse(row);
}

/**
 * The visits that stand for the step or stage a visit is booked for, as the form shows them beside
 * it and sends them with the booking (`StepVisitsAsRead`), for whoever books the company's visits. A
 * project of another company has none.
 */
export async function visitsOfStep(
  ctx: VisitReadContext,
  rawInput: unknown,
): Promise<StepVisitsDto> {
  const input = parseQueryInput(StepVisitsInput, rawInput, 'projects.visits.of_step');
  checkPermission(ctx.principal, 'projects.schedule.write', 'entity');
  requireCompany(ctx, input.entityId);
  const rows = await stepVisits(ctx.tx, input.entityId, input.projectId, input);
  return StepVisitsDto.parse({
    visits: rows.map((r) => ({
      id: r.id,
      startsAt: r.startsAt.toISOString(),
      engineerId: r.engineerId,
      crewId: r.crewId,
      state: r.state,
    })),
  });
}

/**
 * Whether the customer would be told on WhatsApp of a visit of the project booked or moved now: what
 * the form says before it is saved, by the queue's own rules (`app.visit_booked_check()`). For a
 * person who books the company's visits, never an agent; it names no customer and no number. A
 * project of another company is not found.
 */
export async function visitBookedCheck(
  ctx: VisitReadContext,
  rawInput: unknown,
): Promise<VisitBookedCheckDto> {
  const input = parseQueryInput(VisitBookedCheckInput, rawInput, 'projects.visits.booked_check');
  if (isAgent(ctx.principal)) {
    throw new DomainError('forbidden', 'a visit is booked by people, not agents');
  }
  checkPermission(ctx.principal, 'projects.schedule.write', 'entity');
  requireCompany(ctx, input.entityId);
  const [row] = (await ctx.tx.execute(
    sql`select app.visit_booked_check(${input.entityId}::smallint,
                                      ${input.projectId}::uuid) as answer`,
  )) as unknown as { answer: string | null }[];
  if (row?.answer == null) {
    throw new DomainError('not_found', 'project not found', { reason: 'project_missing' });
  }
  return VisitBookedCheckDto.parse(row);
}

/**
 * The customer's main number for a visit's details: a person who books visits and reads the
 * project's customer (`crm.account.read`, row security deciding which) sees it, as Account 360
 * shows it; anyone else gets null. Never an agent (docs/07-security.md §3.3).
 */
export async function visitContact(
  ctx: VisitReadContext,
  rawInput: unknown,
): Promise<VisitContactDto> {
  const input = parseQueryInput(ProjectVisitsInput, rawInput, 'projects.visits.contact');
  if (isAgent(ctx.principal)) {
    throw new DomainError('forbidden', 'a customer’s number is for people, not agents');
  }
  checkPermission(ctx.principal, 'projects.schedule.write', 'entity');
  requireCompany(ctx, input.entityId);
  if (!hasGrant(ctx.principal.permissions, 'crm.account.read', 'own')) return null;
  const p = schema.projects;
  const ae = schema.accountEntities;
  const [customer] = await ctx.tx
    .select({ accountId: p.accountId })
    .from(p)
    // The customer as this company deals with them, under the customer's own read rule.
    .innerJoin(ae, and(eq(ae.accountId, p.accountId), eq(ae.entityId, p.entityId)))
    .where(and(eq(p.id, input.projectId), eq(p.entityId, input.entityId)))
    .limit(1);
  if (!customer) return null;
  const ac = schema.accountContacts;
  const c = schema.contacts;
  const ph = schema.contactPhones;
  const [phone] = await ctx.tx
    .select({ e164: ph.e164, isDnd: ph.isDnd })
    .from(ac)
    .innerJoin(c, eq(c.id, ac.contactId))
    .innerJoin(ph, eq(ph.contactId, ac.contactId))
    .where(and(eq(ac.accountId, customer.accountId), isNull(c.archivedAt)))
    .orderBy(
      sql`${ac.role} <> 'owner'`,
      desc(ph.isPrimary),
      asc(c.name),
      asc(ph.createdAt),
      asc(ph.id),
    )
    .limit(1);
  return VisitContactDto.parse({
    phone: phone
      ? {
          e164: phone.e164,
          mayCall: !phone.isDnd && !(await callOptOut(ctx.tx, customer.accountId)),
        }
      : null,
  });
}
