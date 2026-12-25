// The notification centre's pure helpers (docs/03-roadmap-appendix/phase1.md §8.1): where a notice takes its
// person, shared by the centre, the push the notify worker sends and their tests. Browser code:
// types only from the contracts.
import type { NoticeType } from '@shakti/contracts';
import type { Route } from 'next';
import { customerHref } from './customers';
import { messagesHref } from './messaging/links';
import { orderHref } from './orders';
import { privacyCaseHref } from './privacy';
import { projectHref } from './projects';
import { quoteHref } from './quotes';
import { personHref } from './user-roles';

/** What a notice's link is made from. */
export interface NoticeLinkFacts {
  type: NoticeType;
  entityId: number;
  accountId: string | null;
  quoteId: string | null;
  /** The record the notice is about; an order's page for a held order. */
  subjectId: string;
  /** AG2: the project of a late step's notice. */
  projectId?: string | null;
  /** HP1: where the screen is that feedback is about, when the reader may read the feedback. */
  feedback?: { href: Route } | null;
  /** How many the notice stands for, on one that counts. */
  count?: number | null;
  /** The person who left, when the reader may read them. */
  left?: { userId: string } | null;
}

/**
 * The screen the person acts on: their calling queue for a call that fell due or a missed call's
 * callback (due calls come first there), the quote for one about to lapse, accepted, pressed on
 * WhatsApp after it lapsed (where its order is, or the re-quote), or sent on WhatsApp but not
 * delivered (where its PDF is), their Agent Inbox for an enquiry passed to them
 * (where its interest and note are, and Done), the order for one held for credit (where the
 * Executive releases it) and for an order whose loan was turned down (where its Loan tab is), the project kept for a cancelled order (where its manager closes it) and the project of a visit, a turned-down quality check or dispatched material (F5), or of a cancelled visit whose customer is to be called, the chat for a WhatsApp customer waiting for a reply, and the customer's
 * Account 360, in the notice's
 * company, for a lead given to them or a possible duplicate. One that counts opens the list on Home
 * it counts: the leads given to the person, or those past their first call.
 */
export function noticeHref(notice: NoticeLinkFacts): Route {
  switch (notice.type) {
    case 'call_due':
    case 'missed_call':
      return '/calling';
    case 'enquiry_routed':
      return '/inbox';
    // FN1: also the order whose payments are to be planned, where its Payments tab is.
    case 'order_credit_held':
    case 'payments_not_planned':
    case 'reservation_expiring':
    case 'loan_rejected':
      return orderHref(notice.entityId, notice.subjectId);
    case 'reorder_drafted':
    case 'po_mail_not_sent':
      return `/procurement/orders/${notice.subjectId}` as Route;
    // J1's cancelled order; a project whose site is not entered; J11: the project whose maintenance contract has a year starting, or
    // ends; F5: the project of a visit, a turned-down quality check or dispatched material.
    case 'project_order_cancelled':
    case 'project_site_missing':
    case 'cmc_year_due':
    case 'cmc_ending':
    case 'visit_assigned':
    case 'visit_cancelled':
    case 'qc_rejected':
    case 'material_dispatched':
    case 'visit_cancel_not_told':
    case 'visit_time_not_told':
    case 'visit_person_away':
      return projectHref(notice.entityId, notice.subjectId);
    // AG2: the project whose step is late, and the project an agent acted on.
    case 'agent_acted':
      if (notice.projectId !== undefined && notice.projectId !== null) {
        return projectHref(notice.entityId, notice.projectId);
      }
      return notice.accountId === null ? '/home' : customerHref(notice.accountId, notice.entityId);
    case 'project_step_late':
      return notice.projectId === undefined || notice.projectId === null
        ? '/projects'
        : projectHref(notice.entityId, notice.projectId);
    // AU1: where the Executive sees the agent's figures and signs off again.
    case 'agent_demoted':
      return `/admin/agents?company=${String(notice.entityId)}` as Route;
    // AG3: the home page, where the morning briefing's card is.
    case 'chief_briefing':
      return '/home';
    // D2: the dispatch whose e-way bill lapses on the road.
    case 'eway_bill_lapsing':
    case 'eway_bill_lapsed':
      return `/inventory/dispatch/${notice.subjectId}` as Route;
    case 'whatsapp_reply_waiting':
      return messagesHref(notice.entityId, notice.subjectId);
    // fu-erase-own: the case, where the rest of the erasure is done.
    case 'erasure_ready':
      return privacyCaseHref(notice.entityId, notice.subjectId);
    // HP1: the screen the feedback is about; Home when it cannot be read (a push).
    case 'feedback_received':
      return notice.feedback?.href ?? '/home';
    // The person who left, on their page in People, where their sign-in is closed.
    case 'left_can_sign_in':
      return notice.left == null ? '/admin/users' : personHref(notice.left.userId);
    case 'quote_expiring':
    case 'quote_accepted':
    case 'whatsapp_quote_expired':
    case 'whatsapp_quote_not_sent':
      return notice.quoteId === null ? '/quotes' : quoteHref(notice.entityId, notice.quoteId);
    case 'lead_assigned':
    case 'first_call_late':
      if (notice.count != null) {
        const list = notice.type === 'lead_assigned' ? 'leads_handed_over' : 'first_calls_late';
        return `/home?list=${list}&company=${String(notice.entityId)}` as Route;
      }
      return notice.accountId === null ? '/home' : customerHref(notice.accountId, notice.entityId);
    default:
      return notice.accountId === null ? '/home' : customerHref(notice.accountId, notice.entityId);
  }
}
