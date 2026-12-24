import {
  DOCUMENT_STEP_KEYS,
  DocumentRequirementKeySchema,
  DomainError,
  ProjectDocumentAsksDto,
  type DocumentFlow,
  type ProjectDocumentAsksInput,
} from '@shakti/contracts';
import { schema, type RequestContext } from '@shakti/db';
import { and, desc, eq, isNotNull, or, sql } from 'drizzle-orm';
import { z } from 'zod';
import { toDocumentRequestDto } from '../../commands/documents/request';
('../cursor-time');

/*
 * J7 A document waiting for a person and a project's asks (docs/03-roadmap-appendix/phase4.md §7.5
 * points 1 and 5), read under row security: a document taken in and an ask are read with their
 * project (`projects.read` per scope); the masked copy of an identity paper opens only with
 * `documents.sensitive.read`.
 */

type Ctx = Pick<RequestContext, 'tx' | 'principal'>;

/** A document waiting for a person, as the caller reads it, with what its filing is checked on. */
export interface WaitingIntake {
  id: string;
  entity_id: number;
  state: 'pending' | 'scanning' | 'masked' | 'ready' | 'rejected';
  scan_clean: boolean | null;
  sender_is_customer: boolean;
  sensitive: boolean;
  suggested_kind: string | null;
  masked_file_id: string | null;
  masked_account_id: string | null;
  project_account_id: string;
}

/**
 * The document taken in, under the caller's read of its project; one of another company, or of a
 * project the caller does not read, is not found. The masked copy's customer is read through a
 * definer of J3's kind only as its id, so the machine compares it with the project's.
 */
export async function readWaitingIntake(
  ctx: Pick<RequestContext, 'tx'>,
  entityId: number,
  intakeId: string,
): Promise<WaitingIntake> {
  const i = schema.documentIntakes;
  const p = schema.projects;
  const [row] = await ctx.tx
    .select({
      id: i.id,
      entity_id: i.entityId,
      state: i.state,
      scan_clean: i.scanClean,
      sender_is_customer: i.senderIsCustomer,
      sensitive: i.sensitive,
      suggested_kind: i.suggestedKind,
      masked_file_id: i.maskedFileId,
      intake_account_id: i.accountId,
      project_account_id: p.accountId,
    })
    .from(i)
    .innerJoin(p, and(eq(p.id, i.projectId), eq(p.entityId, i.entityId)))
    .where(and(eq(i.id, intakeId), eq(i.entityId, entityId)))
    .limit(1);
  if (!row) {
    throw new DomainError('not_found', `document intake ${intakeId} is not visible`, {
      reason: 'document_intake_missing',
    });
  }
  // The copy is made for the intake's customer by the platform's definer (the caller does not
  // read it as a filed document yet); the filing definer checks the file itself again.
  return {
    id: row.id,
    entity_id: row.entity_id,
    state: row.state as WaitingIntake['state'],
    scan_clean: row.scan_clean,
    sender_is_customer: row.sender_is_customer,
    sensitive: row.sensitive,
    suggested_kind: row.suggested_kind,
    masked_file_id: row.masked_file_id,
    masked_account_id: row.masked_file_id === null ? null : row.intake_account_id,
    project_account_id: row.project_account_id,
  };
}

/**
 * A project's Documents tab (point 1): for each step of its flow that asks for papers, the
 * mandatory ones not yet filed (`app.project_missing_documents()`, which counts papers the caller
 * may not read) and the step's latest ask, with how many of its documents wait for a person.
 */
export async function readProjectDocumentAsks(
  ctx: Ctx,
  input: ProjectDocumentAsksInput,
): Promise<ProjectDocumentAsksDto> {
  const p = schema.projects;
  const [project] = await ctx.tx
    .select({ id: p.id, entityId: p.entityId, accountId: p.accountId, flow: p.flow })
    .from(p)
    .where(and(eq(p.id, input.projectId), eq(p.entityId, input.entityId)))
    .limit(1);
  if (!project)
    throw new DomainError('not_found', 'project not found', { reason: 'project_missing' });
  const q = schema.documentRequirements;
  const withRequirements = new Set(
    (
      await ctx.tx
        .selectDistinct({ stepKey: q.stepKey })
        .from(q)
        .where(
          and(
            eq(q.entityId, input.entityId),
            eq(q.flow, project.flow),
            eq(q.active, true),
            eq(q.mandatory, true),
          ),
        )
    ).map((row) => row.stepKey),
  );
  const r = schema.documentRequests;
  const asks = await ctx.tx
    .select()
    .from(r)
    .where(eq(r.projectId, project.id))
    .orderBy(desc(r.requestedAt), desc(r.id));
  const steps = [];
  for (const stepKey of DOCUMENT_STEP_KEYS[project.flow as DocumentFlow]) {
    if (!withRequirements.has(stepKey)) continue;
    const missing = z
      .array(DocumentRequirementKeySchema)
      .parse(
        (
          (await ctx.tx.execute(
            sql`select k from app.project_missing_documents(${project.id}::uuid, ${stepKey}) k`,
          )) as unknown as { k: string }[]
        ).map((row) => row.k),
      );
    const last = asks.find((ask) => ask.stepKey === stepKey);
    steps.push({ stepKey, missing, lastAsk: last ? toDocumentRequestDto(last) : null });
  }
  const i = schema.documentIntakes;
  const [waiting] = await ctx.tx
    .select({ n: sql<number>`count(*)::int` })
    .from(i)
    .where(and(eq(i.projectId, project.id), eq(i.state, 'masked'), isNotNull(i.classifiedAt)));
  return ProjectDocumentAsksDto.parse({
    entityId: project.entityId,
    projectId: project.id,
    accountId: project.accountId,
    steps,
    waiting: waiting?.n ?? 0,
  });
}

/** A company's document settings (phase4 §2 question 9): in the trial while it has no row. */
export async function readDocumentSettings(
  ctx: Pick<RequestContext, 'tx'>,
  entityId: number,
): Promise<{ entityId: number; trial: boolean }> {
  const s = schema.documentSettings;
  const [row] = await ctx.tx
    .select({ trial: s.trial })
    .from(s)
    .where(eq(s.entityId, entityId))
    .limit(1);
  return { entityId, trial: row?.trial ?? true };
}
