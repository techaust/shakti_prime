import {
  DocumentIntakeMoved,
  DocumentIntakeReceived,
  DocumentIntakeStateSchema,
  DocumentKindSchema,
  DocumentRequirementKeySchema,
  DocumentReviewReasonSchema,
  DomainError,
  MaskDocumentIntakeInput,
  ReceiveDocumentIntakeInput,
  ReserveFileDto,
  ScanDocumentIntakeInput,
} from '@shakti/contracts';
import { sql } from 'drizzle-orm';
import { z } from 'zod';
import type { CommandContext } from '../../command/context';
import { defineCommand } from '../../command/define-command';
import { assertBytesStored } from '../../files/row-first';
import { transition, type Actor } from '../../state-machines/define-machine';
import {
  documentFilingMachine,
  type DocumentFilingRecord,
} from '../../state-machines/machines/document-filing';
import { requireEntity } from '../crm/opportunity-shared';
import type { ScanResult } from '../files/shared';
import { reservedBytesStored } from '../files/stored-bytes';

/*
 * J7 (docs/03-roadmap-appendix/phase4.md §7.5 point 2): a customer's WhatsApp file on a chat with
 * an open document request, taken in by the platform as `system:workers`, which holds the
 * platform-only `documents.classify` and reads and writes only through J7's definers (ADR 0020).
 * One command for each event of the `document_filing` machine. The audit rows carry ids, states
 * and codes, never the customer's number or a digit of an identity number.
 */

/** The platform as the machine sees it. */
export const DOCUMENT_PLATFORM: Actor = { kind: 'system', job: 'document-collection' };

/** A file's checks as the definer answers them: JSON text, as a raw query returns `jsonb`. */
const Scan = z.preprocess(
  (value) => (typeof value === 'string' ? (JSON.parse(value) as unknown) : value),
  z
    .object({
      verdict: z.string().optional(),
      sanitising: z.string().optional(),
      lastFour: z
        .object({ aadhaar: z.array(z.string()), bankAccount: z.array(z.string()) })
        .optional(),
    })
    .loose(),
);

/** What `app.document_intake_facts()` answers of a document taken in. */
const IntakeFactsRow = z.object({
  id: z.string(),
  entity_id: z.number(),
  request_id: z.string(),
  project_id: z.string(),
  account_id: z.string(),
  state: DocumentIntakeStateSchema,
  sender_is_customer: z.boolean(),
  scan_clean: z.boolean().nullable(),
  masked_file_id: z.string().nullable(),
  sensitive: z.boolean(),
  suggested_kind: DocumentKindSchema.nullable(),
  confidence: z.coerce.number().nullable(),
  review_reason: DocumentReviewReasonSchema.nullable(),
  classified_at: z.coerce.date().nullable(),
  document_id: z.string().nullable(),
  source_file_id: z.string(),
  source_status: z.string(),
  source_scan: Scan.nullable(),
  masked_status: z.string().nullable(),
  masked_scan: Scan.nullable(),
  masked_account_id: z.string().nullable(),
  requirement_keys: z.array(DocumentRequirementKeySchema),
  step_key: z.string(),
  flow: z.enum(['standard', 'surya_ghar']),
  project_account_id: z.string(),
});
export type IntakeFacts = z.infer<typeof IntakeFactsRow>;

/** The document taken in, through the platform's definer; one of another company is not found. */
export async function readIntakeFacts(
  ctx: Pick<CommandContext, 'tx'>,
  entityId: number,
  intakeId: string,
): Promise<IntakeFacts> {
  const rows = (await ctx.tx.execute(
    sql`select * from app.document_intake_facts(${intakeId}::uuid)`,
  )) as unknown as unknown[];
  const facts = rows[0] === undefined ? undefined : IntakeFactsRow.parse(rows[0]);
  if (facts?.entity_id !== entityId) {
    throw new DomainError('not_found', `document intake ${intakeId} is not visible`, {
      reason: 'document_intake_missing',
    });
  }
  return facts;
}

/** The intake as the machine reads it. */
export function intakeRecordOf(
  facts: Pick<
    IntakeFacts,
    'state' | 'scan_clean' | 'sender_is_customer' | 'masked_account_id' | 'project_account_id'
  >,
  needsReview: boolean,
): DocumentFilingRecord {
  return {
    state: facts.state,
    scanClean: facts.scan_clean,
    senderIsCustomer: facts.sender_is_customer,
    targetAccountId: facts.masked_account_id,
    projectAccountId: facts.project_account_id,
    needsReview,
  };
}

/** Whether the file checks found the file clean, or let it go unscanned on this runtime. */
function scannedClean(ctx: CommandContext, facts: IntakeFacts): boolean {
  const verdict = (facts.source_scan as ScanResult | null)?.verdict;
  return (
    facts.source_status === 'ready' &&
    (verdict === 'no_threats_found' || (verdict === 'not_scanned' && !ctx.hosted))
  );
}

const moved = (facts: IntakeFacts, state: IntakeFacts['state']): DocumentIntakeMoved => ({
  intakeId: facts.id,
  state,
  reviewReason: null,
});

/**
 * `documents.intake.receive` (the platform, on `messaging.media.checked`): a customer's WhatsApp
 * photo or PDF that passed its checks, taken in for the newest open request of the chat's customer,
 * or of the chat the request went to, on a live project (`app.document_intake_receive()`), once.
 * It records whether the chat's number belongs to the project's customer. A file with no open
 * request is left as it is, and no audit row is written.
 */
export const receiveDocumentIntake = defineCommand({
  name: 'documents.intake.receive',
  permission: 'documents.classify',
  minScope: 'entity',
  input: ReceiveDocumentIntakeInput,
  output: DocumentIntakeReceived,
  auditFields: ['intakeState', 'senderIsCustomer'],
  auditWhen: 'changed',
  async handler(ctx, input) {
    requireEntity(ctx, input.entityId);
    // The machine's creation event, checked before anything is written.
    transition(
      documentFilingMachine,
      {
        state: null,
        scanClean: null,
        senderIsCustomer: false,
        targetAccountId: null,
        projectAccountId: null,
        needsReview: false,
      },
      'receive',
      { actor: DOCUMENT_PLATFORM, now: ctx.now, params: {} },
    );
    const rows = (await ctx.tx.execute(
      sql`select outcome, intake_id from app.document_intake_receive(${input.fileId}::uuid)`,
    )) as unknown as { outcome: string; intake_id: string | null }[];
    const row = rows[0];
    if (row === undefined) {
      throw new DomainError('not_found', `file ${input.fileId} is not a WhatsApp file here`, {
        reason: 'file_missing',
      });
    }
    const outcome = DocumentIntakeReceived.shape.outcome.parse(row.outcome);
    if (outcome === 'received' && row.intake_id !== null) {
      const facts = await readIntakeFacts(ctx, input.entityId, row.intake_id);
      ctx.audit({
        aggregateType: 'document_intake',
        aggregateId: facts.id,
        entityId: facts.entity_id,
        after: { intakeState: 'pending', senderIsCustomer: facts.sender_is_customer },
      });
    }
    return { outcome, intakeId: row.intake_id };
  },
});

/**
 * `documents.intake.scan` (the platform): the file checks' malware scan, recorded on the document
 * (`scan`); clean when the scanner found nothing, or, on a runtime that is not hosted, when no
 * scanner exists.
 */
export const scanDocumentIntake = defineCommand({
  name: 'documents.intake.scan',
  permission: 'documents.classify',
  minScope: 'entity',
  input: ScanDocumentIntakeInput,
  output: DocumentIntakeMoved,
  auditFields: ['intakeState', 'scanClean'],
  async handler(ctx, input) {
    requireEntity(ctx, input.entityId);
    const facts = await readIntakeFacts(ctx, input.entityId, input.intakeId);
    const { to } = transition(documentFilingMachine, intakeRecordOf(facts, false), 'scan', {
      actor: DOCUMENT_PLATFORM,
      now: ctx.now,
      params: {},
    });
    const clean = scannedClean(ctx, facts);
    await ctx.tx.execute(sql`select app.document_intake_scanned(${facts.id}::uuid, ${clean})`);
    ctx.audit({
      aggregateType: 'document_intake',
      aggregateId: facts.id,
      entityId: facts.entity_id,
      before: { intakeState: facts.state },
      after: { intakeState: to, scanClean: clean },
    });
    return moved(facts, to);
  },
});

/**
 * `documents.intake.reserve_copy`: the row of the copy a paper being taken in is about to have,
 * `pending` and naming its customer, before the copy's bytes (`app.document_intake_reserve()`), so
 * no copy is ever stored that an erasure of the customer would not find. A paper no longer being
 * taken in (another delivery did it, or an erasure took it away) is a conflict, and nothing is stored.
 */
export const reserveIntakeCopy = defineCommand({
  name: 'documents.intake.reserve_copy',
  permission: 'documents.classify',
  minScope: 'entity',
  input: MaskDocumentIntakeInput,
  output: ReserveFileDto,
  auditFields: ['fileStatus', 'purpose', 'contentType', 'size'],
  auditWhen: 'changed',
  unmaskedFields: [
    // The copy's SHA-256 in hexadecimal, as the store will hold it.
    'stored.sha256',
  ],
  async handler(ctx, input) {
    requireEntity(ctx, input.entityId);
    const s = input.stored;
    await ctx.tx.execute(
      sql`select app.document_intake_reserve(${input.intakeId}::uuid, ${input.fileId}::uuid, ${s.bucket},
                                             ${s.key}, ${s.contentType}, ${s.size}::int, ${s.sha256})`,
    );
    ctx.audit({
      aggregateType: 'file',
      aggregateId: input.fileId,
      entityId: input.entityId,
      after: {
        fileStatus: 'pending',
        purpose: 'customer_document',
        contentType: s.contentType,
        size: s.size,
      },
    });
    return { fileId: input.fileId, reservation: 'reserved' as const };
  },
});

/**
 * `documents.intake.mask` (the platform): the masked copy the file checks made, copied by the
 * worker under a key of its own, kept as a ready `customer_document` of the project's customer
 * with the last four digits the masking step kept (`mask`, guard: the scan was clean). It is the
 * only copy the classifier reads and the one a filing names. An identity or bank paper is marked
 * sensitive.
 */
export const maskDocumentIntake = defineCommand({
  name: 'documents.intake.mask',
  permission: 'documents.classify',
  minScope: 'entity',
  input: MaskDocumentIntakeInput,
  output: DocumentIntakeMoved,
  auditFields: ['intakeState', 'sensitive'],
  unmaskedFields: [
    // The stored copy's SHA-256 in hexadecimal.
    'stored.sha256',
  ],
  async handler(ctx, input) {
    requireEntity(ctx, input.entityId);
    const facts = await readIntakeFacts(ctx, input.entityId, input.intakeId);
    const { to } = transition(documentFilingMachine, intakeRecordOf(facts, false), 'mask', {
      actor: DOCUMENT_PLATFORM,
      now: ctx.now,
      params: {},
    });
    const s = input.stored;
    // Before the document is held, which a slow store must not keep from whoever files it.
    const stored = await reservedBytesStored(ctx, { ...s, fileId: input.fileId });
    const rows = (await ctx.tx.execute(
      sql`select app.document_intake_masked(${facts.id}::uuid, ${input.fileId}::uuid, ${s.bucket},
                                             ${s.key}, ${s.contentType}, ${s.size}::int,
                                             ${s.sha256}) as sensitive`,
    )) as unknown as { sensitive: boolean }[];
    const sensitive = rows[0]?.sensitive === true;
    if (!stored) await assertBytesStored(ctx, s);
    ctx.audit({
      aggregateType: 'document_intake',
      aggregateId: facts.id,
      entityId: facts.entity_id,
      before: { intakeState: facts.state },
      after: { intakeState: to, sensitive },
    });
    return moved(facts, to);
  },
});
