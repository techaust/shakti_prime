import {
  idTime,
  VisitCancelledPayload,
  type DeliveredEvent,
  type WhatsAppMilestoneOutcome,
  type WhatsAppMilestoneSubject,
} from '@shakti/contracts';
import {
  cancelledVisitWords,
  executeCommand,
  executeQuery,
  notifyEvent,
  readMilestoneSubject,
  sendWhatsAppMilestone,
  visitMilestoneValues,
  type Logger,
  type MilestoneSubject,
} from '@shakti/domain';
import { logger as appLogger } from '../../log';
import { formatDate, formatRupees } from '../../print/format';
import type { EventHandlerContext } from '../events/registry';
import { deliverNoticeBatch } from '../notify/deliver-notices';

/*
 * The customer milestones of Phase 2 on WhatsApp (docs/03-roadmap-appendix/phase2.md §7.1, PRD
 * WA-01): a quote sent by WhatsApp (`sales.quote.sent` with the channel `whatsapp`) and an order
 * confirmed (`sales.order.confirmed`) each send the company's mapped template once per subject,
 * through `messaging.milestone.send` as the platform. A milestone whose template is not approved
 * is held, not sent. Later phases add their event's handler here and nothing else: J9 a visit's
 * confirmation (`visit_booked`); its reminder goes from the daily job (`project-reminders.ts`).
 * J11 a project's installation (`installed`) and its handover kit (`handover_kit`).
 */

type LiveMilestone = 'quote_sent' | 'order_confirmed' | 'dispatched';

/** The template's values of a milestone, in the order `WHATSAPP_MILESTONE_VALUES` names them. */
export function milestoneValues(milestone: LiveMilestone, subject: MilestoneSubject): string[] {
  // D2: a dispatch's order number and its delivery challan number, never an amount.
  if (milestone === 'dispatched') return [subject.ref, subject.detailRef ?? ''];
  const total = formatRupees(subject.grandTotal ?? '0.00');
  if (milestone === 'order_confirmed') return [subject.ref, total];
  return [subject.ref, total, subject.validUntil === null ? '' : formatDate(subject.validUntil)];
}

async function sendMilestone(
  event: DeliveredEvent,
  ctx: EventHandlerContext,
  milestone: LiveMilestone,
  subjectKind: WhatsAppMilestoneSubject,
  threadId: string | null,
  log: Logger,
  requestedBy: string | null = null,
): Promise<WhatsAppMilestoneOutcome | 'not_found'> {
  const scope = { entityIds: [event.entityId], requestId: ctx.requestId };
  const subject = await executeQuery(
    ctx.principal,
    scope,
    (tx) =>
      readMilestoneSubject(tx, {
        entityId: event.entityId,
        milestone,
        subjectKind,
        subjectId: event.aggregateId,
        threadId,
      }),
    { name: 'messaging.milestone.subject' },
  );
  if (subject === null) return 'not_found';
  const sent = await executeCommand(ctx.principal, scope, sendWhatsAppMilestone, {
    entityId: event.entityId,
    milestone,
    subjectKind,
    subjectId: event.aggregateId,
    threadId,
    values: milestoneValues(milestone, subject),
    requestedBy,
  });
  log.log('info', 'messaging.milestone', {
    requestId: ctx.requestId,
    milestone,
    subjectId: event.aggregateId,
    outcome: sent.outcome,
  });
  return sent.outcome;
}

/** The outcomes that leave the customer untold of something that is so. */
const NOT_TOLD: readonly WhatsAppMilestoneOutcome[] = [
  'held',
  'not_mapped',
  'no_chat',
  'opted_out',
  'no_consent',
];
/** The outcomes of a quote's milestone that leave the customer without it. */
const NOT_SENT: readonly WhatsAppMilestoneOutcome[] = [...NOT_TOLD, 'not_due'];

/**
 * `sales.quote.sent`: a quote sent by WhatsApp goes as the `quote_sent` milestone on its chat.
 * When it does not go (its template not approved, no map, no chat, no consent, the number
 * stopped messages), the person who sent it is told once (`whatsapp_quote_not_sent`), so they
 * share it another way: the quote reads as sent, and the customer has nothing. The milestone
 * keeps who sent it, so a refusal by the messaging worker later tells them too (`send.ts`).
 */
export async function handleQuoteSent(
  event: DeliveredEvent,
  ctx: EventHandlerContext,
  logger: Logger = appLogger,
): Promise<WhatsAppMilestoneOutcome | 'not_found' | 'recorded'> {
  if (event.payload.channel !== 'whatsapp') return 'recorded';
  const threadId = typeof event.payload.threadId === 'string' ? event.payload.threadId : null;
  const sentBy = typeof event.payload.sentBy === 'string' ? event.payload.sentBy : null;
  // The sender is kept with the milestone, so a refusal by the messaging worker tells them too.
  const outcome = await sendMilestone(event, ctx, 'quote_sent', 'quote', threadId, logger, sentBy);
  if (outcome !== 'not_found' && NOT_SENT.includes(outcome) && sentBy !== null) {
    const batch = await executeCommand(
      ctx.principal,
      { entityIds: [event.entityId], requestId: ctx.requestId },
      notifyEvent,
      {
        event: 'sales.quote.sent',
        entityId: event.entityId,
        eventId: event.id,
        quoteId: event.aggregateId,
        sentBy,
      },
    );
    await deliverNoticeBatch(ctx.principal, batch, { requestId: ctx.requestId });
  }
  return outcome;
}

/**
 * J9 (docs/03-roadmap-appendix/phase4.md §8.2): `projects.visit.booked`, a visit a person
 * confirmed or moved once confirmed, goes to the customer as the `visit_booked` milestone of its
 * project: who comes and when (`visitMilestoneValues()`), once per visit and confirmed time. The
 * values are made from the visit as it stands; a visit moved since its event is not due here, and
 * its own move tells the customer; a cancelled one is `handleVisitCancelled()`'s.
 */
export async function handleVisitBooked(
  event: DeliveredEvent,
  ctx: EventHandlerContext,
  log: Logger = appLogger,
): Promise<WhatsAppMilestoneOutcome | 'not_found'> {
  const projectId = typeof event.payload.projectId === 'string' ? event.payload.projectId : null;
  if (projectId === null) return 'not_found';
  const slotId = event.aggregateId;
  const scope = { entityIds: [event.entityId], requestId: ctx.requestId };
  const subject = await executeQuery(
    ctx.principal,
    scope,
    (tx) =>
      readMilestoneSubject(tx, {
        entityId: event.entityId,
        milestone: 'visit_booked',
        subjectKind: 'project',
        subjectId: projectId,
        threadId: null,
        slotId,
      }),
    { name: 'messaging.milestone.subject' },
  );
  if (subject?.visit == null) return 'not_found';
  const sent = await executeCommand(ctx.principal, scope, sendWhatsAppMilestone, {
    entityId: event.entityId,
    milestone: 'visit_booked',
    subjectKind: 'project',
    subjectId: projectId,
    threadId: null,
    values: visitMilestoneValues(subject.visit),
    requestedBy: null,
    slotId,
    visitAt: subject.visit.startsAt.toISOString(),
    // Who the name was read for: a visit given to another meanwhile is not due here.
    visitWho: subject.visit.who,
  });
  log.log('info', 'messaging.milestone', {
    requestId: ctx.requestId,
    milestone: 'visit_booked',
    subjectId: projectId,
    outcome: sent.outcome,
  });
  return sent.outcome;
}

/**
 * `projects.visit.cancelled`, a confirmed visit a person or the end of its project cancelled: the
 * customer is told once of every visit of that act still to come, which its last event lists, as
 * the `visit_cancelled` milestone of the last of them. A visit whose time has come is not told,
 * nor one somebody else comes for at that time after all (`not_due`). When the customer cannot be
 * told, whoever cancelled is, or the project's people when the platform did, once
 * (`visit_cancel_not_told`), so somebody calls them; the milestone keeps who it was, so a refusal
 * by the messaging worker later tells them too (`send.ts`).
 */
export async function handleVisitCancelled(
  event: DeliveredEvent,
  ctx: EventHandlerContext,
  log: Logger = appLogger,
): Promise<WhatsAppMilestoneOutcome | 'not_found' | 'none_to_come'> {
  // Without the version every stored payload carries.
  const { projectId, cancelledBy, visits } = VisitCancelledPayload.strip().parse(event.payload);
  const toCome = visits.filter((visit) => new Date(visit.startsAt) > ctx.now);
  const last = toCome.at(-1);
  if (last === undefined) return 'none_to_come';
  const scope = { entityIds: [event.entityId], requestId: ctx.requestId };
  const subject = await executeQuery(
    ctx.principal,
    scope,
    (tx) =>
      readMilestoneSubject(tx, {
        entityId: event.entityId,
        milestone: 'visit_cancelled',
        subjectKind: 'project',
        subjectId: projectId,
        threadId: null,
        slotId: last.slotId,
      }),
    { name: 'messaging.milestone.subject' },
  );
  if (subject?.visit == null) return 'not_found';
  const sent = await executeCommand(ctx.principal, scope, sendWhatsAppMilestone, {
    entityId: event.entityId,
    milestone: 'visit_cancelled',
    subjectKind: 'project',
    subjectId: projectId,
    threadId: null,
    values: [cancelledVisitWords(toCome.map((visit) => new Date(visit.startsAt)))],
    requestedBy: cancelledBy,
    slotId: last.slotId,
    visitAt: last.startsAt,
    visitWho: subject.visit.who,
  });
  log.log('info', 'messaging.milestone', {
    requestId: ctx.requestId,
    milestone: 'visit_cancelled',
    subjectId: projectId,
    outcome: sent.outcome,
  });
  if (NOT_TOLD.includes(sent.outcome)) {
    const batch = await executeCommand(ctx.principal, scope, notifyEvent, {
      event: 'projects.visit.cancel_not_told',
      entityId: event.entityId,
      eventId: event.id,
      projectId,
      slotId: last.slotId,
      cancelledBy,
    });
    await deliverNoticeBatch(ctx.principal, batch, { requestId: ctx.requestId });
  }
  return sent.outcome;
}

/** `sales.order.confirmed`: the `order_confirmed` milestone on the customer's chat. */
export async function handleOrderConfirmed(
  event: DeliveredEvent,
  ctx: EventHandlerContext,
  logger: Logger = appLogger,
): Promise<WhatsAppMilestoneOutcome | 'not_found'> {
  return sendMilestone(event, ctx, 'order_confirmed', 'sales_order', null, logger);
}

/**
 * `inventory.dispatch.departed` (D2, docs/03-roadmap-appendix/phase3.md §8.1): a delivery that left
 * its hub sends the `dispatched` milestone on its customer's chat, once for each dispatch (a repeat
 * delivery of the event finds it already sent); a collection at the hub or a transfer sends
 * nothing. Its values are the order's number and the challan's, never a cost or a rate.
 */
export async function handleDispatchDeparted(
  event: DeliveredEvent,
  ctx: EventHandlerContext,
  logger: Logger = appLogger,
): Promise<WhatsAppMilestoneOutcome | 'not_found' | 'not_delivery'> {
  if (event.payload.kind !== 'delivery') return 'not_delivery';
  return sendMilestone(event, ctx, 'dispatched', 'dispatch', null, logger);
}

/**
 * J11: a project's milestone with no visit (`installed`, `handover_kit`), once per project, about
 * its order; `values` makes the template's values from the subject, or answers null when the
 * event is not the milestone's (a step other than the install step).
 */
async function sendProjectMilestone(
  event: DeliveredEvent,
  ctx: EventHandlerContext,
  milestone: 'installed' | 'handover_kit',
  projectId: string,
  values: (subject: MilestoneSubject) => string[] | null,
  log: Logger,
): Promise<WhatsAppMilestoneOutcome | 'not_found' | 'not_install'> {
  const scope = { entityIds: [event.entityId], requestId: ctx.requestId };
  const subject = await executeQuery(
    ctx.principal,
    scope,
    (tx) =>
      readMilestoneSubject(tx, {
        entityId: event.entityId,
        milestone,
        subjectKind: 'project',
        subjectId: projectId,
        threadId: null,
      }),
    { name: 'messaging.milestone.subject' },
  );
  if (subject === null) return 'not_found';
  const made = values(subject);
  if (made === null) return 'not_install';
  const sent = await executeCommand(ctx.principal, scope, sendWhatsAppMilestone, {
    entityId: event.entityId,
    milestone,
    subjectKind: 'project',
    subjectId: projectId,
    threadId: null,
    values: made,
    requestedBy: null,
  });
  log.log('info', 'messaging.milestone', {
    requestId: ctx.requestId,
    milestone,
    subjectId: projectId,
    outcome: sent.outcome,
  });
  return sent.outcome;
}

/**
 * J11 (docs/03-roadmap-appendix/phase4.md §9.1, WA-01): a project's installation goes to the
 * customer as `installed`, once per project, with the order's number and the day it was recorded
 * in India (the event's own time): when a standard project's `install` step is done
 * (`projects.project.milestone_completed` naming that step; a company whose steps have none sends
 * nothing), or when a PM Surya Ghar project's installation is complete
 * (`projects.subsidy.stage_moved` from `installation` to `qc`). Any other step or stage sends
 * nothing.
 */
export async function handleProjectInstalled(
  event: DeliveredEvent,
  ctx: EventHandlerContext,
  log: Logger = appLogger,
): Promise<WhatsAppMilestoneOutcome | 'not_found' | 'not_install'> {
  const installedOn = formatDate(idTime(event.id));
  if (event.type === 'projects.subsidy.stage_moved') {
    if (event.payload.fromStage !== 'installation' || event.payload.stage !== 'qc') {
      return 'not_install';
    }
    return sendProjectMilestone(
      event,
      ctx,
      'installed',
      event.aggregateId,
      (subject) => [subject.ref, installedOn],
      log,
    );
  }
  const stepId = event.payload.milestoneId;
  return sendProjectMilestone(
    event,
    ctx,
    'installed',
    event.aggregateId,
    (subject) =>
      subject.installStepId !== null && subject.installStepId === stepId
        ? [subject.ref, installedOn]
        : null,
    log,
  );
}

/**
 * J11: `projects.handover.kit_ready`, a handover kit printed and attached, goes to the customer as
 * `handover_kit` with its PDF as the header document, once per project: the message never goes
 * before its PDF exists, and a kit prepared again sends nothing more.
 */
export async function handleHandoverKitReady(
  event: DeliveredEvent,
  ctx: EventHandlerContext,
  log: Logger = appLogger,
): Promise<WhatsAppMilestoneOutcome | 'not_found' | 'not_install'> {
  const projectId = typeof event.payload.projectId === 'string' ? event.payload.projectId : null;
  if (projectId === null) return 'not_found';
  return sendProjectMilestone(
    event,
    ctx,
    'handover_kit',
    projectId,
    (subject) => [subject.ref],
    log,
  );
}
