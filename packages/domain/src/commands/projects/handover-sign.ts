import {
  DomainError,
  ProjectSignatureDto,
  SignHandoverInput,
  type ProjectSignatureDto as ProjectSignature,
} from '@shakti/contracts';
import { schema } from '@shakti/db';
import { and, eq, isNull, notInArray } from 'drizzle-orm';
import { defineCommand } from '../../command/define-command';
import { UNUSABLE_UPLOAD_STATUSES } from '../../files/own-upload';
import { lockProject } from './project-shared';

type SignatureRow = typeof schema.projectSignatures.$inferSelect;

function signatureDto(row: SignatureRow): ProjectSignature {
  return ProjectSignatureDto.parse({
    id: row.id,
    entityId: row.entityId,
    projectId: row.projectId,
    milestoneId: row.milestoneId,
    fileId: row.fileId,
    signerName: row.signerName,
    recordedBy: row.recordedBy,
    createdAt: row.createdAt.toISOString(),
  });
}

/**
 * `projects.handover.sign` (F3, docs/03-roadmap-appendix/phase4.md §8.4, docs/runs/phase4/
 * f3-field-jobs.md point 7): the customer's signature at handover, drawn on the phone and uploaded
 * as a PNG (file purpose `signature`, the person's own upload, completed and not refused by its checks), with the signer's name, on
 * the project's `handover` step, by whoever writes the project (a Field Engineer on their own job).
 * Append-only: a new signature replaces the old one for display, and both are kept. Whether the
 * step needs one to be done is J11's; this records it and guards nothing. People only. The audit
 * row names the step, never the signer. Once by the phone's id, whatever key it comes under: the
 * same id from the same person answers the signature recorded, and any other use of it is refused
 * for good (`record_id_taken`), since a phone sends a "not now" again before all it made later.
 */
export const signHandover = defineCommand({
  name: 'projects.handover.sign',
  permission: 'projects.write',
  minScope: 'own',
  peopleOnly: true,
  input: SignHandoverInput,
  output: ProjectSignatureDto,
  auditFields: ['milestoneKey'],
  constraintReasons: {
    project_signatures_file_unique: 'signature_file',
    // An id of a signature the caller cannot read (another job's).
    project_signatures_pkey: 'record_id_taken',
  },
  async handler(ctx, input) {
    const project = await lockProject(ctx, input.entityId, input.projectId);
    const ps = schema.projectSignatures;
    const [already] = await ctx.tx.select().from(ps).where(eq(ps.id, input.signatureId)).limit(1);
    if (already) {
      if (already.recordedBy !== ctx.principal.id || already.projectId !== project.id) {
        throw new DomainError('conflict', `signature ${input.signatureId} is another's`, {
          reason: 'record_id_taken',
        });
      }
      return signatureDto(already);
    }
    if (project.state !== 'active') {
      throw new DomainError('conflict', 'the project is not in progress', {
        reason: 'signature_project_not_active',
      });
    }
    const m = schema.projectMilestones;
    const [step] = await ctx.tx
      .select({ id: m.id })
      .from(m)
      .where(and(eq(m.projectId, project.id), eq(m.key, 'handover')))
      .limit(1);
    if (!step) {
      throw new DomainError('conflict', 'the project has no handover step', {
        reason: 'signature_no_handover_step',
      });
    }
    const f = schema.files;
    const [file] = await ctx.tx
      .select({ id: f.id })
      .from(f)
      .where(
        and(
          eq(f.id, input.fileId),
          eq(f.entityId, project.entityId),
          eq(f.purpose, 'signature'),
          notInArray(f.status, [...UNUSABLE_UPLOAD_STATUSES]),
          eq(f.createdBy, ctx.principal.id),
          isNull(f.deletedAt),
        ),
      )
      .limit(1);
    if (!file) {
      throw new DomainError('validation_failed', 'not the person’s own usable signature', {
        reason: 'signature_file',
      });
    }
    const [row] = await ctx.tx
      .insert(ps)
      .values({
        id: input.signatureId,
        entityId: project.entityId,
        projectId: project.id,
        milestoneId: step.id,
        fileId: input.fileId,
        signerName: input.signerName,
        recordedBy: ctx.principal.id,
        createdAt: ctx.now,
      })
      .returning();
    if (!row) throw new DomainError('internal', 'signature insert returned no row');
    ctx.audit({
      aggregateType: 'project_signature',
      aggregateId: row.id,
      entityId: row.entityId,
      after: { milestoneKey: 'handover' },
    });
    return signatureDto(row);
  },
});
