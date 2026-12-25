import { IdSchema, type NoticeType } from '@shakti/contracts';
import type { RequestTx } from '@shakti/db';
import { sql } from 'drizzle-orm';

/*
 * How a notice ends (docs/runs/phase7/fu-next-person.md, cut 1): by the act it asks for, never only by
 * a click. The one table of the kinds, in words and with the acts that end them; whether a notice is
 * over is worked out by `app.notice_over()`, from the records alone, and `notice-ends.test.ts` holds
 * the two together: it fails on a kind this table does not name, and on one the function takes
 * otherwise than the table says.
 *
 * To add a kind: its line here, its branch in `app.notice_over()`, and its case in the test. Until
 * then it ends by a click (`noticeEnd()`), so a kind another branch brings breaks nothing.
 */

export type NoticeEnd =
  /** Over once this holds; the acts are the commands that bring it about, whoever runs them. */
  | { by: 'act'; over: string; acts: readonly string[] }
  /** One notice that counts, kept up to date by the scan and ended when none is left. */
  | { by: 'scan'; over: string }
  /** The person's own: nothing in the records says it is done. */
  | { by: 'click'; why: string }
  /** Nobody is told of it any more; what was on a bell is over. */
  | { by: 'retired'; readIn: string };

const LEAD_LEAVES = [
  'crm.opportunity.assign',
  'crm.lead.reassign_all',
  'crm.opportunity.hand_over',
  'crm.opportunity.lose',
  'crm.opportunity.win',
  'crm.lead.merge',
] as const;
const ORDER_ENDS = ['sales.order.cancel'] as const;
const PROJECT_ENDS = [
  'projects.project.complete',
  'projects.project.cancel',
  'projects.project.cancel_for_order',
] as const;
const DISPATCH_ARRIVES = ['inventory.dispatch.deliver', 'inventory.dispatch.arrive'] as const;

const CLICK: NoticeEnd = { by: 'click', why: 'the kind is not named here' };

export const NOTICE_ENDS: Readonly<Partial<Record<NoticeType, NoticeEnd>>> = {
  lead_assigned: {
    by: 'act',
    over: 'The person called the lead, or it is closed or somebody else’s; one for many leads: when that holds for the last of them.',
    acts: ['calls.call.log', ...LEAD_LEAVES],
  },
  missed_call: {
    by: 'act',
    over: 'Somebody called the lead back, or it is closed or somebody else’s.',
    acts: ['calls.call.log', ...LEAD_LEAVES],
  },
  enquiry_attached: {
    by: 'act',
    over: 'Somebody called the lead, or it is closed or somebody else’s.',
    acts: ['calls.call.log', ...LEAD_LEAVES],
  },
  enquiry_routed: {
    by: 'act',
    over: 'A colleague’s enquiry is marked done; a new lead nobody could take is called, given to somebody or closed, whoever pressed Done.',
    acts: ['agents.inbox.complete', 'calls.call.log', ...LEAD_LEAVES],
  },
  duplicate_found: {
    by: 'act',
    over: 'The two were merged or told apart, or neither is the person’s.',
    acts: [
      'crm.duplicate.dismiss',
      'crm.customer.merge',
      'crm.lead.merge',
      'crm.opportunity.assign',
    ],
  },
  call_due: {
    by: 'act',
    over: 'The call is done, put off or cancelled, or somebody else’s to make.',
    acts: [
      'calls.call.log',
      'crm.task.complete',
      'crm.task.reschedule',
      'crm.task.cancel',
      ...LEAD_LEAVES,
    ],
  },
  whatsapp_reply_waiting: {
    by: 'act',
    over: 'The customer was answered, or the chat is somebody else’s.',
    acts: [
      'messaging.reply.send',
      'messaging.message.send',
      'messaging.thread.return_to_assistant',
    ],
  },
  quote_expiring: {
    by: 'act',
    over: 'The quote was accepted, withdrawn or made again, has run out, or its lead is somebody else’s.',
    acts: [
      'sales.quote.accept',
      'sales.quote.accept_remote',
      'sales.quote.withdraw',
      'sales.quote.requote',
      'sales.quote.expire',
      'crm.opportunity.assign',
    ],
  },
  quote_accepted: {
    by: 'act',
    over: 'The quote’s order is confirmed or cancelled, or the lead is somebody else’s.',
    acts: ['sales.order.confirm', ...ORDER_ENDS, 'crm.opportunity.assign'],
  },
  whatsapp_quote_expired: {
    by: 'act',
    over: 'The lead has a later quote, or it is closed or somebody else’s.',
    acts: ['sales.quote.requote', 'sales.quote.create', ...LEAD_LEAVES],
  },
  whatsapp_quote_not_sent: {
    by: 'act',
    over: 'The quote was accepted, withdrawn or made again, or has run out. Shared another way is a click: nothing records it.',
    acts: [
      'sales.quote.accept',
      'sales.quote.accept_remote',
      'sales.quote.withdraw',
      'sales.quote.requote',
      'sales.quote.expire',
    ],
  },
  order_credit_held: {
    by: 'act',
    over: 'The order is released, confirmed or cancelled, or the person may no longer release it.',
    acts: ['sales.credit.release', 'sales.order.confirm', ...ORDER_ENDS],
  },
  payments_not_planned: {
    by: 'act',
    over: 'The order’s payments are planned, or it is cancelled, or the person no longer plans payments.',
    acts: ['finance.milestone.plan', ...ORDER_ENDS],
  },
  reservation_expiring: {
    by: 'act',
    over: 'Nothing held for the order is about to be let go: held longer, sent or let go.',
    acts: [
      'inventory.reservation.extend',
      'inventory.reservation.release',
      'inventory.dispatch.pick',
      ...ORDER_ENDS,
    ],
  },
  loan_rejected: {
    by: 'act',
    over: 'The order has another loan, its loan is waived, or it is cancelled.',
    acts: ['crm.loan.create', 'crm.loan.gates.waive', ...ORDER_ENDS],
  },
  po_mail_not_sent: {
    by: 'act',
    over: 'Its goods came, or it was closed or cancelled. Sent by hand is a click: nothing records it.',
    acts: ['procurement.grn.post', 'procurement.po.close', 'procurement.po.cancel'],
  },
  eway_bill_lapsing: {
    by: 'act',
    over: 'The goods arrived, a later bill is recorded, or this one has lapsed and is told as such.',
    acts: [...DISPATCH_ARRIVES, 'inventory.dispatch.eway_record'],
  },
  eway_bill_lapsed: {
    by: 'act',
    over: 'The goods arrived, or a later bill is recorded.',
    acts: [...DISPATCH_ARRIVES, 'inventory.dispatch.eway_record'],
  },
  material_dispatched: {
    by: 'act',
    over: 'The goods arrived.',
    acts: DISPATCH_ARRIVES,
  },
  visit_assigned: {
    by: 'act',
    over: 'The visit is over, moved, cancelled or somebody else’s.',
    acts: [
      'projects.slot.done',
      'projects.slot.move',
      'projects.slot.cancel',
      'projects.crew.save',
      ...PROJECT_ENDS,
    ],
  },
  qc_rejected: {
    by: 'act',
    over: 'The check is filled in again, the project is over, or the person is no longer on it.',
    acts: ['projects.qc.submit', 'projects.project.assign', ...PROJECT_ENDS],
  },
  visit_person_away: {
    by: 'act',
    over: 'Somebody else goes, it is another day, it is cancelled or over, or the person is not away then any more.',
    acts: ['projects.slot.move', 'projects.slot.cancel', 'projects.crew.save', ...PROJECT_ENDS],
  },
  project_site_missing: {
    by: 'act',
    over: 'The project has its site, or it is over or somebody else’s to run.',
    acts: ['projects.project.assign', ...PROJECT_ENDS],
  },
  project_order_cancelled: {
    by: 'act',
    over: 'The project is closed, or somebody else’s to close.',
    acts: PROJECT_ENDS,
  },
  project_step_late: {
    by: 'act',
    over: 'The step is done, or somebody answered that it is in hand or not late.',
    acts: ['projects.milestone.complete', 'projects.sla.dismiss', ...PROJECT_ENDS],
  },
  cmc_year_due: {
    by: 'act',
    over: 'A visit is booked for the installation, or the contract is renewed or has ended.',
    acts: ['projects.slot.confirm', 'projects.cmc.renew'],
  },
  cmc_ending: {
    by: 'act',
    over: 'The contract is renewed or has ended.',
    acts: ['projects.cmc.renew', 'projects.cmc.remind'],
  },
  erasure_ready: {
    by: 'act',
    over: 'The rest is erased, or the case is closed or waits for an order again.',
    acts: ['privacy.request.erase', 'privacy.request.answer', 'privacy.request.refuse'],
  },
  left_can_sign_in: {
    by: 'act',
    over: 'The sign-in is closed, the role taken away, or the person is back on the staff list.',
    acts: [
      'admin.user.suspend',
      'admin.user.role.set',
      'hr.sign_in.close_left',
      'hr.employee.reinstate',
    ],
  },
  first_call_late: {
    by: 'scan',
    over: 'No lead of the company is past its first call.',
  },
  feedback_received: { by: 'click', why: 'It is there to be read.' },
  agent_demoted: {
    by: 'click',
    why: 'It is there to be read; letting the agent act again is a choice.',
  },
  visit_cancelled: { by: 'click', why: 'It is there to be read: there is nothing left to do.' },
  visit_cancel_not_told: {
    by: 'click',
    why: 'Nothing records the call that tells the customer.',
  },
  visit_time_not_told: {
    by: 'click',
    why: 'Nothing records the call that tells the customer.',
  },
  reorder_drafted: {
    by: 'retired',
    readIn: 'Buying, under Needs attention, and the figure on Stock.',
  },
  chief_briefing: { by: 'retired', readIn: 'The briefing’s card on Home.' },
  agent_acted: { by: 'retired', readIn: 'The record the agent acted on, and the agents’ page.' },
};

/** How a kind ends; one this code does not know ends by a click. */
export function noticeEnd(type: string): NoticeEnd {
  return Object.hasOwn(NOTICE_ENDS, type) ? (NOTICE_ENDS[type as NoticeType] ?? CLICK) : CLICK;
}

/**
 * The records whose change can settle a notice, by the name the audit trail gives them: what
 * `app.notice_subjects()` follows to the notices. A command names every record it changes there
 * (AGENTS.md §5), so it ends what it settles without a line of its own.
 */
export const NOTICE_TOUCHES: ReadonlySet<string> = new Set([
  'call',
  'cmc',
  'crew',
  'customer_loan',
  'dispatch',
  'duplicate_candidate',
  'employee',
  'eway_bill',
  'inbox_item',
  'opportunity',
  'payment_milestone',
  'privacy_request',
  'project',
  'project_milestone',
  'project_sla_alert',
  'purchase_order',
  'qc_inspection',
  'quote',
  'reservation',
  'sales_order',
  'schedule_slot',
  'task',
  'user',
  'whatsapp_message',
  'whatsapp_thread',
]);

/** A record a command changed. */
export interface ChangedRecord {
  type: string;
  id: string;
}

/** Ends what a change has settled, inside its transaction. The runner calls it last. */
export interface NoticeEnder {
  end(tx: RequestTx, changed: readonly ChangedRecord[]): Promise<void>;
}

/** `app.end_notices()`; no statement at all when nothing changed that a notice can be about. */
export const databaseNoticeEnder: NoticeEnder = {
  async end(tx, changed) {
    const byType: Record<string, string[]> = {};
    const seen = new Set<string>();
    for (const { type, id } of changed) {
      if (!NOTICE_TOUCHES.has(type) || seen.has(`${type}:${id}`) || !IdSchema.safeParse(id).success)
        continue;
      seen.add(`${type}:${id}`);
      (byType[type] ??= []).push(id);
    }
    if (seen.size === 0) return;
    await tx.execute(sql`select app.end_notices(${JSON.stringify(byType)}::jsonb)`);
  },
};
