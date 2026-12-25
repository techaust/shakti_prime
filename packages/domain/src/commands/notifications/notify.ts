import {
  idTime,
  newId,
  NoticeBatchDto,
  NoticePayloadSchema,
  NotifyEventInput,
  PushRecordDto,
  RecordPushInput,
  ScanNoticesInput,
  type WrittenNoticeDto,
} from '@shakti/contracts';
import { sql } from 'drizzle-orm';
import type { CommandContext } from '../../command/context';
import { defineCommand } from '../../command/define-command';
import {
  choiceFor,
  NOTICE_END_LIMIT,
  NOTICE_GIVEN_ON_WINDOW_MINUTES,
  NOTICE_LOOKBACK_MS,
  NOTICE_PUSH_RETRY_AFTER_SECONDS,
  NOTICE_SCAN_LIMIT,
  pushPlan,
  QUOTE_EXPIRY_NOTICE_MS,
  type NoticeSettingRow,
} from '../../notifications/push-plan';
import { istCalendarDate } from '../../numbering/financial-year';
import { leftSignInsDay, leftSignInsRecordedBefore } from '../../hr/leaving';
import { withinCallingHours } from '../../telecom/dial-policy';
import { WORKSHOP_DEFAULTS } from '../../workshop-defaults';
import { requireEntity } from '../crm/opportunity-shared';
import { privacyRequestDueOn } from '../privacy/requests';
import { pushTargetsOf, writeNotices, type NoticeDraft } from './write-notices';

/*
 * The notify worker's commands (docs/03-roadmap-appendix/phase1.md §8.1, PRD RPT-04), run as `system:workers`,
 * which holds the platform-only `notifications.send` and no `crm.*` or `sales.*` permission a
 * person may hold (ADR 0020): every read and write goes through the definers of the notifications
 * migration, which check that permission and the company in their body.
 */

/** The lead an assignment names, as it stands now. */
async function leadNow(
  ctx: CommandContext,
  entityId: number,
  opportunityId: string,
): Promise<{ accountId: string; ownerId: string | null } | undefined> {
  const rows = (await ctx.tx.execute(
    sql`select account_id, owner_id from app.notice_lead(${entityId}::smallint, ${opportunityId}::uuid)`,
  )) as unknown as { account_id: string; owner_id: string | null }[];
  const row = rows[0];
  return row === undefined ? undefined : { accountId: row.account_id, ownerId: row.owner_id };
}

/** Who one event's notice is for, found from the records when the worker runs. */
async function draftsFor(ctx: CommandContext, input: NotifyEventInput): Promise<NoticeDraft[]> {
  switch (input.event) {
    case 'crm.opportunity.assigned': {
      // A person who took a lead themselves is not told; nor is an owner the lead has left since.
      if (input.assignedById === input.ownerId) return [];
      const lead = await leadNow(ctx, input.entityId, input.opportunityId);
      if (lead?.ownerId !== input.ownerId) return [];
      const givenOn = await leadsGivenOn(ctx, input.entityId, input.ownerId, input.opportunityId);
      if (givenOn !== undefined) return givenOn;
      return [
        {
          userId: input.ownerId,
          type: 'lead_assigned',
          subjectType: 'opportunity',
          subjectId: input.opportunityId,
          payload: { accountId: lead.accountId, opportunityId: input.opportunityId },
          dedupeKey: `lead_assigned:${input.eventId}`,
        },
      ];
    }
    case 'crm.duplicate.found': {
      const owners = (await ctx.tx.execute(
        sql`select user_id, account_id, opportunity_id
              from app.notice_duplicate_owners(${input.entityId}::smallint, ${input.candidateId}::uuid)`,
      )) as unknown as { user_id: string; account_id: string; opportunity_id: string }[];
      return owners.map((o) => ({
        userId: o.user_id,
        type: 'duplicate_found',
        subjectType: 'duplicate_candidate',
        subjectId: input.candidateId,
        payload: { accountId: o.account_id, opportunityId: o.opportunity_id },
        dedupeKey: `duplicate_found:${input.candidateId}`,
      }));
    }
    case 'crm.enquiry.routed': {
      // Named with its lead where it made one, so the notice can say how that lead stands.
      const [made] = (await ctx.tx.execute(
        sql`select opportunity_id
              from app.notice_routed_enquiry(${input.entityId}::smallint, ${input.itemId}::uuid)`,
      )) as unknown as { opportunity_id: string }[];
      return [
        {
          userId: input.assigneeId,
          type: 'enquiry_routed',
          subjectType: 'inbox_item',
          subjectId: input.itemId,
          payload: {
            accountId: input.accountId,
            ...(made === undefined ? {} : { opportunityId: made.opportunity_id }),
          },
          dedupeKey: `enquiry_routed:${input.itemId}`,
        },
      ];
    }
    case 'sales.order.credit_held': {
      // The Executives who may release the hold and the person who made the order, while it is held.
      const people = (await ctx.tx.execute(
        sql`select user_id, account_id
              from app.notice_order_people(${input.entityId}::smallint, ${input.orderId}::uuid)`,
      )) as unknown as { user_id: string; account_id: string }[];
      return people.map((p) => ({
        userId: p.user_id,
        type: 'order_credit_held',
        subjectType: 'sales_order',
        subjectId: input.orderId,
        payload: { accountId: p.account_id },
        // One notice per hold: a hold for another rule is a new event and tells again.
        dedupeKey: `order_credit_held:${input.eventId}`,
      }));
    }
    case 'inventory.eway.alert': {
      // D2: the dispatch's maker and the company's Inventory Managers, while it is on the road;
      // one notice a stage of each bill (the watch marks the stage, an extension is a new bill).
      const people = (await ctx.tx.execute(
        sql`select user_id
              from app.notice_eway_people(${input.entityId}::smallint, ${input.dispatchId}::uuid,
                                          ${input.createdBy}::uuid)`,
      )) as unknown as { user_id: string }[];
      const type = input.stage === 'lapsed' ? 'eway_bill_lapsed' : 'eway_bill_lapsing';
      return people.map((p) => ({
        userId: p.user_id,
        type,
        subjectType: 'dispatch',
        subjectId: input.dispatchId,
        payload: {},
        dedupeKey: `${type}:${input.ewayBillId}`,
      }));
    }
    case 'inventory.reservation.expiring': {
      // The order's owner and the company's Inventory Managers, while the order is open; one
      // notice per reminder (an extension's reminder is a new event).
      const people = (await ctx.tx.execute(
        sql`select user_id, account_id
              from app.notice_reservation_people(${input.entityId}::smallint, ${input.orderId}::uuid,
                                                 ${input.ownerId}::uuid)`,
      )) as unknown as { user_id: string; account_id: string }[];
      return people.map((p) => ({
        userId: p.user_id,
        type: 'reservation_expiring',
        subjectType: 'sales_order',
        subjectId: input.orderId,
        payload: { accountId: p.account_id },
        dedupeKey: `reservation_expiring:${input.eventId}`,
      }));
    }
    case 'sales.quote.accepted': {
      // The lead's owner, unless they recorded the acceptance themselves; once a quote.
      const lead = await quoteLead(ctx, input.entityId, input.quoteId);
      if (lead?.ownerId === undefined || lead.ownerId === null) return [];
      if (lead.ownerId === input.acceptedBy) return [];
      return [
        {
          userId: lead.ownerId,
          type: 'quote_accepted',
          subjectType: 'quote',
          subjectId: input.quoteId,
          payload: {
            accountId: lead.accountId,
            opportunityId: lead.opportunityId,
            quoteId: input.quoteId,
          },
          dedupeKey: `quote_accepted:${input.quoteId}`,
        },
      ];
    }
    case 'sales.quote.sent': {
      // A quote marked sent on WhatsApp that did not go: the person who sent it, once a quote, so
      // they share it another way.
      const lead = await quoteLead(ctx, input.entityId, input.quoteId);
      if (lead === undefined) return [];
      return [
        {
          userId: input.sentBy,
          type: 'whatsapp_quote_not_sent',
          subjectType: 'quote',
          subjectId: input.quoteId,
          payload: {
            accountId: lead.accountId,
            opportunityId: lead.opportunityId,
            quoteId: input.quoteId,
          },
          dedupeKey: `whatsapp_quote_not_sent:${input.quoteId}`,
        },
      ];
    }
    case 'messaging.button.pressed': {
      // Accept pressed on a quote no longer open: the lead's owner, once a quote, however often
      // the customer presses it; nothing when the quote is open after all.
      const lead = await quoteLead(ctx, input.entityId, input.quoteId);
      if (lead?.ownerId === undefined || lead.ownerId === null || lead.open) return [];
      return [
        {
          userId: lead.ownerId,
          type: 'whatsapp_quote_expired',
          subjectType: 'quote',
          subjectId: input.quoteId,
          payload: {
            accountId: lead.accountId,
            opportunityId: lead.opportunityId,
            quoteId: input.quoteId,
          },
          dedupeKey: `whatsapp_quote_expired:${input.quoteId}`,
        },
      ];
    }
    case 'crm.lead.attached': {
      // A nurtured lead an enquiry joined: its owner now, unless they added the enquiry
      // themselves; once per event (I1 re-check N2).
      if (!input.nurtured) return [];
      const lead = await leadNow(ctx, input.entityId, input.opportunityId);
      if (lead?.ownerId === undefined || lead.ownerId === null) return [];
      if (lead.ownerId === input.attachedBy) return [];
      return [
        {
          userId: lead.ownerId,
          type: 'enquiry_attached',
          subjectType: 'opportunity',
          subjectId: input.opportunityId,
          payload: { accountId: lead.accountId, opportunityId: input.opportunityId },
          dedupeKey: `enquiry_attached:${input.eventId}`,
        },
      ];
    }
    case 'procurement.po.sent':
      // U2: a purchase order sent by email that the mailer could not send: the person who sent
      // it, once an order, so they send its PDF another way. The mailer asks for it itself.
      return [
        {
          userId: input.sentBy,
          type: 'po_mail_not_sent',
          subjectType: 'purchase_order',
          subjectId: input.purchaseOrderId,
          payload: {},
          dedupeKey: `po_mail_not_sent:${input.purchaseOrderId}`,
        },
      ];
    case 'finance.milestones.plan_failed': {
      // FN1: the people who plan an order's payments by hand in its company, while the failure
      // stands; one notice per failure.
      const people = (await ctx.tx.execute(
        sql`select user_id, account_id
              from app.notice_finance_people(${input.entityId}::smallint, ${input.orderId}::uuid)`,
      )) as unknown as { user_id: string; account_id: string }[];
      return people.map((p) => ({
        userId: p.user_id,
        type: 'payments_not_planned',
        subjectType: 'sales_order',
        subjectId: input.orderId,
        payload: { accountId: p.account_id },
        dedupeKey: `payments_not_planned:${input.eventId}`,
      }));
    }
    case 'calls.missed.recorded': {
      // The owner of the lead the missed call made or joined, while the lead is still theirs; one
      // notice per call however often the event is delivered.
      if (input.ownerId === null) return [];
      const lead = await leadNow(ctx, input.entityId, input.opportunityId);
      if (lead?.ownerId !== input.ownerId) return [];
      return [
        {
          userId: input.ownerId,
          type: 'missed_call',
          subjectType: 'opportunity',
          subjectId: input.opportunityId,
          payload: { accountId: lead.accountId, opportunityId: input.opportunityId },
          dedupeKey: `missed_call:${input.providerCallId}`,
        },
      ];
    }
    case 'projects.project.order_cancelled': {
      // J1: a project kept for its cancelled order: its owner, else the company's Project
      // Managers (`app.notice_project_people()`); once per project.
      const people = (await ctx.tx.execute(
        sql`select user_id, account_id
              from app.notice_project_people(${input.entityId}::smallint, ${input.projectId}::uuid)`,
      )) as unknown as { user_id: string; account_id: string }[];
      return people.map((p) => ({
        userId: p.user_id,
        type: 'project_order_cancelled',
        subjectType: 'project',
        subjectId: input.projectId,
        payload: { accountId: p.account_id },
        dedupeKey: `project_order_cancelled:${input.projectId}`,
      }));
    }
    case 'projects.project.site_missing': {
      // A check-in at a project with no site: its owner, else the company's Project Managers, while
      // the site is still not entered; each once a project, however many check in there.
      const people = (await ctx.tx.execute(
        sql`select user_id, account_id
              from app.notice_site_missing_people(${input.entityId}::smallint, ${input.projectId}::uuid)`,
      )) as unknown as { user_id: string; account_id: string }[];
      return people.map((p) => ({
        userId: p.user_id,
        type: 'project_site_missing',
        subjectType: 'project',
        subjectId: input.projectId,
        payload: { accountId: p.account_id },
        dedupeKey: `project_site_missing:${input.projectId}`,
      }));
    }
    case 'crm.loan.rejected': {
      // J2 `notify_owner`: the owner of the order's lead, or of the customer in the company where
      // the order has no lead, unless they recorded the rejection themselves; once a loan.
      const rows = (await ctx.tx.execute(
        sql`select user_id, account_id, opportunity_id, sales_order_id
              from app.notice_loan_owner(${input.entityId}::smallint, ${input.loanId}::uuid)`,
      )) as unknown as {
        user_id: string;
        account_id: string;
        opportunity_id: string | null;
        sales_order_id: string;
      }[];
      const owner = rows[0];
      if (owner === undefined || owner.user_id === input.rejectedBy) return [];
      return [
        {
          userId: owner.user_id,
          type: 'loan_rejected',
          subjectType: 'sales_order',
          subjectId: owner.sales_order_id,
          payload:
            owner.opportunity_id === null
              ? { accountId: owner.account_id }
              : { accountId: owner.account_id, opportunityId: owner.opportunity_id },
          dedupeKey: `loan_rejected:${input.loanId}`,
        },
      ];
    }
    case 'help.feedback.submitted': {
      // HP1: the company's active Executives (`help.feedback.read`) but the person who sent it;
      // once a feedback. The notice carries no words: the centre reads them under the reader's
      // own policies.
      const people = (await ctx.tx.execute(
        sql`select user_id from app.notice_feedback_people(${input.entityId}::smallint, ${input.feedbackId}::uuid)`,
      )) as unknown as { user_id: string }[];
      return people.map((p) => ({
        userId: p.user_id,
        type: 'feedback_received',
        subjectType: 'feedback',
        subjectId: input.feedbackId,
        payload: {},
        dedupeKey: `feedback_received:${input.feedbackId}`,
      }));
    }
    case 'projects.sla.alerted': {
      // AG2: a step past its days: the person the alert was raised to (the project's owner then),
      // else the company's General Managers, while it stands; once an alert.
      const people = (await ctx.tx.execute(
        sql`select user_id, account_id, project_id
              from app.notice_sla_people(${input.entityId}::smallint, ${input.alertId}::uuid)`,
      )) as unknown as { user_id: string; account_id: string; project_id: string }[];
      return people.map((p) => ({
        userId: p.user_id,
        type: 'project_step_late',
        subjectType: 'project_sla_alert',
        subjectId: input.alertId,
        payload: { accountId: p.account_id, projectId: p.project_id },
        dedupeKey: `project_step_late:${input.alertId}`,
      }));
    }
    case 'projects.cmc.reminder_due': {
      // J11: the CMC's company's General Managers, else its Executives
      // (`app.notice_cmc_people()`); once a year of each CMC, the last year as its ending.
      const people = (await ctx.tx.execute(
        sql`select user_id, account_id, project_id
              from app.notice_cmc_people(${input.entityId}::smallint, ${input.cmcId}::uuid)`,
      )) as unknown as { user_id: string; account_id: string; project_id: string }[];
      const type = input.last ? 'cmc_ending' : 'cmc_year_due';
      return people.map((p) => ({
        userId: p.user_id,
        type,
        subjectType: 'project',
        subjectId: p.project_id,
        payload: { accountId: p.account_id },
        dedupeKey: `${type}:${input.cmcId}:${String(input.year)}`,
      }));
    }
    case 'projects.visit.booked': {
      // F5: a visit confirmed, or moved once confirmed: its engineer or each member of its crew
      // now, once per event (a repeated delivery is one notice), so a visit moved away and back
      // tells again. A visit moved or cancelled since this event tells nothing here (the later
      // event tells), and one moved from an engineer tells only the new one.
      const people = await visitPeople(ctx, input.entityId, input.slotId);
      return people
        .filter(
          (p) =>
            p.state === 'confirmed' &&
            new Date(p.starts_at).getTime() === new Date(input.startsAt).getTime(),
        )
        .map((p) => ({
          userId: p.user_id,
          type: 'visit_assigned',
          subjectType: 'project',
          subjectId: p.project_id,
          // The visit and its time, so its end, a move or another person ends the notice.
          payload: { slotId: input.slotId, startsAt: new Date(p.starts_at).toISOString() },
          // Named by its visit, so that whoever joins its crew meanwhile is not told of it twice.
          dedupeKey: `visit_assigned:${input.slotId}:${input.eventId}`,
        }));
    }
    case 'projects.visit.cancelled': {
      // F5: a confirmed visit cancelled: the same people, once per visit.
      const people = await visitPeople(ctx, input.entityId, input.slotId);
      return people
        .filter((p) => p.state === 'cancelled')
        .map((p) => ({
          userId: p.user_id,
          type: 'visit_cancelled',
          subjectType: 'project',
          subjectId: p.project_id,
          payload: {},
          dedupeKey: `visit_cancelled:${input.slotId}`,
        }));
    }
    case 'projects.visit.cancel_not_told': {
      // The customer of a cancelled visit was not told on WhatsApp: whoever cancelled it calls
      // them, or the project's people when the platform did or that person may get no notice, and
      // nobody when the customer was erased (`app.notice_visit_cancel_people()`); once for the
      // visits of one act, whichever worker says so.
      const people = (await ctx.tx.execute(
        sql`select user_id
              from app.notice_visit_cancel_people(${input.entityId}::smallint, ${input.projectId}::uuid,
                                                  ${input.cancelledBy}::uuid)`,
      )) as unknown as { user_id: string }[];
      return people.map((p) => ({
        userId: p.user_id,
        type: 'visit_cancel_not_told',
        subjectType: 'project',
        subjectId: input.projectId,
        payload: {},
        dedupeKey: `visit_cancel_not_told:${input.slotId}`,
      }));
    }
    case 'projects.visit.time_not_told': {
      // The customer of a visit booked or moved was not told on WhatsApp: whoever changed it last
      // calls them, or the project's people when that person may get no notice, and nobody when the
      // customer was erased; once for each time the visit is given.
      const people = (await ctx.tx.execute(
        sql`select user_id
              from app.notice_visit_cancel_people(${input.entityId}::smallint, ${input.projectId}::uuid,
                                                  ${input.changedBy}::uuid)`,
      )) as unknown as { user_id: string }[];
      return people.map((p) => ({
        userId: p.user_id,
        type: 'visit_time_not_told',
        subjectType: 'project',
        subjectId: input.projectId,
        payload: {},
        dedupeKey: `visit_time_not_told:${input.slotId}:${input.startsAt}`,
      }));
    }
    case 'projects.visit.people_changed': {
      // A confirmed visit taken from people, in the words of a cancelled one, and joined by others
      // with their crew. One put back or taken off since is told nothing: the later event tells. Nor
      // is one whom the visit's booking, handled after they joined, told already.
      const people = (await ctx.tx.execute(
        sql`select user_id, project_id, goes
              from app.notice_visit_change_people(${input.entityId}::smallint, ${input.slotId}::uuid,
                                                  ${`{${input.left.join(',')}}`}::uuid[],
                                                  ${`{${input.joined.join(',')}}`}::uuid[],
                                                  ${input.startsAt}::timestamptz,
                                                  ${input.eventId}::uuid)`,
      )) as unknown as { user_id: string; project_id: string; goes: boolean }[];
      return people.map((p) => {
        const type = p.goes ? 'visit_assigned' : 'visit_cancelled';
        return {
          userId: p.user_id,
          type,
          subjectType: 'project' as const,
          subjectId: p.project_id,
          // As a booking names it, so the end of the visit ends the notice.
          payload: p.goes ? { slotId: input.slotId, startsAt: input.startsAt } : {},
          dedupeKey: `${type}:${input.slotId}:${input.eventId}`,
        };
      });
    }
    case 'projects.visit.person_away': {
      // Leave approved over a visit: the project's owner, or its managers, once a visit and leave.
      const people = (await ctx.tx.execute(
        sql`select user_id
              from app.notice_project_people(${input.entityId}::smallint, ${input.projectId}::uuid)`,
      )) as unknown as { user_id: string }[];
      return people.map((p) => ({
        userId: p.user_id,
        type: 'visit_person_away',
        subjectType: 'project',
        subjectId: input.projectId,
        payload: {},
        dedupeKey: `visit_person_away:${input.slotId}:${input.awayId}`,
      }));
    }
    case 'projects.qc.rejected': {
      // F5: the person who submitted the turned-down check, while on its project; once a check.
      const rows = (await ctx.tx.execute(
        sql`select user_id, project_id
              from app.notice_qc_submitter(${input.entityId}::smallint, ${input.inspectionId}::uuid)`,
      )) as unknown as { user_id: string; project_id: string }[];
      return rows.map((r) => ({
        userId: r.user_id,
        type: 'qc_rejected',
        subjectType: 'project',
        subjectId: r.project_id,
        payload: {},
        dedupeKey: `qc_rejected:${input.inspectionId}`,
      }));
    }
    case 'inventory.dispatch.departed': {
      // F5: a delivery whose order has a project left its hub: the people on the project, once a
      // dispatch. A collection, a transfer or an order without a project tells no one.
      const rows = (await ctx.tx.execute(
        sql`select user_id, project_id
              from app.notice_dispatch_project_people(${input.entityId}::smallint, ${input.dispatchId}::uuid)`,
      )) as unknown as { user_id: string; project_id: string }[];
      return rows.map((r) => ({
        userId: r.user_id,
        type: 'material_dispatched',
        subjectType: 'project',
        subjectId: r.project_id,
        payload: {},
        dedupeKey: `material_dispatched:${input.dispatchId}`,
      }));
    }
    case 'hr.employee.left':
      // Before the night has had its turn it tells nobody yet: the scan does on the day after.
      return leftSignInDrafts(ctx, input.entityId, input.employeeId);
    case 'agents.autonomy.demoted': {
      // AU1: an action type went back to asking for approval: every Executive of the company,
      // once a demotion.
      const people = (await ctx.tx.execute(
        sql`select user_id from app.notice_executives(${input.entityId}::smallint)`,
      )) as unknown as { user_id: string }[];
      return people.map((p) => ({
        userId: p.user_id,
        type: 'agent_demoted',
        subjectType: 'agent_config',
        subjectId: input.configId,
        payload: { agent: input.agent, actionType: input.actionType },
        dedupeKey: `agent_demoted:${input.eventId}`,
      }));
    }
  }
}

/** What a lead given on to a person tells them (`app.notice_leads_given_on()`). */
interface GivenOn {
  leads: { leadId: string; accountId: string; givenId: string; givenAt: string }[];
  together: boolean;
  head: string | null;
}

/**
 * The notices of a lead one colleague's hand gave on to another: undefined for any other lead. One
 * lead given on by itself is told by itself. Many given in one act are one notice that counts, and
 * so are those of a next act within `NOTICE_GIVEN_ON_WINDOW_MINUTES`: they join the notice already
 * there, which counts again and is not pushed again. Each lead keeps a row of its own that shows
 * nowhere, so the notice ends when the last of them is called or no longer theirs. The first event
 * of an act tells all of its leads, and the others find them told.
 */
async function leadsGivenOn(
  ctx: CommandContext,
  entityId: number,
  userId: string,
  opportunityId: string,
): Promise<NoticeDraft[] | undefined> {
  const [row] = (await ctx.tx.execute(
    sql`select app.notice_leads_given_on(${entityId}::smallint, ${userId}::uuid, ${opportunityId}::uuid,
                 make_interval(mins => ${NOTICE_GIVEN_ON_WINDOW_MINUTES})) as given`,
  )) as unknown as { given: GivenOn | null }[];
  const given = row?.given;
  if (given === null || given === undefined) return undefined;
  if (given.leads.length === 0) return [];
  const leads = given.leads.map((lead): NoticeDraft => ({
    userId,
    type: 'lead_assigned',
    subjectType: 'opportunity',
    subjectId: lead.leadId,
    payload: { accountId: lead.accountId, opportunityId: lead.leadId },
    dedupeKey: `lead_given_on:${lead.givenId}`,
    happenedAt: new Date(lead.givenAt),
  }));
  if (given.head === null && !given.together) return leads;
  const partOf = given.head ?? newId();
  const parts = leads.map((lead) => ({ ...lead, partOf }));
  if (given.head !== null) return parts;
  return [
    ...parts,
    {
      id: partOf,
      userId,
      type: 'lead_assigned',
      subjectType: 'user',
      subjectId: userId,
      payload: { count: parts.length },
      dedupeKey: `leads_given_on:${partOf}`,
    },
  ];
}

/**
 * The notices of the people who left and still hold a role in the company, for each Executive there
 * not told yet (`app.notice_left_sign_ins()`): of one staff record, everybody at once, or of all
 * of them, at most a scan's batch. The Executives of another company where the person holds a role
 * hear of it by that company's own scan.
 */
async function leftSignInDrafts(
  ctx: CommandContext,
  entityId: number,
  employeeId: string | null,
): Promise<NoticeDraft[]> {
  const rows = (await ctx.tx.execute(
    sql`select recipient_id, user_id, dedupe_key
          from app.notice_left_sign_ins(${entityId}::smallint, ${leftSignInsDay(ctx.now)}::date,
                                        ${leftSignInsRecordedBefore(ctx.now)}::timestamptz,
                                        ${employeeId}::uuid,
                                        ${employeeId === null ? NOTICE_SCAN_LIMIT : null}::integer)`,
  )) as unknown as { recipient_id: string; user_id: string; dedupe_key: string }[];
  return rows.map((r) => ({
    userId: r.recipient_id,
    type: 'left_can_sign_in',
    subjectType: 'user',
    subjectId: r.user_id,
    payload: {},
    dedupeKey: r.dedupe_key,
  }));
}

/** F5: a visit's people now, with its project, state and start (`app.notice_visit_people()`). */
async function visitPeople(
  ctx: CommandContext,
  entityId: number,
  slotId: string,
): Promise<{ user_id: string; project_id: string; state: string; starts_at: string | Date }[]> {
  return (await ctx.tx.execute(
    sql`select user_id, project_id, state, starts_at
          from app.notice_visit_people(${entityId}::smallint, ${slotId}::uuid)`,
  )) as unknown as { user_id: string; project_id: string; state: string; starts_at: string }[];
}

/** A quote's lead and its owner now, and whether the quote is open (`app.notice_quote_lead()`). */
async function quoteLead(
  ctx: CommandContext,
  entityId: number,
  quoteId: string,
): Promise<
  { accountId: string; opportunityId: string; ownerId: string | null; open: boolean } | undefined
> {
  const rows = (await ctx.tx.execute(
    sql`select account_id, opportunity_id, owner_id, quote_open
          from app.notice_quote_lead(${entityId}::smallint, ${quoteId}::uuid)`,
  )) as unknown as {
    account_id: string;
    opportunity_id: string;
    owner_id: string | null;
    quote_open: boolean;
  }[];
  const row = rows[0];
  return row === undefined
    ? undefined
    : {
        accountId: row.account_id,
        opportunityId: row.opportunity_id,
        ownerId: row.owner_id,
        open: row.quote_open,
      };
}

/**
 * `notifications.event.notify`: the notices one event stands for (`crm.opportunity.assigned`,
 * `crm.duplicate.found`, `crm.enquiry.routed`, `sales.order.credit_held`, `sales.quote.accepted`,
 * `calls.missed.recorded`, `crm.loan.rejected`, a quote marked sent on WhatsApp that did not go, an Accept pressed
 * on WhatsApp on a lapsed quote, J1's `projects.project.order_cancelled`, a check-in at a project with no
 * site (`projects.project.site_missing`), HP1's `help.feedback.submitted` and `hr.employee.left`), each for
 * the person who acts on it in the event's company and
 * once per person however often the event is delivered.
 */
export const notifyEvent = defineCommand({
  name: 'notifications.event.notify',
  permission: 'notifications.send',
  minScope: 'entity',
  input: NotifyEventInput,
  output: NoticeBatchDto,
  auditFields: ['notices'],
  async handler(ctx, input) {
    requireEntity(ctx, input.entityId);
    // The event's id says when the thing happened: what was done between then and now ended it. Never
    // later than now, so an id from a clock that runs ahead asks for nothing the database refuses.
    const happenedAt = new Date(Math.min(idTime(input.eventId).getTime(), ctx.now.getTime()));
    const drafts = await draftsFor(ctx, input);
    const notices = await writeNotices(ctx, input.entityId, drafts, { happenedAt });
    // Leads that joined a notice already on the bell: it says how many it stands for now.
    const joined = new Set(drafts.flatMap((d) => d.partOf ?? []));
    for (const { id } of drafts) if (id !== undefined) joined.delete(id);
    for (const head of joined) {
      await ctx.tx.execute(
        sql`select app.notice_leads_joined(${input.entityId}::smallint, ${head}::uuid)`,
      );
    }
    return { entityId: input.entityId, notices, resend: [], more: false };
  },
});

interface CallRow {
  task_id: string;
  user_id: string;
  opportunity_id: string;
  account_id: string;
  dedupe_key: string;
}
interface QuoteRow {
  quote_id: string;
  user_id: string;
  opportunity_id: string;
  account_id: string;
  dedupe_key: string;
}
interface LateRow {
  user_id: string;
  late: number;
}

/** A WhatsApp chat handed to people that waits for a reply (`app.notice_whatsapp_waiting()`). */
interface WaitingRow {
  thread_id: string;
  user_id: string;
  account_id: string | null;
  opportunity_id: string | null;
  dedupe_key: string;
}

/** An erasure that can be finished since this scan, and whom to tell (`app.notice_erasures_ready()`). */
interface ReadyRow {
  request_id: string;
  due_on: string;
  user_ids: string[];
  dedupe_key: string;
}

interface PendingRow {
  id: string;
  user_id: string;
  type: WrittenNoticeDto['type'];
  subject_id: string;
  payload_json: unknown;
  recipient_ok: boolean;
}

/**
 * The notices whose push a cut-off run left pending, planned again now like a new notice: a push
 * the person switched off since is recorded `off`, one that falls in their quiet hours `held`
 * (never sent later), one for a person who may no longer receive notices or has no browser left
 * `none`; each is recorded here so no later scan picks it up again. The rest come back to send,
 * with their person's browsers as they stand now. Newer pending ones are a running batch's own
 * and are left alone.
 */
async function pendingPushes(
  ctx: CommandContext,
  entityId: number,
  written: ReadonlySet<string>,
): Promise<WrittenNoticeDto[]> {
  const rows = (
    (await ctx.tx.execute(
      sql`select * from app.notice_pending_pushes(${entityId}::smallint, ${NOTICE_PUSH_RETRY_AFTER_SECONDS}, ${NOTICE_SCAN_LIMIT})`,
    )) as unknown as PendingRow[]
  ).filter((r) => !written.has(r.id));
  if (rows.length === 0) return [];
  const users = [...new Set(rows.map((r) => r.user_id))];
  const userList = `{${users.join(',')}}`;
  const [settings, targets] = await Promise.all([
    ctx.tx.execute(
      sql`select * from app.notice_settings(${entityId}::smallint, ${userList}::uuid[])`,
    ) as unknown as Promise<
      {
        user_id: string;
        type: string | null;
        in_app: boolean;
        push: boolean;
        quiet_from: string | null;
        quiet_to: string | null;
      }[]
    >,
    pushTargetsOf(
      ctx,
      entityId,
      users,
      rows.map((r) => r.type),
    ),
  ]);
  const choices: NoticeSettingRow[] = settings.map((s) => ({
    userId: s.user_id,
    type: s.type,
    inApp: s.in_app,
    push: s.push,
    quietFrom: s.quiet_from,
    quietTo: s.quiet_to,
  }));
  const settled: { noticeId: string; push: 'held' | 'off' | 'none' }[] = [];
  const resend: WrittenNoticeDto[] = [];
  for (const r of rows) {
    const reach = targets.for(r.user_id, r.type);
    const plan = r.recipient_ok
      ? pushPlan(choiceFor(choices, r.user_id, r.type), reach.length, ctx.now)
      : 'none';
    if (plan !== 'send') {
      settled.push({ noticeId: r.id, push: plan });
      continue;
    }
    resend.push({
      id: r.id,
      userId: r.user_id,
      type: r.type,
      entityId,
      payload: NoticePayloadSchema.parse(r.payload_json),
      subjectId: r.subject_id,
      push: 'send' as const,
      targets: reach,
    });
  }
  if (settled.length > 0) {
    await ctx.tx.execute(
      sql`select * from app.record_notice_push(
            ${entityId}::smallint, ${JSON.stringify(settled)}::jsonb, '{}'::text[], '{}'::text[])`,
    );
    // A change of its own: a scan whose only work was settling these still leaves its row
    // (`auditWhen: 'changed'`, review L2).
    ctx.audit({
      aggregateType: 'push_batch',
      aggregateId: newId(),
      entityId,
      before: null,
      after: { recorded: settled.length },
    });
  }
  return resend;
}

/**
 * `notifications.due.scan`: one batch of a company's notices that no event announces, run every five
 * minutes by the scan worker: callbacks and nurture calls that fell due (for their person), quotes
 * that lapse within a day (for their lead's owner), and the leads past their first-contact limit and
 * never called, as one notice that counts them (for each of the company's General Managers, brought
 * up to date by every scan and ended with the last of them), and, in calling hours, WhatsApp
 * chats handed to people whose customer has waited `WORKSHOP_DEFAULTS.whatsapp.replyWaitMinutes`
 * for a reply (for the person who looks after the customer, once per customer message), erasures
 * whose waited order has closed (for whoever may finish them, `privacy.write`, once each time there
 * is something to finish), and the people whose last day has come and who can still sign in (for the
 * company's Executives, once a last day; between 09:00 and 21:00 in India, so nobody is told at
 * midnight). Of an erasure the case itself says so from here on, with the day it is due by counted
 * anew. What waits on the company's bells and is over although nobody acted on it here (a day gone
 * by, a role taken away, a change of a job) ends first (`app.end_notices_over()`). Each find comes with the
 * reason it is told for, and nothing already told for that reason comes back, so a repeated scan
 * writes nothing twice (and the pushes a cut-off run left pending come back in `resend`); `more` asks for another batch when a kind filled its batch.
 */
export const scanNotices = defineCommand({
  name: 'notifications.due.scan',
  permission: 'notifications.send',
  minScope: 'entity',
  input: ScanNoticesInput,
  output: NoticeBatchDto,
  auditFields: ['notices', 'ended', 'recorded', 'dueOn'],
  // Run on a timer: a call that changed nothing leaves no audit row (DATA-6).
  auditWhen: 'changed',
  async handler(ctx, input) {
    requireEntity(ctx, input.entityId);
    const entity = input.entityId;
    const [over] = (await ctx.tx.execute(
      sql`select app.end_notices_over(${entity}::smallint, ${NOTICE_END_LIMIT}) as ended`,
    )) as unknown as { ended: number }[];
    if (over !== undefined && over.ended > 0) {
      ctx.audit({
        aggregateType: 'notice_batch',
        aggregateId: newId(),
        entityId: entity,
        before: null,
        after: { ended: over.ended },
      });
    }
    const since = new Date(ctx.now.getTime() - NOTICE_LOOKBACK_MS).toISOString();
    const until = new Date(ctx.now.getTime() + QUOTE_EXPIRY_NOTICE_MS).toISOString();
    const calls = (await ctx.tx.execute(
      sql`select * from app.notice_due_calls(${entity}::smallint, ${since}::timestamptz, ${NOTICE_SCAN_LIMIT})`,
    )) as unknown as CallRow[];
    const quotes = (await ctx.tx.execute(
      sql`select * from app.notice_expiring_quotes(${entity}::smallint, ${until}::timestamptz, ${NOTICE_SCAN_LIMIT})`,
    )) as unknown as QuoteRow[];
    const late = (await ctx.tx.execute(
      sql`select user_id, late from app.notice_first_calls(${entity}::smallint)`,
    )) as unknown as LateRow[];
    const waitedBefore = new Date(
      ctx.now.getTime() - WORKSHOP_DEFAULTS.whatsapp.replyWaitMinutes * 60_000,
    ).toISOString();
    const waiting = withinCallingHours(ctx.now)
      ? ((await ctx.tx.execute(
          sql`select * from app.notice_whatsapp_waiting(${entity}::smallint, ${waitedBefore}::timestamptz, ${NOTICE_SCAN_LIMIT})`,
        )) as unknown as WaitingRow[])
      : [];
    const ready = (await ctx.tx.execute(
      sql`select request_id, due_on::text as due_on, user_ids, dedupe_key
            from app.notice_erasures_ready(${entity}::smallint, ${privacyRequestDueOn(istCalendarDate(ctx.now))}::date)`,
    )) as unknown as ReadyRow[];
    for (const r of ready) {
      ctx.audit({
        aggregateType: 'privacy_request',
        aggregateId: r.request_id,
        entityId: entity,
        after: { dueOn: r.due_on },
      });
    }
    const left = withinCallingHours(ctx.now) ? await leftSignInDrafts(ctx, entity, null) : [];
    const drafts: NoticeDraft[] = [
      ...calls.map((r) => ({
        userId: r.user_id,
        type: 'call_due' as const,
        subjectType: 'task' as const,
        subjectId: r.task_id,
        payload: { accountId: r.account_id, opportunityId: r.opportunity_id },
        dedupeKey: r.dedupe_key,
      })),
      ...quotes.map((r) => ({
        userId: r.user_id,
        type: 'quote_expiring' as const,
        subjectType: 'quote' as const,
        subjectId: r.quote_id,
        payload: { accountId: r.account_id, opportunityId: r.opportunity_id, quoteId: r.quote_id },
        dedupeKey: r.dedupe_key,
      })),
      ...late.map((r) => ({
        userId: r.user_id,
        type: 'first_call_late' as const,
        subjectType: 'user' as const,
        subjectId: r.user_id,
        payload: { count: r.late },
        // A new one each time there are late leads again; the standing one is changed where it is.
        dedupeKey: `first_call_late:${String(entity)}:${newId()}`,
      })),
      ...waiting.map((r) => ({
        userId: r.user_id,
        type: 'whatsapp_reply_waiting' as const,
        subjectType: 'whatsapp_thread' as const,
        subjectId: r.thread_id,
        payload: {
          ...(r.account_id === null ? {} : { accountId: r.account_id }),
          ...(r.opportunity_id === null ? {} : { opportunityId: r.opportunity_id }),
        },
        dedupeKey: r.dedupe_key,
      })),
      ...ready.flatMap((r) =>
        r.user_ids.map((userId) => ({
          userId,
          type: 'erasure_ready' as const,
          subjectType: 'privacy_request' as const,
          subjectId: r.request_id,
          payload: {},
          dedupeKey: r.dedupe_key,
        })),
      ),
      ...left,
    ];
    const notices = await writeNotices(ctx, entity, drafts);
    const resend = await pendingPushes(ctx, entity, new Set(notices.map((n) => n.id)));
    const more = [calls, quotes, waiting, left].some((rows) => rows.length === NOTICE_SCAN_LIMIT);
    return { entityId: entity, notices, resend, more };
  },
});

/**
 * `notifications.push.record`: what became of the pushes of a company's new notices, the browsers
 * the push service says are gone (removed) and the ones that took a push, and (F5) the phones'
 * tokens FCM says are gone, forgotten (`app.forget_phone_push_tokens()`). One audit row counts it;
 * a refusal's row records the counts only, never an address or a token.
 */
export const recordPush = defineCommand({
  name: 'notifications.push.record',
  permission: 'notifications.send',
  minScope: 'entity',
  input: RecordPushInput,
  output: PushRecordDto,
  auditFields: ['recorded', 'removed'],
  auditInput: (input) => ({
    entityId: input.entityId,
    outcomes: input.outcomes.length,
    gone: input.gone.length,
    delivered: input.delivered.length,
    goneTokens: input.goneTokens?.length ?? 0,
  }),
  async handler(ctx, input) {
    requireEntity(ctx, input.entityId);
    // Addresses go as JSON and come out as a text array, so no character of theirs is lost.
    const toArray = (values: readonly string[]) =>
      sql`array(select jsonb_array_elements_text(${JSON.stringify(values)}::jsonb))`;
    const rows = (await ctx.tx.execute(
      sql`select recorded, removed from app.record_notice_push(
            ${input.entityId}::smallint, ${JSON.stringify(input.outcomes)}::jsonb,
            ${toArray(input.gone)}, ${toArray(input.delivered)})`,
    )) as unknown as { recorded: number; removed: number }[];
    let forgotten = 0;
    if (input.goneTokens !== undefined && input.goneTokens.length > 0) {
      const cleared = (await ctx.tx.execute(
        sql`select app.forget_phone_push_tokens(${input.entityId}::smallint, ${toArray(input.goneTokens)}) as cleared`,
      )) as unknown as { cleared: number }[];
      forgotten = cleared[0]?.cleared ?? 0;
    }
    const result = {
      recorded: rows[0]?.recorded ?? 0,
      removed: (rows[0]?.removed ?? 0) + forgotten,
    };
    if (result.removed > 0) {
      ctx.audit({
        aggregateType: 'push_batch',
        aggregateId: newId(),
        entityId: input.entityId,
        before: null,
        after: result,
      });
    }
    return result;
  },
});
