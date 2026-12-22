import { DomainError, type DiscomPackReason } from '@shakti/contracts';
import { sql } from 'drizzle-orm';
import type { CommandContext } from '../command/context';

/*
 * J10 DISCOM packs (docs/03-roadmap-appendix/phase4.md §8.3): the `subsidy_gate` machine's
 * `build_pack`, shared by the commands that ask for a pack: J4's `projects.subsidy.gate.submit`
 * and `.resubmit` in their own transaction, and `projects.subsidy.pack.prepare`. It only adds the
 * pack and asks the render worker for it, so a render that fails never undoes the gate's move.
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
