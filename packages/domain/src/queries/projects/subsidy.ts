import {
  DomainError,
  SubsidyFlowDto,
  type DocumentRequirementKey,
  type SubsidyGateEventDto,
} from '@shakti/contracts';
import { schema, type RequestTx } from '@shakti/db';
import { and, asc, eq, sql } from 'drizzle-orm';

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
      decidedAt: g.decidedAt?.toISOString() ?? null,
      decidedBy: g.decidedBy,
      rejectionReason: g.rejectionReason,
      missingDocuments: missing.get(g.gate) ?? [],
      history: historyOf(g.id),
    })),
  });
}
