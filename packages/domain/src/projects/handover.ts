import { HandoverRecordedSchema, type HandoverRecorded } from '@shakti/contracts';
import { sql } from 'drizzle-orm';
import type { CommandContext } from '../command/context';
import { WORKSHOP_DEFAULTS } from '../workshop-defaults';

/**
 * J11 (docs/03-roadmap-appendix/phase4.md §9.1, PRD PRJ-06 and PRJ-07): records a project's
 * handover inside the command that reaches it, in that command's transaction: J1's
 * `projects.project.complete` for a standard project, J4's `projects.subsidy.net_meter.install`
 * for a PM Surya Ghar project (question 11 (a)). `app.record_project_handover()` writes the
 * handover once, `projects.handed_over_at`, each installed serial's warranty dates on the
 * workshop's basis and, for PM Surya Ghar, the first CMC term. Asks the render worker for the kit
 * (`print.document.requested`), whose failure never undoes the handover, and emits
 * `projects.project.handed_over`. It lives outside `commands/` because it emits for the commands
 * that call it (`event-emitters.test.ts`).
 */
export async function recordHandover(
  ctx: CommandContext,
  projectId: string,
): Promise<HandoverRecorded> {
  const { warrantyStartsAt, cmc } = WORKSHOP_DEFAULTS.projects.handover;
  const rows = (await ctx.tx.execute(
    sql`select app.record_project_handover(${projectId}::uuid, ${warrantyStartsAt},
               ${cmc.termYears}::int, ${ctx.now.toISOString()}::timestamptz) as handover`,
  )) as unknown as { handover: unknown }[];
  const recorded = HandoverRecordedSchema.parse(rows[0]?.handover);
  ctx.audit({
    aggregateType: 'project_handover',
    aggregateId: recorded.handoverId,
    entityId: recorded.entityId,
    after: { projectId: recorded.projectId, cmcId: recorded.cmcId },
  });
  ctx.emit({
    type: 'projects.project.handed_over',
    entityId: recorded.entityId,
    aggregateType: 'project_handover',
    aggregateId: recorded.handoverId,
    payload: {
      accountId: recorded.accountId,
      projectId: recorded.projectId,
      serialsRegistered: recorded.serialsRegistered,
      cmcId: recorded.cmcId,
    },
  });
  ctx.emit({
    type: 'print.document.requested',
    entityId: recorded.entityId,
    aggregateType: 'project_handover',
    aggregateId: recorded.handoverId,
    payload: { documentType: 'handover_kit', documentId: recorded.handoverId, version: 1 },
  });
  return recorded;
}
