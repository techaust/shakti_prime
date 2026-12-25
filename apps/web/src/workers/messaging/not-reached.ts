import type { MessagingRefusal, NotifyEventInput, Principal } from '@shakti/contracts';
import { executeCommand, executeQuery, notifyEvent, readSendExtras } from '@shakti/domain';
import type { SendExtras } from '@shakti/domain';
import { deliverNoticeBatch } from '../notify/deliver-notices';

/*
 * Who is told when a milestone's message was queued and did not reach its customer, whichever
 * worker finds out: the messaging worker (`send.ts`), or the webhook worker when WhatsApp reports
 * later that a message was not delivered (`../webhooks/whatsapp.ts`). A milestone that was never
 * queued is `milestones.ts`'s.
 */

/** A message of a company, and what the notice is about it: an event, or the message itself. */
export interface NotReached {
  entityId: number;
  messageId: string;
  eventId: string;
}

/**
 * Why it did not: a check refused it; `failed`, WhatsApp did not take it or did not deliver it;
 * null, it is held (a marketing template while the number is rated Low or the limit is near),
 * which nothing sends later.
 */
export type NotReachedWhy = MessagingRefusal | 'failed' | null;

/**
 * The notice for such a message. A quote refused or held: its sender is told that it did not reach
 * the customer (`whatsapp_quote_not_sent`, once a quote); one that failed shows so on its chat, as
 * every message does. A cancelled visit, in all three cases: whoever cancelled, or the project's
 * people, is told to call (`visit_cancel_not_told`, once for each visit), but of no visit whose time
 * somebody else comes at after all, so there is nothing to call off. A booking or a reminder
 * WhatsApp reports as not delivered once the cancellation of its visit went: the customer was then
 * last told another day than the cancellation named, so the same people are told to call. A booking
 * or a move that is still so, of a visit no message of which arrived or may still arrive, or that did
 * not reach a customer who was told otherwise before: whoever booked or moved the visit, or the
 * project's people, is told to call (`visit_time_not_told`, once each time it comes to such a start).
 * Else a visit's message tells nobody, nor does one that comes too late, since there is nothing left
 * to call about.
 * Undefined for any other message and for a quote no person sent.
 */
export function notReachedNotice(
  message: NotReached,
  extras: SendExtras | null,
  why: NotReachedWhy,
): NotifyEventInput | undefined {
  const milestone = extras?.milestone;
  if (milestone == null) return undefined;
  const base = { entityId: message.entityId, eventId: message.eventId };
  if (milestone.name === 'quote_sent' && milestone.requestedBy !== null && why !== 'failed') {
    return {
      ...base,
      event: 'sales.quote.sent',
      quoteId: milestone.subjectId,
      sentBy: milestone.requestedBy,
    };
  }
  if (milestone.name === 'visit_cancelled' && extras?.visit != null) {
    if (extras.visit.toCall.length === 0) return undefined;
    return {
      ...base,
      event: 'projects.visit.cancel_not_told',
      projectId: milestone.subjectId,
      visitIds: extras.visit.toCall,
      cancelledBy: milestone.requestedBy,
      peopleTold: extras.peopleTold,
    };
  }
  if (why === 'failed' && extras?.miscalled != null) {
    return {
      ...base,
      event: 'projects.visit.cancel_not_told',
      projectId: milestone.subjectId,
      visitIds: [extras.miscalled.slotId],
      cancelledBy: extras.miscalled.cancelledBy,
      peopleTold: extras.peopleTold,
    };
  }
  if (extras?.untold != null && extras.visit !== null) {
    return {
      ...base,
      event: 'projects.visit.time_not_told',
      projectId: milestone.subjectId,
      slotId: extras.visit.slotId,
      startsAt: extras.untold.startsAt.toISOString(),
      changedBy: extras.untold.changedBy,
      peopleTold: extras.peopleTold,
    };
  }
  return undefined;
}

/** Writes and pushes that notice, if there is one; its own key makes it once however often asked. */
export async function tellNotReached(
  principal: Principal,
  requestId: string,
  message: NotReached,
  extras: SendExtras | null,
  why: NotReachedWhy,
): Promise<void> {
  const notice = notReachedNotice(message, extras, why);
  if (notice === undefined) return;
  const scope = { entityIds: [message.entityId], requestId };
  const batch = await executeCommand(principal, scope, notifyEvent, notice);
  await deliverNoticeBatch(principal, batch, { requestId });
}

/** The same for a message WhatsApp took and reports later as not delivered. */
export async function tellNotDelivered(
  principal: Principal,
  requestId: string,
  message: { entityId: number; messageId: string },
): Promise<void> {
  const scope = { entityIds: [message.entityId], requestId };
  const extras = await executeQuery(
    principal,
    scope,
    (ctx) => readSendExtras(ctx, message.messageId),
    { name: 'messaging.send.extras' },
  );
  await tellNotReached(
    principal,
    requestId,
    { ...message, eventId: message.messageId },
    extras,
    'failed',
  );
}
