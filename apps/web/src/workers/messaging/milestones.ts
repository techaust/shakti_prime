import {
  DomainError,
  idTime,
  VisitCancelledPayload,
  type DeliveredEvent,
  type NotifyEventInput,
  type Principal,
  type WhatsAppMilestoneOutcome,
  type WhatsAppMilestoneSubject,
} from '@shakti/contracts';
import {
  cancelledVisitWords,
  distinctTimes,
  executeCommand,
  executeQuery,
  notifyEvent,
  readActsWaiting,
  readMilestoneSubject,
  readVisitsTold,
  readVisitUntold,
  sendWhatsAppMilestone,
  visitMilestoneValues,
  type CancelledAct,
  type Logger,
  type MilestoneSubject,
  type VisitsTold,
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
 * first word of a visit goes to the customer's latest chat; once some of them were told of it, each
 * of those hears of the change in their own chat and nobody in their place. The values are made
 * from the visit as it stands; a visit moved since its event is not due here, and its own move tells
 * the customer; a cancelled one is `handleVisitCancelled()`'s.
 *
 * When the customer cannot be told of it, or no message of it goes to somebody who was told otherwise
 * before, that it comes at another time or that nobody comes then, whoever booked or moved it is told
 * to call them, or the project's people (`visit_time_not_told`). And a move leaves a time: whoever
 * still waits then for a visit cancelled before is told now (`tellWhoWaits()`).
 */
export async function handleVisitBooked(
  event: DeliveredEvent,
  ctx: EventHandlerContext,
  log: Logger = appLogger,
): Promise<WhatsAppMilestoneOutcome | 'not_found'> {
  const projectId = typeof event.payload.projectId === 'string' ? event.payload.projectId : null;
  if (projectId === null) return 'not_found';
  const outcome = await tellOfBooking(event, ctx, projectId, log);
  await tellWhoWaits(workOf(event, ctx), projectId, idTime(event.id), log);
  return outcome;
}

/** Who tells a customer of a company's visits, for an event of a visit or in the hourly sweep. */
export interface VisitWork {
  entityId: number;
  /** The event it is for, or the run. */
  eventId: string;
  /** `system:workers` scoped to the company. */
  principal: Principal;
  requestId: string;
  now: Date;
}

const workOf = (event: DeliveredEvent, ctx: EventHandlerContext): VisitWork => ({
  entityId: event.entityId,
  eventId: event.id,
  principal: ctx.principal,
  requestId: ctx.requestId,
  now: ctx.now,
});

async function tellOfBooking(
  event: DeliveredEvent,
  ctx: EventHandlerContext,
  projectId: string,
  log: Logger,
): Promise<WhatsAppMilestoneOutcome | 'not_found'> {
  const slotId = event.aggregateId;
  const visitOf = { entityId: event.entityId, projectId, slotId };
  const scope = { entityIds: [event.entityId], requestId: ctx.requestId };
  const known = await executeQuery(
    ctx.principal,
    scope,
    async (tx) => {
      const subject = await readMilestoneSubject(tx, {
        entityId: event.entityId,
        milestone: 'visit_booked',
        subjectKind: 'project',
        subjectId: projectId,
        threadId: null,
        slotId,
      });
      const told = await readVisitsTold(tx, { ...visitOf, slotIds: [slotId] });
      return { visit: subject?.visit ?? null, told };
    },
    { name: 'messaging.milestone.subject' },
  );
  const visit = known.visit;
  if (visit === null) return 'not_found';
  // Whoever that message is for hears of the change too, once it is known that they were told.
  if (known.told.answerWaited) throw comesAgain(ANSWER_WAITED);
  const told = new Set(known.told.visits.map((v) => v.threadId).filter((chat) => chat !== null));
  const outcomes: WhatsAppMilestoneOutcome[] = [];
  for (const threadId of told.size === 0 ? [null] : told) {
    const { outcome } = await executeCommand(ctx.principal, scope, sendWhatsAppMilestone, {
      entityId: event.entityId,
      milestone: 'visit_booked',
      subjectKind: 'project',
      subjectId: projectId,
      threadId,
      values: visitMilestoneValues(visit),
      requestedBy: null,
      slotId,
      visitAt: visit.startsAt.toISOString(),
      // Who the name was read for: a visit given to another meanwhile is not due here.
      visitWho: visit.who,
      thisPersonOnly: threadId !== null,
    });
    outcomes.push(outcome);
    log.log('info', 'messaging.milestone', {
      requestId: ctx.requestId,
      milestone: 'visit_booked',
      subjectId: projectId,
      outcome,
    });
  }
  const notTold = outcomes.find((outcome) => NOT_TOLD.includes(outcome));
  // Also when each message went: another person may have heard that nobody comes then. Not of a visit
  // changed since, which has its own event.
  if (outcomes.some((outcome) => outcome !== 'not_due')) {
    const untold = await executeQuery(ctx.principal, scope, (tx) => readVisitUntold(tx, visitOf), {
      name: 'messaging.visit_untold',
    });
    if (untold !== null) {
      await tellToCall(workOf(event, ctx), {
        event: 'projects.visit.time_not_told',
        projectId,
        slotId,
        startsAt: untold.startsAt.toISOString(),
        changedBy: untold.changedBy,
        peopleTold: told.size,
      });
    }
  }
  return notTold ?? outcomes[0] ?? 'not_found';
}

type CustomerNotTold =
  | Omit<
      Extract<NotifyEventInput, { event: 'projects.visit.cancel_not_told' }>,
      'entityId' | 'eventId'
    >
  | Omit<
      Extract<NotifyEventInput, { event: 'projects.visit.time_not_told' }>,
      'entityId' | 'eventId'
    >;

/** The notice that asks a person to call the customer, written and pushed. */
async function tellToCall(work: VisitWork, notice: CustomerNotTold): Promise<void> {
  const batch = await executeCommand(
    work.principal,
    { entityIds: [work.entityId], requestId: work.requestId },
    notifyEvent,
    { ...notice, entityId: work.entityId, eventId: work.eventId },
  );
  await deliverNoticeBatch(work.principal, batch, { requestId: work.requestId });
}

/** What the customer knows of an act's visits, as one reading of it. */
async function visitsTold(
  work: VisitWork,
  projectId: string,
  slotIds: readonly string[],
): Promise<VisitsTold> {
  const known = await executeQuery(
    work.principal,
    { entityIds: [work.entityId], requestId: work.requestId },
    (tx) => readVisitsTold(tx, { entityId: work.entityId, projectId, slotIds }),
    { name: 'messaging.visits_told' },
  );
  if (known.answerWaited) throw comesAgain(ANSWER_WAITED);
  return known;
}

const ANSWER_WAITED = 'WhatsApp has not answered for a message of the visit yet';

const comesAgain = (why: string) =>
  new DomainError('conflict', why, { reason: 'event_in_progress' });

/** A visit still to come, at the time a person of the customer knows it by. */
interface VisitToCallOff {
  slotId: string;
  at: Date;
}

/**
 * The messages of one act: one for each chat that was told of a visit of it still to come, with the
 * visits told there; a visit nobody was told of goes with the chat last spoken to, or alone to the
 * customer's latest (null). The chat last spoken to first.
 */
function byChat(
  toCome: readonly (VisitToCallOff & { threadId: string | null })[],
): [string | null, VisitToCallOff[]][] {
  const last = toCome.find((visit) => visit.threadId !== null)?.threadId ?? null;
  const chats = new Map<string | null, VisitToCallOff[]>();
  for (const { threadId, ...visit } of toCome) {
    const chat = threadId ?? last;
    chats.set(chat, [...(chats.get(chat) ?? []), visit]);
  }
  return [...chats];
}

/**
 * `projects.visit.cancelled`, a confirmed visit a person or the end of its project cancelled: the
 * customer is told of the visits of that act, which its last event lists, as the
 * `visit_cancelled` milestone of the last of them. Each person of theirs who was told of one hears
 * once, on their own chat and nobody in their place, of the visits they were told of, each at the
 * time they were last really told (`readVisitsTold()`), so a move that never reached them is not
 * spoken of, nor its new day; where nobody knows whether a move was read, both days are named. A
 * visit nobody was told of on WhatsApp is named by its own time, since the office often gives it by
 * phone. Nothing is said of a time that has come, nor of one somebody else comes for after all
 * (`not_due`), nor to a person who knows already that nobody comes (`already`).
 *
 * When one of them cannot be told, or a visit's time came before they were, whoever cancelled is
 * told to call them, or the project's people, once for each visit (`visit_cancel_not_told`), and
 * nothing more is sent of a visit they were asked to call about; the milestone keeps who it was, so
 * a message that does not reach the customer later tells them too (`not-reached.ts`). A visit
 * cancelled after its time had come tells nobody but its crew.
 *
 * The visit also leaves its time, so whoever was told nothing of another cancelled visit because
 * this one stood there is told now (`tellWhoWaits()`).
 */
export async function handleVisitCancelled(
  event: DeliveredEvent,
  ctx: EventHandlerContext,
  log: Logger = appLogger,
): Promise<WhatsAppMilestoneOutcome | 'not_found' | 'none_to_come'> {
  // Without the version every stored payload carries.
  const { projectId, cancelledBy, visits } = VisitCancelledPayload.strip().parse(event.payload);
  // The act's last event lists its visits; the others have nothing to tell.
  if (visits.length === 0) return 'none_to_come';
  const cancelledAt = idTime(event.id);
  const work = workOf(event, ctx);
  const outcome = await tellOfCancelled(
    work,
    {
      projectId,
      cancelledBy,
      cancelledAt,
      visits: visits.map((v) => ({ slotId: v.slotId, startsAt: new Date(v.startsAt) })),
    },
    cancelledAt,
    log,
  );
  await tellWhoWaits(work, projectId, cancelledAt, log);
  return outcome;
}

/**
 * After a visit was booked, moved or cancelled: the acts of the same customer that cancelled a visit
 * somebody may still wait for after `since`, with no other visit at that time any more, are told of
 * as when they happened (`tellOfCancelled()`), which says nothing twice. Each of the events that
 * changes the visits runs this after its change is committed, so whichever comes last sees them
 * all; the hourly sweep runs it for whatever no event told of (`sweep-waiting.ts`).
 */
export async function tellWhoWaits(
  work: VisitWork,
  projectId: string,
  since: Date,
  log: Logger,
): Promise<void> {
  const acts = await executeQuery(
    work.principal,
    { entityIds: [work.entityId], requestId: work.requestId },
    (tx) => readActsWaiting(tx, { entityId: work.entityId, projectId, since }),
    { name: 'messaging.visit_acts_waiting' },
  );
  for (const act of acts) await tellOfCancelled(work, act, since, log);
}

/** Tells the customer of one act, `since` the moment it was to be told. */
async function tellOfCancelled(
  work: VisitWork,
  act: CancelledAct,
  since: Date,
  log: Logger,
): Promise<WhatsAppMilestoneOutcome | 'not_found' | 'none_to_come'> {
  const { projectId, cancelledBy, visits } = act;
  // The act's visit that its messages are kept with, however often this runs.
  const last = visits.at(-1);
  if (last === undefined) return 'none_to_come';
  const scope = { entityIds: [work.entityId], requestId: work.requestId };
  const slotIds = visits.map((visit) => visit.slotId);
  const known = await visitsTold(work, projectId, slotIds);
  if (new Set(known.visits.map((visit) => visit.slotId)).size !== visits.length) return 'not_found';
  const from = new Date(Math.max(act.cancelledAt.getTime(), since.getTime()));
  const told = known.visits.map((visit) => {
    const own = visits.find((v) => v.slotId === visit.slotId)?.startsAt ?? new Date(0);
    const at = visit.toldAt ?? own;
    const ahead = at > work.now;
    const calledOff = visit.calledOff.some((time) => time.getTime() === at.getTime());
    // Nothing more is said of a visit the office was asked to call about.
    const open = !visit.taken && !visit.called;
    // The visit's own time counts for whoever was last told of it: the others know their own day.
    const missed = !ahead && !calledOff && (at > from || (visit.lastWord && own > from));
    return {
      slotId: visit.slotId,
      at,
      threadId: visit.threadId,
      ahead: ahead && open && !visit.lost,
      taken: ahead && visit.taken,
      callNow: open && (ahead ? visit.lost : missed),
    };
  });

  const outcomes: WhatsAppMilestoneOutcome[] = [];
  let moved = false;
  for (const [threadId, toCallOff] of byChat(told.filter((visit) => visit.ahead))) {
    const times = distinctTimes(toCallOff.map((visit) => visit.at));
    const { outcome } = await executeCommand(work.principal, scope, sendWhatsAppMilestone, {
      entityId: work.entityId,
      milestone: 'visit_cancelled',
      subjectKind: 'project',
      subjectId: projectId,
      threadId,
      values: [cancelledVisitWords(times)],
      requestedBy: cancelledBy,
      slotId: last.slotId,
      visitTimes: times.map((at) => at.toISOString()),
      visitIds: [...new Set(toCallOff.map((visit) => visit.slotId))],
      thisPersonOnly: threadId !== null,
    });
    outcomes.push(outcome);
    moved ||= outcome === 'not_due';
    log.log('info', 'messaging.milestone', {
      requestId: work.requestId,
      milestone: 'visit_cancelled',
      subjectId: projectId,
      outcome,
    });
  }
  // Not due because somebody else comes since, or because WhatsApp reported meanwhile that a
  // message did not arrive, so the person knows another day than the one asked for.
  if (moved) {
    const now = await visitsTold(work, projectId, slotIds);
    const days = (read: VisitsTold) =>
      JSON.stringify(read.visits.map((v) => [v.slotId, v.threadId, v.toldAt, v.taken]));
    if (days(now) !== days(known)) throw comesAgain('what the customer was told has changed');
  }
  const notTold = outcomes.find((outcome) => (NOT_TOLD as readonly string[]).includes(outcome));
  if (told.some((visit) => visit.callNow) || notTold !== undefined) {
    await tellToCall(work, {
      event: 'projects.visit.cancel_not_told',
      projectId,
      // All it was to tell of now: whoever calls asks for each person who knew of them.
      visitIds: [...new Set(told.filter((v) => v.ahead || v.callNow).map((visit) => visit.slotId))],
      cancelledBy,
      peopleTold: new Set(known.visits.map((v) => v.threadId).filter((chat) => chat !== null)).size,
    });
  }
  return notTold ?? outcomes[0] ?? (told.some((v) => v.taken) ? 'not_due' : 'none_to_come');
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
