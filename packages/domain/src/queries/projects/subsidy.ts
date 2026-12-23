import {
  DomainError,
  GetSubsidyFlowInput,
  SUBSIDY_GATE_KEYS,
  SUBSIDY_QUEUE_LIMIT,
  SUBSIDY_STAGES,
  SubsidyFlowDto,
  SubsidyQueueDto,
  SubsidyQueueInput,
  SubsidyViewDto,
  type DocumentRequirementKey,
  type SubsidyGateEventDto,
} from '@shakti/contracts';
import { schema, type RequestContext, type RequestTx } from '@shakti/db';
import { and, asc, eq, inArray, ne, notInArray, sql } from 'drizzle-orm';
import { checkPermission } from '../../command/run-command';
import { parseQueryInput } from '../parse-input';

/*
 * J4 PM Surya Ghar and subsidy gates (docs/03-roadmap-appendix/phase4.md §7.1): a project's
 * subsidy flow as the caller reads it, with its project, under the row security of the
 * application, its gates and their history.
 */

export type SubsidyApplicationRow = typeof schema.subsidyApplications.$inferSelect;
export type SubsidyGateRow = typeof schema.subsidyGates.$inferSelect;

/**
 * The mandatory requirements of a project's stage with no filed document (J3's
 * `app.project_missing_documents()`), in the requirements' order.
 */
export async function stageMissingDocuments(
  tx: RequestTx,
  projectId: string,
  stage: string,
): Promise<DocumentRequirementKey[]> {
  const rows = (await tx.execute(
    sql`select missing from app.project_missing_documents(${projectId}::uuid, ${stage}) as missing`,
  )) as unknown as { missing: DocumentRequirementKey }[];
  return rows.map((r) => r.missing);
}

/** The project's application, if its flow is open and the caller reads it. */
export async function readApplication(
  tx: RequestTx,
  entityId: number,
  projectId: string,
): Promise<SubsidyApplicationRow | undefined> {
  const a = schema.subsidyApplications;
  const [row] = await tx
    .select()
    .from(a)
    .where(and(eq(a.projectId, projectId), eq(a.entityId, entityId)))
    .limit(1);
  return row;
}

/** The application's gates in their order. */
export async function readGates(tx: RequestTx, applicationId: string): Promise<SubsidyGateRow[]> {
  const g = schema.subsidyGates;
  return tx.select().from(g).where(eq(g.applicationId, applicationId)).orderBy(asc(g.position));
}

const ENDED = new Set(['completed', 'cancelled']);

/**
 * A project's subsidy flow: the application, each gate with what its stage still needs and its
 * history oldest first, and what the current stage still needs. Not found when the project has no
 * open flow or the caller does not read it. What is missing is asked only while the flow runs.
 */
export async function readSubsidyFlow(
  tx: RequestTx,
  entityId: number,
  projectId: string,
): Promise<SubsidyFlowDto> {
  const app = await readApplication(tx, entityId, projectId);
  if (!app) {
    throw new DomainError('not_found', 'the subsidy flow is not open', {
      reason: 'subsidy_flow_missing',
    });
  }
  const gates = await readGates(tx, app.id);
  const e = schema.subsidyGateEvents;
  const events = await tx
    .select()
    .from(e)
    .where(eq(e.projectId, projectId))
    .orderBy(asc(e.at), asc(e.id));
  const running = !ENDED.has(app.state);
  const missing = new Map<string, DocumentRequirementKey[]>();
  if (running) {
    for (const stage of new Set([app.state, ...gates.map((g) => g.gate)])) {
      missing.set(stage, await stageMissingDocuments(tx, projectId, stage));
    }
  }
  const historyOf = (gateId: string): SubsidyGateEventDto[] =>
    events
      .filter((x) => x.gateId === gateId)
      .map((x) => ({
        id: x.id,
        gateId: x.gateId,
        event: x.event as SubsidyGateEventDto['event'],
        fromState: x.fromState as SubsidyGateEventDto['fromState'],
        toState: x.toState as SubsidyGateEventDto['toState'],
        reason: x.reason,
        actorId: x.actorId,
        at: x.at.toISOString(),
      }));
  return SubsidyFlowDto.parse({
    id: app.id,
    entityId: app.entityId,
    projectId: app.projectId,
    stage: app.state,
    stageChangedAt: app.stateChangedAt.toISOString(),
    loadEnhancementRequired: app.loadEnhancementRequired,
    portalApplicationNo: app.portalApplicationNo,
    consumerNo: app.consumerNo,
    discom: app.discom,
    sanctionedLoadKw: app.sanctionedLoadKw,
    sanctionedLoadLockedAt: app.sanctionedLoadLockedAt?.toISOString() ?? null,
    registeredOn: app.registeredOn,
    feasibilityApprovedOn: app.feasibilityApprovedOn,
    netMeterInstalledOn: app.netMeterInstalledOn,
    inspectedOn: app.inspectedOn,
    subsidyCreditedOn: app.subsidyCreditedOn,
    cancelReason: app.cancelReason,
    stageMissingDocuments: missing.get(app.state) ?? [],
    gates: gates.map((g) => ({
      id: g.id,
      gate: g.gate,
      position: g.position,
      state: g.state,
      stateChangedAt: g.stateChangedAt.toISOString(),
      submittedAt: g.submittedAt?.toISOString() ?? null,
      submittedBy: g.submittedBy,
      handedInOn: g.handedInOn,
      decidedAt: g.decidedAt?.toISOString() ?? null,
      decidedBy: g.decidedBy,
      rejectionReason: g.rejectionReason,
      missingDocuments: missing.get(g.gate) ?? [],
      history: historyOf(g.id),
    })),
  });
}

type SubsidyReadContext = Pick<RequestContext, 'tx' | 'principal' | 'entityIds'>;

function requireCompany(ctx: SubsidyReadContext, entityId: number): void {
  if (!ctx.entityIds.includes(entityId)) {
    throw new DomainError('forbidden', 'entity outside the request scope', { entityId });
  }
}

/**
 * The Subsidy tab (docs/03-roadmap-appendix/phase4.md §7.1): the project's flow, or null while a
 * PM Surya Ghar project drafted before J4 has none; the company's mandatory requirements of each
 * stage; and the names of the people its gates and history name. Not found when the caller does
 * not read the project; a standard project has no subsidy flow.
 */
export async function getSubsidyFlow(
  ctx: SubsidyReadContext,
  rawInput: unknown,
): Promise<SubsidyViewDto> {
  const input = parseQueryInput(GetSubsidyFlowInput, rawInput, 'projects.subsidy.get');
  checkPermission(ctx.principal, 'projects.read', 'own');
  requireCompany(ctx, input.entityId);
  const p = schema.projects;
  const [project] = await ctx.tx
    .select({ id: p.id, flow: p.flow })
    .from(p)
    .where(and(eq(p.id, input.projectId), eq(p.entityId, input.entityId)))
    .limit(1);
  if (!project) {
    throw new DomainError('not_found', 'project not found', { reason: 'project_missing' });
  }
  if (project.flow !== 'surya_ghar') {
    throw new DomainError('conflict', 'a standard project has no subsidy flow', {
      reason: 'subsidy_flow_standard',
    });
  }
  const opened = await readApplication(ctx.tx, input.entityId, project.id);
  const flow = opened ? await readSubsidyFlow(ctx.tx, input.entityId, project.id) : null;
  const r = schema.documentRequirements;
  const requirements = await ctx.tx
    .select({ stepKey: r.stepKey, requirementKey: r.requirementKey })
    .from(r)
    .where(
      and(
        eq(r.entityId, input.entityId),
        eq(r.flow, 'surya_ghar'),
        eq(r.active, true),
        eq(r.mandatory, true),
      ),
    )
    .orderBy(asc(r.stepKey), asc(r.position), asc(r.requirementKey));
  const ids = [
    ...new Set(
      (flow?.gates ?? []).flatMap((g) => [
        g.submittedBy,
        g.decidedBy,
        ...g.history.map((h) => h.actorId),
      ]),
    ),
  ].filter((id): id is string => id !== null);
  const people =
    ids.length === 0
      ? []
      : await ctx.tx
          .select({ id: schema.principals.id, name: schema.principals.displayName })
          .from(schema.principals)
          .where(inArray(schema.principals.id, ids));
  return SubsidyViewDto.parse({ flow, requirements, people });
}

/** The stages a flow runs through, without its two ends. */
const RUNNING = SUBSIDY_STAGES.filter((s) => s !== 'completed' && s !== 'cancelled');

/**
 * `/projects/subsidy` (docs/03-roadmap-appendix/phase4.md §7.1): one company's running flows per
 * stage, and the gates waiting at their project's stage (to be sent, for the portal's or the
 * DISCOM's decision, or to be sent again after a rejection), the longest waiting first. Read from
 * the applications at a gated stage (`subsidy_applications_entity_state_idx`), each joined to its
 * one gate there (`subsidy_gates_gate_unique`), under the caller's row security
 * (tests/spike/subsidy-explain.ts).
 */
export async function listSubsidyQueue(
  ctx: SubsidyReadContext,
  rawInput: unknown,
): Promise<SubsidyQueueDto> {
  const input = parseQueryInput(SubsidyQueueInput, rawInput, 'projects.subsidy.queue');
  checkPermission(ctx.principal, 'projects.read', 'own');
  requireCompany(ctx, input.entityId);
  const a = schema.subsidyApplications;
  const counts = await ctx.tx
    .select({ stage: a.state, count: sql<number>`count(*)::int` })
    .from(a)
    .where(and(eq(a.entityId, input.entityId), notInArray(a.state, ['completed', 'cancelled'])))
    .groupBy(a.state);
  const rows = await subsidyQueueQuery(ctx.tx, input.entityId);
  const shown = rows.slice(0, SUBSIDY_QUEUE_LIMIT);
  const customers = new Map<string, { name: string; village: string | null }>();
  if (shown.length > 0) {
    const found = (await ctx.tx.execute(
      sql`select project_id, account_name, village
            from app.project_customers(${`{${shown.map((r) => r.projectId).join(',')}}`}::uuid[])`,
    )) as unknown as { project_id: string; account_name: string; village: string | null }[];
    for (const c of found)
      customers.set(c.project_id, { name: c.account_name, village: c.village });
  }
  const byStage = new Map(counts.map((c) => [c.stage, c.count]));
  return SubsidyQueueDto.parse({
    entityId: input.entityId,
    stages: RUNNING.map((stage) => ({ stage, count: byStage.get(stage) ?? 0 })),
    gates: shown.map((r) => ({
      gateId: r.gateId,
      gate: r.gate,
      state: r.state,
      stateChangedAt: r.stateChangedAt.toISOString(),
      projectId: r.projectId,
      projectNo: r.projectNo,
      customerName: customers.get(r.projectId)?.name ?? null,
      village: customers.get(r.projectId)?.village ?? null,
    })),
    more: rows.length > SUBSIDY_QUEUE_LIMIT,
  });
}

/**
 * The gates waiting of one company, the longest waiting first, one more than the list shows: the
 * applications at a gated stage, each with its gate there, not approved.
 */
export function subsidyQueueQuery(tx: RequestTx, entityId: number) {
  const a = schema.subsidyApplications;
  const g = schema.subsidyGates;
  const p = schema.projects;
  return tx
    .select({
      gateId: g.id,
      gate: g.gate,
      state: g.state,
      stateChangedAt: g.stateChangedAt,
      projectId: p.id,
      projectNo: p.projectNo,
    })
    .from(a)
    .innerJoin(g, and(eq(g.applicationId, a.id), eq(g.gate, a.state)))
    .innerJoin(p, eq(p.id, a.projectId))
    .where(
      and(
        eq(a.entityId, entityId),
        inArray(a.state, [...SUBSIDY_GATE_KEYS]),
        ne(g.state, 'approved'),
      ),
    )
    .orderBy(asc(g.stateChangedAt), asc(g.id))
    .limit(SUBSIDY_QUEUE_LIMIT + 1);
}
