import {
  AgentRoleKeySchema,
  DomainError,
  NotifyJob,
  VisitPeopleChangedPayload,
  type DeliveredEvent,
  type NotifyEventInput,
  type NotifyResult,
} from '@shakti/contracts';
import { executeCommand, notifyEvent } from '@shakti/domain';
import type { EventHandlerContext } from '../events/registry';
import { deliverNoticeBatch } from './deliver-notices';
import type { PhoneSender } from '../../notifications/fcm';
import type { PushSender } from '../../notifications/push';

type Counts = Omit<Extract<NotifyResult, { outcome: 'done' }>, 'eventId' | 'outcome'>;

/** The notify command's input for one notifying event, its payload checked as the catalogue's. */
export function notifyInputOf(event: DeliveredEvent): NotifyEventInput {
  const parsed = NotifyJob.safeParse(event);
  if (!parsed.success) {
    throw new DomainError('validation_failed', `${event.type} does not notify as sent`, {
      type: event.type,
    });
  }
  const p = event.payload;
  const base = { entityId: event.entityId, eventId: event.id };
  switch (event.type) {
    case 'crm.opportunity.assigned':
      return {
        ...base,
        event: 'crm.opportunity.assigned',
        opportunityId: event.aggregateId,
        ownerId: String(p.ownerId),
        assignedById: typeof p.assignedById === 'string' ? p.assignedById : null,
      };
    case 'crm.duplicate.found':
      return { ...base, event: 'crm.duplicate.found', candidateId: event.aggregateId };
    case 'crm.enquiry.routed':
      return {
        ...base,
        event: 'crm.enquiry.routed',
        itemId: event.aggregateId,
        assigneeId: String(p.assigneeId),
        accountId: String(p.accountId),
      };
    case 'sales.order.credit_held':
      return { ...base, event: 'sales.order.credit_held', orderId: event.aggregateId };
    // FN1: an order's payments the platform could not plan.
    case 'finance.milestones.plan_failed':
      return { ...base, event: 'finance.milestones.plan_failed', orderId: event.aggregateId };
    case 'sales.quote.accepted':
      return {
        ...base,
        event: 'sales.quote.accepted',
        quoteId: event.aggregateId,
        acceptedBy: String(p.acceptedBy),
      };
    case 'procurement.po.drafted':
      return {
        ...base,
        event: 'procurement.po.drafted',
        purchaseOrderId: event.aggregateId,
        fromReorder: p.source === 'reorder',
      };
    case 'crm.lead.attached':
      return {
        ...base,
        event: 'crm.lead.attached',
        opportunityId: event.aggregateId,
        nurtured: p.nurtured === true,
        attachedBy: typeof p.attachedBy === 'string' ? p.attachedBy : null,
      };
    case 'inventory.eway.alert':
      return {
        ...base,
        event: 'inventory.eway.alert',
        dispatchId: event.aggregateId,
        ewayBillId: String(p.ewayBillId),
        createdBy: String(p.createdBy),
        stage: p.stage === 'lapsed' ? 'lapsed' : 'lapsing',
      };
    case 'inventory.reservation.expiring':
      return {
        ...base,
        event: 'inventory.reservation.expiring',
        orderId: event.aggregateId,
        ownerId: String(p.ownerId),
      };
    case 'calls.missed.recorded':
      return {
        ...base,
        event: 'calls.missed.recorded',
        providerCallId: event.aggregateId,
        opportunityId: String(p.opportunityId),
        ownerId: typeof p.ownerId === 'string' ? p.ownerId : null,
      };
    case 'projects.project.order_cancelled':
      return { ...base, event: 'projects.project.order_cancelled', projectId: event.aggregateId };
    case 'projects.project.site_missing':
      return { ...base, event: 'projects.project.site_missing', projectId: event.aggregateId };
    // AU1: an agent acted on its own; an agent went back to asking for approval.
    case 'agents.action.executed':
      return {
        ...base,
        event: 'agents.action.executed',
        actionId: event.aggregateId,
        subjectType:
          p.subjectType === 'account'
            ? 'account'
            : p.subjectType === 'project'
              ? 'project'
              : 'opportunity',
        subjectId: String(p.subjectId),
        assigneeId: typeof p.assigneeId === 'string' ? p.assigneeId : null,
      };
    case 'agents.autonomy.demoted':
      return {
        ...base,
        event: 'agents.autonomy.demoted',
        configId: event.aggregateId,
        agent: AgentRoleKeySchema.parse(p.agent),
        actionType: String(p.actionType),
      };
    // AG3: a company's morning briefing was recorded.
    case 'agents.briefing.recorded':
      return { ...base, event: 'agents.briefing.recorded', briefingId: event.aggregateId };
    // AG2: a project's step past its days.
    case 'projects.sla.alerted':
      return { ...base, event: 'projects.sla.alerted', alertId: event.aggregateId };
    // J11: a year of a CMC starts soon, or it ends.
    case 'projects.cmc.reminder_due':
      return {
        ...base,
        event: 'projects.cmc.reminder_due',
        cmcId: String(p.cmcId),
        year: Number(p.year),
        last: p.last === true,
      };
    // F5: the field app's kinds.
    case 'projects.visit.booked':
      return {
        ...base,
        event: 'projects.visit.booked',
        slotId: event.aggregateId,
        projectId: String(p.projectId),
        startsAt: String(p.startsAt),
      };
    case 'projects.visit.cancelled':
      return {
        ...base,
        event: 'projects.visit.cancelled',
        slotId: event.aggregateId,
        projectId: String(p.projectId),
      };
    case 'projects.visit.people_changed': {
      const { projectId, startsAt, left, joined } = VisitPeopleChangedPayload.strip().parse(p);
      return {
        ...base,
        event: 'projects.visit.people_changed',
        slotId: event.aggregateId,
        projectId,
        startsAt,
        left,
        joined,
      };
    }
    case 'projects.visit.person_away':
      return {
        ...base,
        event: 'projects.visit.person_away',
        slotId: event.aggregateId,
        projectId: String(p.projectId),
        awayId: String(p.awayId),
      };
    case 'projects.qc.rejected':
      return { ...base, event: 'projects.qc.rejected', inspectionId: event.aggregateId };
    case 'inventory.dispatch.departed':
      return { ...base, event: 'inventory.dispatch.departed', dispatchId: event.aggregateId };
    case 'crm.loan.rejected':
      return {
        ...base,
        event: 'crm.loan.rejected',
        loanId: event.aggregateId,
        rejectedBy: String(p.rejectedBy),
      };
    // HP1: feedback from the help panel.
    case 'help.feedback.submitted':
      return { ...base, event: 'help.feedback.submitted', feedbackId: event.aggregateId };
    // fu-phone-empty: a lost phone is being emptied.
    case 'field.device.empty_asked':
      return { ...base, event: 'field.device.empty_asked', phoneId: event.aggregateId };
    // A person marked as left, told while they can still sign in.
    case 'hr.employee.left':
      return { ...base, event: 'hr.employee.left', employeeId: event.aggregateId };
    default:
      throw new DomainError('validation_failed', `${event.type} does not notify`, {
        type: event.type,
      });
  }
}

/**
 * The notify worker for one event (docs/03-roadmap-appendix/phase1.md §8.1): the notices it stands for, written
 * as `system:workers` of the event's company (`notifications.event.notify`), then pushed under
 * each person's choices and quiet hours. A repeated delivery writes and pushes nothing new.
 */
export async function handleNoticeEvent(
  event: DeliveredEvent,
  ctx: EventHandlerContext,
  sender?: PushSender,
  phoneSender?: PhoneSender,
): Promise<Counts> {
  const batch = await executeCommand(
    ctx.principal,
    { entityIds: [event.entityId], requestId: ctx.requestId },
    notifyEvent,
    notifyInputOf(event),
  );
  return deliverNoticeBatch(ctx.principal, batch, {
    requestId: ctx.requestId,
    sender,
    phoneSender,
  });
}
