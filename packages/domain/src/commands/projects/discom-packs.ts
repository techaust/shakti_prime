import {
  AttachDiscomPackInput,
  DiscomPackDto,
  DiscomPackFileDto,
  DomainError,
  PrepareDiscomPackInput,
  type DiscomPackReason,
} from '@shakti/contracts';
import { schema } from '@shakti/db';
import { and, eq, sql } from 'drizzle-orm';
import type { CommandContext } from '../../command/context';
import { defineCommand } from '../../command/define-command';
import { readDiscomPack } from '../../queries/projects/discom-packs';
import { readApplication } from '../../queries/projects/subsidy';
import { requireEntity } from '../crm/opportunity-shared';
import { assertEntityInScope } from '../imports/shared';

/*
 * J10 DISCOM packs (docs/03-roadmap-appendix/phase4.md §8.3, PRD PRJ-03): the `subsidy_gate`
 * machine's `build_pack`. A pack is asked for when a gate is sent or sent again (J4's commands
 * call `requestDiscomPack()` in their own transaction) and by hand
 * (`projects.subsidy.pack.prepare`); the render worker prints it from the project's records and
 * records it with `projects.subsidy.pack.attach`. Asking only adds a row and an event: a render
 * that fails never undoes the gate's move. Nothing a pack prints comes from a command's input.
 */

/** The gate a pack is asked for, as J4's commands and the prepare command hold it. */
export interface DiscomPackGate {
  id: string;
  entityId: number;
  gate: string;
}

/**
 * Asks for a new pack of the gate through `app.request_discom_pack()` (a person who writes the
 * project, for a gate of a running PM Surya Ghar flow at its stage), records it and emits
 * `print.document.requested` for the render worker. Answers the pack's id.
 */
export async function requestDiscomPack(
  ctx: CommandContext,
  gate: DiscomPackGate,
  reason: DiscomPackReason,
): Promise<string> {
  const rows = (await ctx.tx.execute(
    sql`select app.request_discom_pack(${gate.id}::uuid, ${reason}) as id`,
  )) as unknown as { id: string | null }[];
  const packId = rows[0]?.id;
  if (typeof packId !== 'string') {
    throw new DomainError('internal', 'the DISCOM pack was not added');
  }
  ctx.audit({
    aggregateType: 'discom_pack',
    aggregateId: packId,
    entityId: gate.entityId,
    before: null,
    after: { gateId: gate.id, subsidyGate: gate.gate },
  });
  ctx.emit({
    type: 'print.document.requested',
    entityId: gate.entityId,
    aggregateType: 'discom_pack',
    aggregateId: packId,
    payload: { documentType: 'discom_pack', documentId: packId, version: 1 },
  });
  return packId;
}

/** The reasons of the refusals `app.request_discom_pack()` raises by constraint. */
const PACK_CONSTRAINT_REASONS = {
  discom_pack_flow_ended: 'discom_pack_flow_ended',
  subsidy_gate_not_at_stage: 'subsidy_gate_not_at_stage',
  subsidy_flow_standard: 'subsidy_flow_standard',
} as const;

/**
 * `projects.subsidy.pack.prepare`: a new pack of a gate at its project's stage, in any state of
 * the gate: one to send before the gate is recorded as sent, one after a render that failed, or
 * one after the records were corrected. A pack is never refused for a fact the records lack: it
 * prints "Not recorded yet" and lists what is missing on its cover.
 */
export const prepareDiscomPack = defineCommand({
  name: 'projects.subsidy.pack.prepare',
  permission: 'projects.write',
  minScope: 'own',
  peopleOnly: true,
  input: PrepareDiscomPackInput,
  output: DiscomPackDto,
  auditFields: ['subsidyGate'],
  constraintReasons: PACK_CONSTRAINT_REASONS,
  async handler(ctx, input) {
    requireEntity(ctx, input.entityId);
    const g = schema.subsidyGates;
    const [gate] = await ctx.tx
      .select({ id: g.id, entityId: g.entityId, gate: g.gate, projectId: g.projectId })
      .from(g)
      .where(and(eq(g.id, input.gateId), eq(g.entityId, input.entityId)))
      .limit(1);
    const app = gate ? await readApplication(ctx.tx, gate.entityId, gate.projectId) : undefined;
    if (!gate || !app) {
      throw new DomainError('not_found', 'subsidy gate not found', {
        reason: 'subsidy_gate_missing',
      });
    }
    if (app.state === 'completed' || app.state === 'cancelled') {
      throw new DomainError('conflict', 'the subsidy flow has ended', {
        reason: 'discom_pack_flow_ended',
      });
    }
    if (app.state !== gate.gate) {
      throw new DomainError('conflict', "the project is not at the gate's stage", {
        reason: 'subsidy_gate_not_at_stage',
      });
    }
    const packId = await requestDiscomPack(ctx, gate, 'prepared');
    const pack = await readDiscomPack(ctx.tx, input.entityId, packId);
    if (!pack) throw new DomainError('internal', 'the DISCOM pack is not readable');
    return pack;
  },
});

/**
 * `projects.subsidy.pack.attach` (the render worker, `files.process`): the PDF it printed and
 * recorded (`files.document.record`) on its pack, through `app.attach_discom_pack()`, which takes a
 * ready `discom_pack_pdf` file of the pack's company, once: a delivery that runs again with the
 * same file changes nothing.
 */
export const attachDiscomPack = defineCommand({
  name: 'projects.subsidy.pack.attach',
  permission: 'files.process',
  minScope: 'entity',
  input: AttachDiscomPackInput,
  output: DiscomPackFileDto,
  auditFields: [],
  async handler(ctx, input) {
    assertEntityInScope(ctx.entityIds, input.entityId);
    const rows = (await ctx.tx.execute(
      sql`select app.attach_discom_pack(${input.entityId}::smallint, ${input.packId}::uuid, ${input.fileId}::uuid) as attached`,
    )) as unknown as { attached: boolean }[];
    if (rows[0]?.attached !== true) {
      throw new DomainError('conflict', `pack ${input.packId} takes no file ${input.fileId}`, {
        reason: 'discom_pack_mismatch',
      });
    }
    ctx.audit({
      aggregateType: 'discom_pack',
      aggregateId: input.packId,
      entityId: input.entityId,
      after: { fileId: input.fileId },
    });
    return { packId: input.packId, fileId: input.fileId };
  },
});
