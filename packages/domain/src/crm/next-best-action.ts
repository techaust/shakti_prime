import type {
  ConvertingLeadDto,
  ConvertingPanel,
  NextActionDto,
  NextActionRule,
} from '@shakti/contracts';
import { QUOTE_EXPIRY_NOTICE_MS } from '../notifications/push-plan';

/**
 * The next-best-action list of the Lead Converter workspace (PRD TEL-03): rules only, no model.
 * A lead earns a row for each rule it meets:
 * - `callback_due`: the owner's open callback is due or overdue;
 * - `quote_expiring`: a draft or sent quote lapses within the notice window of the quote-expiry
 *   notice (`QUOTE_EXPIRY_NOTICE_MS`, one day); a quote that has already lapsed is expired, not
 *   about to expire, and an accepted, withdrawn or replaced one is settled;
 * - `order_held`: an order of the lead waits on the dealer credit check;
 * - `quote_ready`: nothing is missing for the lead's quote and none stands (`quoteReadiness()`),
 *   for a person who may make it;
 * - `sizing_missing`: the lead is at Qualified or past it (it needs a quote) and lacks the size
 *   that a quote of its kind of work needs (`sizeGap()`, the same rule's part for the size, so a
 *   lead is never on the list both as ready and as waiting for its size).
 *
 * Rows come most urgent rule first (the order of `RULE_ORDER`: a customer waiting for a call, a
 * quote about to lapse, money held, a quote to make, then a size to work out), within a rule the
 * earliest time first (the longest wait at its stage first for a quote or a size to make), and
 * ties by customer name, then lead, so the list never reshuffles between two reads of the same
 * facts.
 */
export const RULE_ORDER: readonly NextActionRule[] = [
  'callback_due',
  'quote_expiring',
  'order_held',
  'quote_ready',
  'sizing_missing',
];

/** The panel of the workspace each rule opens the lead at. */
export const RULE_PANEL: Record<NextActionRule, ConvertingPanel> = {
  callback_due: 'calls',
  quote_expiring: 'quote',
  order_held: 'order',
  quote_ready: 'quote',
  sizing_missing: 'sizing',
};

/** What the rules read of a lead. */
export type RuleFacts = Pick<
  ConvertingLeadDto,
  'state' | 'needsQuote' | 'nextCall' | 'sizeGap' | 'quote' | 'quoteReady' | 'heldOrder'
>;

type Facts = RuleFacts &
  Pick<ConvertingLeadDto, 'opportunityId' | 'entityId' | 'customerName' | 'stageSince'>;

/** The time a rule is about, as epoch milliseconds, or null for a quote or a size to make. */
export function ruleTime(lead: RuleFacts, rule: NextActionRule): number | null {
  switch (rule) {
    case 'callback_due':
      return lead.nextCall === null ? null : Date.parse(lead.nextCall.dueAt);
    case 'quote_expiring':
      return lead.quote === null ? null : Date.parse(lead.quote.validUntil);
    case 'order_held':
      return lead.heldOrder === null ? null : Date.parse(lead.heldOrder.heldAt);
    case 'quote_ready':
    case 'sizing_missing':
      return null;
  }
}

/** The rules a lead meets at `now`. Only open leads are worked, so any other state meets none. */
export function rulesMet(lead: RuleFacts, now: Date): NextActionRule[] {
  if (lead.state !== 'open') return [];
  const t = now.getTime();
  const met: NextActionRule[] = [];
  const call = ruleTime(lead, 'callback_due');
  if (call !== null && call <= t) met.push('callback_due');
  const lapse = ruleTime(lead, 'quote_expiring');
  if (
    lapse !== null &&
    lead.quote !== null &&
    (lead.quote.state === 'draft' || lead.quote.state === 'sent') &&
    lapse > t &&
    lapse <= t + QUOTE_EXPIRY_NOTICE_MS
  ) {
    met.push('quote_expiring');
  }
  if (lead.heldOrder !== null) met.push('order_held');
  if (lead.quoteReady) met.push('quote_ready');
  if (lead.needsQuote && lead.sizeGap !== null) met.push('sizing_missing');
  return met;
}

/** The converter's list for these leads at `now`. */
export function nextBestActions(leads: readonly Facts[], now: Date): NextActionDto[] {
  const rows = leads.flatMap((lead) =>
    rulesMet(lead, now).map((rule) => {
      const at = ruleTime(lead, rule);
      // A quote or a size to make waits from when the lead reached its stage.
      return { lead, rule, at, since: at ?? Date.parse(lead.stageSince) };
    }),
  );
  rows.sort(
    (a, b) =>
      RULE_ORDER.indexOf(a.rule) - RULE_ORDER.indexOf(b.rule) ||
      a.since - b.since ||
      a.lead.customerName.localeCompare(b.lead.customerName, 'en') ||
      (a.lead.opportunityId < b.lead.opportunityId
        ? -1
        : a.lead.opportunityId > b.lead.opportunityId
          ? 1
          : 0),
  );
  return rows.map(({ lead, rule, at }) => ({
    opportunityId: lead.opportunityId,
    entityId: lead.entityId,
    customerName: lead.customerName,
    rule,
    panel: RULE_PANEL[rule],
    at: at === null ? null : new Date(at).toISOString(),
  }));
}
