// The kinds of notice as the notification settings and an empty notification centre put them: in
// groups, and the few to name first. Types only from the contracts, so both may stand in a page.
import type { NoticeType } from '@shakti/contracts';

/** The groups of the notification settings, in the order the page draws them. */
export const NOTICE_GROUPS = ['leads', 'orders', 'stock', 'projects', 'company'] as const;
export type NoticeGroup = (typeof NOTICE_GROUPS)[number];

/** The group each kind stands in; `company` holds what the platform and its assistants tell. */
export const NOTICE_GROUP: Readonly<Record<NoticeType, NoticeGroup>> = {
  lead_assigned: 'leads',
  call_due: 'leads',
  missed_call: 'leads',
  whatsapp_reply_waiting: 'leads',
  enquiry_routed: 'leads',
  enquiry_attached: 'leads',
  duplicate_found: 'leads',
  first_call_late: 'leads',
  quote_expiring: 'orders',
  quote_accepted: 'orders',
  whatsapp_quote_expired: 'orders',
  whatsapp_quote_not_sent: 'orders',
  order_credit_held: 'orders',
  reservation_expiring: 'orders',
  loan_rejected: 'orders',
  payments_not_planned: 'orders',
  reorder_drafted: 'stock',
  po_mail_not_sent: 'stock',
  eway_bill_lapsing: 'stock',
  eway_bill_lapsed: 'stock',
  visit_assigned: 'projects',
  visit_cancelled: 'projects',
  visit_cancel_not_told: 'projects',
  visit_time_not_told: 'projects',
  visit_person_away: 'projects',
  material_dispatched: 'projects',
  qc_rejected: 'projects',
  project_step_late: 'projects',
  project_order_cancelled: 'projects',
  project_site_missing: 'projects',
  cmc_year_due: 'projects',
  cmc_ending: 'projects',
  chief_briefing: 'company',
  feedback_received: 'company',
  erasure_ready: 'company',
  left_can_sign_in: 'company',
  stored_files_stopped: 'company',
  agent_acted: 'company',
  agent_demoted: 'company',
};

/** Rows of the settings, such as a kind with its two switches, by group; an empty group is left out. */
export function byGroup<T extends { type: NoticeType }>(
  rows: readonly T[],
): { group: NoticeGroup; rows: T[] }[] {
  const order = Object.keys(NOTICE_GROUP);
  const sorted = [...rows].sort((a, b) => order.indexOf(a.type) - order.indexOf(b.type));
  return NOTICE_GROUPS.map((group) => ({
    group,
    rows: sorted.filter((row) => NOTICE_GROUP[row.type] === group),
  })).filter(({ rows: own }) => own.length > 0);
}

/**
 * The kinds an empty centre names, the ones that tell a role apart first: a General Manager also
 * holds what a tele-caller does, and is told of late first calls before leads given to them.
 */
const COMING = [
  'chief_briefing',
  'first_call_late',
  'reorder_drafted',
  'eway_bill_lapsing',
  'lead_assigned',
  'call_due',
  'whatsapp_reply_waiting',
  'quote_expiring',
  'payments_not_planned',
  'reservation_expiring',
  'visit_assigned',
  'project_step_late',
  'material_dispatched',
  'qc_rejected',
] as const satisfies readonly NoticeType[];
export type ComingKind = (typeof COMING)[number];

/** How many of them one sentence holds. */
const COMING_MAX = 4;

/** Up to four kinds that will come to a person who can be told of `kinds`; none for one told of none. */
export function comingKinds(kinds: readonly NoticeType[]): ComingKind[] {
  return COMING.filter((kind) => kinds.includes(kind)).slice(0, COMING_MAX);
}

/** Whether any of the kinds also reaches the field app on a person's phone (`PHONE_NOTICE_TYPES`). */
const FIELD_KINDS: readonly NoticeType[] = [
  'visit_assigned',
  'visit_cancelled',
  'qc_rejected',
  'material_dispatched',
];
export function reachesFieldApp(kinds: readonly NoticeType[]): boolean {
  return kinds.some((kind) => FIELD_KINDS.includes(kind));
}
