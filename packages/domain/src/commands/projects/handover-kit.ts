import {
  AttachHandoverKitInput,
  DomainError,
  HandoverKitDto,
  HandoverKitRequestDto,
  PrepareHandoverKitInput,
} from '@shakti/contracts';
import { sql } from 'drizzle-orm';
import { defineCommand } from '../../command/define-command';
import { requireEntity } from '../crm/opportunity-shared';
import { lockProject } from './project-shared';

/*
 * J11 the handover kit (docs/03-roadmap-appendix/phase4.md §9.1, PRD PRJ-06, ADR 0009): the kit is
 * asked for at the handover (`recordHandover()`), printed by the render worker from records only,
 * and attached to its handover; a person may ask for it again, and the worker attaches the new
 * file in place of the old.
 */

/**
 * `projects.handover.kit.prepare`: a person who writes the company's projects asks for a handed
 * over project's kit to be printed again (a render that failed, or a certificate filed late). It
 * never sends the kit on WhatsApp again: the milestone goes once per project.
 */
export const prepareHandoverKit = defineCommand({
  name: 'projects.handover.kit.prepare',
  permission: 'projects.write',
  minScope: 'entity',
  peopleOnly: true,
  input: PrepareHandoverKitInput,
  output: HandoverKitRequestDto,
  auditFields: [],
  constraintReasons: { project_handover_missing: 'project_handover_missing' },
  async handler(ctx, input) {
    requireEntity(ctx, input.entityId);
    const project = await lockProject(ctx, input.entityId, input.projectId);
    const rows = (await ctx.tx.execute(
      sql`select app.request_handover_kit(${project.entityId}::smallint, ${project.id}::uuid,
                 ${ctx.now.toISOString()}::timestamptz) as handover`,
    )) as unknown as { handover: string }[];
    const handoverId = rows[0]?.handover;
    if (handoverId === undefined) {
      throw new DomainError('internal', 'the kit request answered no handover');
    }
    ctx.audit({
      aggregateType: 'project_handover',
      aggregateId: handoverId,
      entityId: project.entityId,
      after: { projectId: project.id },
    });
    ctx.emit({
      type: 'print.document.requested',
      entityId: project.entityId,
      aggregateType: 'project_handover',
      aggregateId: handoverId,
      payload: { documentType: 'handover_kit', documentId: handoverId, version: 1 },
    });
    return { handoverId, projectId: project.id, kitRequestedAt: ctx.now.toISOString() };
  },
});

/**
 * `projects.handover.kit.attach` (ADR 0009): the render worker attaches the kit's PDF it printed
 * and recorded (`files.document.record`) to its handover. Only the worker principal holds
 * `files.process`, and it reaches the handover only through `app.attach_handover_kit()`, which
 * takes a ready `handover_kit_pdf` file of the handover's company: the same file again changes
 * nothing, a later file replaces the one named. Emits `projects.handover.kit_ready` when the kit
 * changed, so the customer's message never goes before its PDF exists.
 */
export const attachHandoverKit = defineCommand({
  name: 'projects.handover.kit.attach',
  permission: 'files.process',
  minScope: 'entity',
  input: AttachHandoverKitInput,
  output: HandoverKitDto,
  auditFields: [],
  auditWhen: 'changed',
  async handler(ctx, input) {
    requireEntity(ctx, input.entityId);
    const rows = (await ctx.tx.execute(
      sql`select app.attach_handover_kit(${input.entityId}::smallint, ${input.handoverId}::uuid,
                 ${input.fileId}::uuid) as attached`,
    )) as unknown as { attached: { projectId: string; changed: boolean } | null }[];
    const attached = rows[0]?.attached ?? null;
    if (attached === null) {
      throw new DomainError(
        'conflict',
        `handover ${input.handoverId} takes no kit ${input.fileId}`,
        { reason: 'handover_kit_mismatch' },
      );
    }
    if (attached.changed) {
      ctx.audit({
        aggregateType: 'project_handover',
        aggregateId: input.handoverId,
        entityId: input.entityId,
        after: { kitFileId: input.fileId },
      });
      ctx.emit({
        type: 'projects.handover.kit_ready',
        entityId: input.entityId,
        aggregateType: 'project_handover',
        aggregateId: input.handoverId,
        payload: { projectId: attached.projectId, fileId: input.fileId },
      });
    }
    return {
      handoverId: input.handoverId,
      projectId: attached.projectId,
      kitFileId: input.fileId,
      changed: attached.changed,
    };
  },
});
