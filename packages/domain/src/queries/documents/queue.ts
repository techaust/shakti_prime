import {
  DOCUMENT_QUEUE_PAGE,
  DOCUMENT_STEP_KEYS,
  DocumentQueueItemDto,
  DocumentRequirementKeySchema,
  DomainError,
  hasGrant,
  ProjectDocumentAsksDto,
  type DocumentFlow,
  type DocumentQueueDto,
  type ListDocumentQueueInput,
  type ProjectDocumentAsksInput,
  type WaitingDocumentCountsDto,
} from '@shakti/contracts';
import { schema, type RequestContext } from '@shakti/db';
import { and, asc, desc, eq, gt, inArray, isNotNull, or, sql, type SQL } from 'drizzle-orm';
import { z } from 'zod';
import { toDocumentRequestDto } from '../../commands/documents/request';
import { cursorTime, CursorTimeSchema, microsecondText } from '../cursor-time';

/*
 * J7 Documents waiting for a person and a project's asks (docs/03-roadmap-appendix/phase4.md §7.5
 * points 1 and 5), read under row security: a document taken in and an ask are read with their
 * project (`projects.read` per scope); the masked copy of an identity paper opens only with
 * `documents.sensitive.read`.
 */

type Ctx = Pick<RequestContext, 'tx' | 'principal'>;

/** The cursor of a queue item: when it came in, to the microsecond, and its id. */
const cursorOf = (at: string, id: string): string => `${at}|${id}`;

function parseCursor(cursor: string | null | undefined): { at: SQL; id: string } | undefined {
  if (cursor === null || cursor === undefined) return undefined;
  const [rawAt, rawId] = cursor.split('|');
  const at = CursorTimeSchema.safeParse(rawAt);
  const id = z.uuid().safeParse(rawId);
  if (!at.success || !id.success) {
    throw new DomainError('validation_failed', 'not a queue cursor');
  }
  return { at: cursorTime(at.data), id: id.data };
}

/**
 * Documents a customer sent on WhatsApp that wait for a person in one company, oldest first (the
 * index `document_intakes_waiting_idx`), with their project's number and customer as the caller
 * reads them, what the ask named, the model's suggestion and why each waits.
 */
export function documentQueueQuery(ctx: Pick<RequestContext, 'tx'>, input: ListDocumentQueueInput) {
  const i = schema.documentIntakes;
  const r = schema.documentRequests;
  const p = schema.projects;
  const a = schema.accounts;
  const after = parseCursor(input.after);
  return ctx.tx
    .select({
      id: i.id,
      entityId: i.entityId,
      projectId: i.projectId,
      projectNo: p.projectNo,
      customerName: a.name,
      stepKey: r.stepKey,
      requirementKeys: r.requirementKeys,
      suggestedKind: i.suggestedKind,
      confidence: i.confidence,
      reviewReason: i.reviewReason,
      senderIsCustomer: i.senderIsCustomer,
      sensitive: i.sensitive,
      createdAt: i.createdAt,
      createdKey: microsecondText(i.createdAt),
    })
    .from(i)
    .innerJoin(r, and(eq(r.id, i.requestId), eq(r.entityId, i.entityId)))
    .leftJoin(p, and(eq(p.id, i.projectId), eq(p.entityId, i.entityId)))
    .leftJoin(a, eq(a.id, i.accountId))
    .where(
      and(
        eq(i.entityId, input.entityId),
        eq(i.state, 'masked'),
        isNotNull(i.classifiedAt),
        after === undefined
          ? undefined
          : or(gt(i.createdAt, after.at), and(eq(i.createdAt, after.at), gt(i.id, after.id))),
      ),
    )
    .orderBy(asc(i.createdAt), asc(i.id))
    .limit(DOCUMENT_QUEUE_PAGE + 1);
}

export async function listDocumentQueue(
  ctx: Ctx,
  input: ListDocumentQueueInput,
): Promise<DocumentQueueDto> {
  const rows = await documentQueueQuery(ctx, input);
  const sensitiveRead = hasGrant(ctx.principal.permissions, 'documents.sensitive.read', 'entity');
  const page = rows.slice(0, DOCUMENT_QUEUE_PAGE);
  const last = page.at(-1);
  return {
    items: page.map((row) =>
      DocumentQueueItemDto.parse({
        intakeId: row.id,
        entityId: row.entityId,
        projectId: row.projectId,
        projectNo: row.projectNo,
        customerName: row.customerName,
        stepKey: row.stepKey,
        requirementKeys: row.requirementKeys,
        suggestedKind: row.suggestedKind,
        confidence: row.confidence === null ? null : Number(row.confidence),
        reviewReason: row.reviewReason,
        senderIsCustomer: row.senderIsCustomer,
        sensitive: row.sensitive,
        canOpen: !row.sensitive || sensitiveRead,
        receivedAt: row.createdAt.toISOString(),
      }),
    ),
    next: rows.length > DOCUMENT_QUEUE_PAGE && last ? cursorOf(last.createdKey, last.id) : null,
    canFileSensitive: sensitiveRead,
  };
}

/**
 * How many documents wait for a person in each company of the request, as the caller reads them, so
 * the queue of one company names the others (`document_intakes_waiting_idx`).
 */
export function waitingDocumentCountsQuery(ctx: Pick<RequestContext, 'tx' | 'entityIds'>) {
  const i = schema.documentIntakes;
  return ctx.tx
    .select({ entityId: i.entityId, waiting: sql<number>`count(*)::int` })
    .from(i)
    .where(
      and(
        inArray(i.entityId, [...ctx.entityIds]),
        eq(i.state, 'masked'),
        isNotNull(i.classifiedAt),
      ),
    )
    .groupBy(i.entityId)
    .orderBy(asc(i.entityId));
}

export async function waitingDocumentCounts(
  ctx: Pick<RequestContext, 'tx' | 'entityIds'>,
): Promise<WaitingDocumentCountsDto> {
  return waitingDocumentCountsQuery(ctx);
}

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
