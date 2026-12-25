import {
  DocumentRequirementKeySchema,
  DomainError,
  hasGrant,
  IdSchema,
  ORCHESTRATOR_ACTION_TYPES,
  type InboxProjectDto,
} from '@shakti/contracts';
import { schema, type RequestContext } from '@shakti/db';
import { asc, inArray, sql } from 'drizzle-orm';
import { z } from 'zod';
import { AGENT_DEFAULTS } from '../../ai/agent-defaults';
import { assessVisit, visitPeople } from '../../commands/projects/schedule-shared';
import { stepClock } from '../../projects/sla';
import { customersOf } from '../projects/list-projects';

// What the Agent Inbox shows of an Orchestrator suggestion about a project (AG2, the run file's
// point 13), read under the viewer's own grants and policies: the project's number and its
// customer (as the projects list names them), the step, the days an alert's step is late, the owner, the missing documents of a request and the trip to a
// visit. A viewer who does not read the project sees none of it. No number or address
// of the customer, no amount.

type Ctx = Pick<RequestContext, 'tx' | 'principal' | 'entityIds'>;

/** One suggestion about a project, as the inbox lists it. */
export interface ProjectCardSource {
  itemId: string;
  projectId: string;
  actionType: string | null;
  input: Readonly<Record<string, unknown>>;
}

const text = (v: unknown): string | null => (typeof v === 'string' ? v : null);
const id = (v: unknown): string | null => (IdSchema.safeParse(v).success ? (v as string) : null);

/** The card facts of each suggestion whose project the viewer reads, by inbox item id. */
export async function projectCardFacts(
  ctx: Ctx,
  sources: readonly ProjectCardSource[],
): Promise<Map<string, InboxProjectDto>> {
  const facts = new Map<string, InboxProjectDto>();
  if (sources.length === 0) return facts;
  const p = schema.projects;
  const projects = await ctx.tx
    .select({
      id: p.id,
      entityId: p.entityId,
      projectNo: p.projectNo,
      state: p.state,
      createdAt: p.createdAt,
      stateChangedAt: p.stateChangedAt,
      ownerId: p.ownerId,
    })
    .from(p)
    .where(inArray(p.id, [...new Set(sources.map((s) => s.projectId))]));
  if (projects.length === 0) return facts;
  const m = schema.projectMilestones;
  const steps = await ctx.tx
    .select({
      id: m.id,
      projectId: m.projectId,
      key: m.key,
      title: m.title,
      position: m.position,
      state: m.state,
      doneAt: m.doneAt,
    })
    .from(m)
    .where(
      inArray(
        m.projectId,
        projects.map((r) => r.id),
      ),
    )
    .orderBy(asc(m.projectId), asc(m.position));
  const owners = projects.map((r) => r.ownerId).filter((v): v is string => v !== null);
  const who = schema.principals;
  const names = new Map(
    owners.length === 0
      ? []
      : (
          await ctx.tx
            .select({ id: who.id, name: who.displayName })
            .from(who)
            .where(inArray(who.id, owners))
        ).map((r) => [r.id, r.name] as const),
  );
  const customers = await customersOf(
    ctx,
    projects.map((r) => r.id),
  );
  const scheduler = hasGrant(ctx.principal.permissions, 'projects.schedule.write', 'entity');

  for (const source of sources) {
    const project = projects.find((r) => r.id === source.projectId);
    if (project === undefined) continue;
    const ofProject = steps.filter((s) => s.projectId === project.id);
    const milestoneId = id(source.input.milestoneId);
    const stepKey = text(source.input.stepKey);
    const step =
      milestoneId !== null
        ? ofProject.find((s) => s.id === milestoneId)
        : ofProject.find((s) => s.key === stepKey);
    let daysLate: number | null = null;
    let missing: InboxProjectDto['missing'] = [];
    let travelMin: number | null = null;
    if (source.actionType === ORCHESTRATOR_ACTION_TYPES.sla) {
      const clock = stepClock(
        project,
        ofProject,
        [],
        new Date(),
        AGENT_DEFAULTS.orchestrator.stepSlaDays,
      );
      daysLate = clock?.stepId === milestoneId ? clock.daysLate : null;
    }
    if (source.actionType === ORCHESTRATOR_ACTION_TYPES.documents && stepKey !== null) {
      const keys = (await ctx.tx.execute(
        sql`select k from app.project_missing_documents(${project.id}::uuid, ${stepKey}) k`,
      )) as unknown as { k: string }[];
      missing = keys
        .map((k) => DocumentRequirementKeySchema.safeParse(k.k))
        .flatMap((r) => (r.success ? [r.data] : []));
    }
    if (source.actionType === ORCHESTRATOR_ACTION_TYPES.visit && scheduler) {
      travelMin = await visitTrip(ctx, project.entityId, project.id, source.input);
    }
    facts.set(source.itemId, {
      projectId: project.id,
      projectNo: project.projectNo,
      customerName: customers.get(project.id)?.accountName ?? null,
      stepKey: step?.key ?? stepKey,
      stepTitle: step?.title ?? null,
      daysLate,
      ownerName: project.ownerId === null ? null : (names.get(project.ownerId) ?? null),
      missing,
      travelMin,
    });
  }
  return facts;
}

const VisitInput = z.object({
  engineerId: IdSchema.nullable().default(null),
  crewId: IdSchema.nullable().default(null),
  startsAt: z.iso.datetime(),
  endsAt: z.iso.datetime(),
});

/** The trip to a proposed visit from the engineer's visit before that day, as J5 works it out. */
async function visitTrip(
  ctx: Ctx,
  entityId: number,
  projectId: string,
  input: Readonly<Record<string, unknown>>,
): Promise<number | null> {
  const visit = VisitInput.safeParse(input);
  if (!visit.success) return null;
  const plan = {
    // A visit not yet made is checked under an id no visit has.
    slotId: '00000000-0000-0000-0000-000000000000',
    entityId,
    projectId,
    engineerId: visit.data.engineerId,
    crewId: visit.data.crewId,
    startsAt: new Date(visit.data.startsAt),
    endsAt: new Date(visit.data.endsAt),
  };
  try {
    return (await assessVisit(ctx.tx, plan, await visitPeople(ctx.tx, plan))).travelMin;
  } catch (error) {
    // An engineer who left the company, or a crew removed since: no trip to show.
    if (error instanceof DomainError) return null;
    throw error;
  }
}

/** The crews a page of suggestions names, by id, as the viewer reads them. */
export async function crewNames(ctx: Ctx, ids: readonly string[]): Promise<Map<string, string>> {
  const unique = [...new Set(ids)];
  if (unique.length === 0) return new Map();
  const c = schema.crews;
  const rows = await ctx.tx.select({ id: c.id, name: c.name }).from(c).where(inArray(c.id, unique));
  return new Map(rows.map((r) => [r.id, r.name]));
}
