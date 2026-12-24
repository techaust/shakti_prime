import {
  DomainError,
  type SendWhatsAppMilestoneInput,
  WHATSAPP_MILESTONE_SUBJECT_OF,
  WhatsAppMilestoneOutcomeSchema,
  type MessageRequested,
  type WhatsAppMilestoneSent,
} from '@shakti/contracts';
import { sql } from 'drizzle-orm';
import type { z } from 'zod';
import type { CommandContext } from '../command/context';
import { maskMessageText } from '../commands/messaging/shared';

/** What one milestone asks the queue for: the input of `messaging.milestone.send`, as parsed. */
export type MilestoneAsk = z.output<typeof SendWhatsAppMilestoneInput>;

/**
 * Queues one milestone through `app.whatsapp_queue_milestone()` (`messaging.process`) and, when it
 * was queued, emits `messaging.message.requested` for the messaging worker. The values are masked
 * as every outbound text is. Shared by `messaging.milestone.send` and the visit reminders
 * (`projects.visit.remind`), so both go the one way.
 */
export async function queueMilestone(
  ctx: CommandContext,
  input: MilestoneAsk,
): Promise<WhatsAppMilestoneSent> {
  if (WHATSAPP_MILESTONE_SUBJECT_OF[input.milestone] !== input.subjectKind) {
    throw new DomainError('validation_failed', 'the milestone is of another kind of subject');
  }
  const values = input.values.map(maskMessageText);
  const rows = (await ctx.tx.execute(sql`
    select outcome, message_id, thread_id
      from app.whatsapp_queue_milestone(${input.entityId}::smallint, ${input.milestone},
                                        ${input.subjectKind}, ${input.subjectId}::uuid,
                                        ${input.threadId}::uuid,
                                        ${JSON.stringify(values)}::jsonb,
                                        ${input.requestedBy}::uuid,
                                        ${input.slotId}::uuid,
                                        ${input.visitAt}::timestamptz,
                                        ${input.visitWho},
                                        ${`{${input.visitTimes.join(',')}}`}::timestamptz[],
                                        ${`{${input.visitIds.join(',')}}`}::uuid[],
                                        ${input.thisPersonOnly})`)) as unknown as {
    outcome: string;
    message_id: string | null;
    thread_id: string | null;
  }[];
  const row = rows[0];
  if (row === undefined) throw new DomainError('internal', 'the milestone answered nothing');
  const outcome = WhatsAppMilestoneOutcomeSchema.parse(row.outcome);
  if (outcome === 'queued' && row.message_id !== null && row.thread_id !== null) {
    const payload: MessageRequested = {
      messageId: row.message_id,
      threadId: row.thread_id,
      kind: 'template',
    };
    ctx.emit({
      type: 'messaging.message.requested',
      entityId: input.entityId,
      aggregateType: 'whatsapp_thread',
      aggregateId: row.thread_id,
      payload,
    });
  }
  return { outcome, messageId: row.message_id, threadId: row.thread_id };
}
