import {
  DocumentIntakeMoved,
  DocumentIntakeViewDto,
  OpenWaitingDocumentInput,
  DomainError,
  FileDocumentIntakeInput,
  hasGrant,
  isSensitiveKind,
  newId,
  RejectDocumentIntakeInput,
} from '@shakti/contracts';
import { sql } from 'drizzle-orm';
import { defineCommand } from '../../command/define-command';
import { transition } from '../../state-machines/define-machine';
import { documentFilingMachine } from '../../state-machines/machines/document-filing';
import { requireEntity } from '../crm/opportunity-shared';
import { personActor } from '../projects/project-shared';
import { assertKindAccepted } from './documents';
import { intakeRecordOf } from './intake';
import { readWaitingIntake } from '../../queries/documents/queue';

/*
 * J7 Documents waiting for a person (docs/03-roadmap-appendix/phase4.md §7.5 point 5): File and
 * Reject, each a person's command over the `document_filing` machine, through J7's definers. The
 * audit rows carry ids, kinds and the reason given, never a digit of an identity number.
 */

/**
 * `documents.intake.file` (a person who writes the project, `projects.write`, and files documents,
 * `documents.write`): files a waiting document as the kind the person chooses or confirms, against
 * a requirement that takes it or as a loose document of its kind (`file`, as a person: the copy is
 * the project's own customer's, from whichever number it came). An identity or bank paper is filed
 * only as one and only with `documents.sensitive.read`, keeping only its number's last four digits.
 */
export const fileDocumentIntake = defineCommand({
  name: 'documents.intake.file',
  permission: 'projects.write',
  minScope: 'own',
  alsoRequires: [{ permission: 'documents.write', minScope: 'own' }],
  peopleOnly: true,
  input: FileDocumentIntakeInput,
  output: DocumentIntakeMoved,
  auditFields: ['intakeState', 'documentKind', 'requirementKey'],
  constraintReasons: { documents_file_filed_unique: 'document_file_taken' },
  async handler(ctx, input) {
    requireEntity(ctx, input.entityId);
    const waiting = await readWaitingIntake(ctx, input.entityId, input.intakeId);
    if (
      isSensitiveKind(input.kind) &&
      !hasGrant(ctx.principal.permissions, 'documents.sensitive.read', 'entity')
    ) {
      throw new DomainError('forbidden', 'a sensitive document needs documents.sensitive.read', {
        reason: 'document_sensitive_forbidden',
      });
    }
    if (waiting.sensitive && !isSensitiveKind(input.kind)) {
      throw new DomainError('validation_failed', 'the file is an identity or bank paper', {
        reason: 'document_identity_kind',
        issues: [{ path: 'kind', message: 'document_identity_kind' }],
      });
    }
    await assertKindAccepted(ctx, input);
    const { to } = transition(documentFilingMachine, intakeRecordOf(waiting, true), 'file', {
      actor: personActor(ctx),
      now: ctx.now,
      params: {},
    });
    const documentId = newId();
    await ctx.tx.execute(sql`
      select app.document_intake_file_by_person(${waiting.id}::uuid, ${input.kind},
                                                ${input.requirementKey}, ${documentId}::uuid)`);
    ctx.audit({
      aggregateType: 'document_intake',
      aggregateId: waiting.id,
      entityId: waiting.entity_id,
      before: { intakeState: waiting.state },
      after: { intakeState: to, documentKind: input.kind, requirementKey: input.requirementKey },
    });
    return { intakeId: waiting.id, state: to, reviewReason: null };
  },
});

/**
 * `documents.intake.reject` (a person who writes the project): rejects a waiting document with the
 * reason (`reject`). Its masked copy is marked removed at once and its bytes deleted by the worker
 * on `documents.intake.rejected`, through the files path; the customer's message keeps its own
 * file, as the chat does.
 */
export const rejectDocumentIntake = defineCommand({
  name: 'documents.intake.reject',
  permission: 'projects.write',
  minScope: 'own',
  peopleOnly: true,
  input: RejectDocumentIntakeInput,
  output: DocumentIntakeMoved,
  auditFields: ['intakeState', 'intakeRejectReason'],
  async handler(ctx, input) {
    requireEntity(ctx, input.entityId);
    const waiting = await readWaitingIntake(ctx, input.entityId, input.intakeId);
    const { to } = transition(documentFilingMachine, intakeRecordOf(waiting, true), 'reject', {
      actor: personActor(ctx),
      now: ctx.now,
      params: { reason: input.reason },
    });
    const rows = (await ctx.tx.execute(
      sql`select app.document_intake_reject(${waiting.id}::uuid, ${input.reason}) as copy`,
    )) as unknown as { copy: string | null }[];
    ctx.emit({
      type: 'documents.intake.rejected',
      entityId: waiting.entity_id,
      aggregateType: 'document_intake',
      aggregateId: waiting.id,
      payload: { maskedFileId: rows[0]?.copy ?? null },
    });
    ctx.audit({
      aggregateType: 'document_intake',
      aggregateId: waiting.id,
      entityId: waiting.entity_id,
      before: { intakeState: waiting.state },
      after: { intakeState: to, intakeRejectReason: input.reason },
    });
    return { intakeId: waiting.id, state: to, reviewReason: null };
  },
});

/**
 * `documents.intake.view` (a person who writes the project): opening a waiting document's masked
 * copy (review H1). An identity or bank paper opens only with `documents.sensitive.read`, and each
 * such opening is audited with who opened which document, its suggested kind and its company, as
 * J3's `documents.document.view` audits a filed one; never the picture or a number. The screen
 * signs the address only after this command, through the copy's own read rule.
 */
export const viewDocumentIntake = defineCommand({
  name: 'documents.intake.view',
  permission: 'projects.write',
  minScope: 'own',
  peopleOnly: true,
  input: OpenWaitingDocumentInput,
  output: DocumentIntakeViewDto,
  auditFields: ['documentKind', 'sensitive'],
  auditWhen: 'changed',
  async handler(ctx, input) {
    requireEntity(ctx, input.entityId);
    const waiting = await readWaitingIntake(ctx, input.entityId, input.intakeId);
    if (waiting.state !== 'masked' || waiting.masked_file_id === null) {
      throw new DomainError('not_found', `document intake ${waiting.id} is not waiting`, {
        reason: 'document_intake_missing',
      });
    }
    if (waiting.sensitive) {
      if (!hasGrant(ctx.principal.permissions, 'documents.sensitive.read', 'entity')) {
        throw new DomainError('forbidden', 'a sensitive document needs documents.sensitive.read', {
          reason: 'document_sensitive_forbidden',
        });
      }
      ctx.audit({
        aggregateType: 'document_intake',
        aggregateId: waiting.id,
        entityId: waiting.entity_id,
        after: { documentKind: waiting.suggested_kind, sensitive: true },
      });
    }
    return { intakeId: waiting.id, fileId: waiting.masked_file_id, sensitive: waiting.sensitive };
  },
});
