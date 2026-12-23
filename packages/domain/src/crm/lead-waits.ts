import type { LeadWaitDto } from '@shakti/contracts';
import { rulesMet, ruleTime, type RuleFacts } from './next-best-action';

export interface LeadWaitFacts extends RuleFacts {
  readonly hasOwner: boolean;
  readonly createdAt: Date;
  /** The pipeline's limit for the first call, in minutes; null where the company set none. */
  readonly firstContactMinutes: number | null;
  readonly everCalled: boolean;
}

/**
 * The one thing a lead waits for at `now`, for the band at the top of it, or null when nothing is
 * due or set. A lead nobody has waits for a person before anything else. Then it is the first rule
 * of the converters' list it meets (`rulesMet()`), so the band and the list never disagree; then a
 * call that is set, the first call of a lead still before Qualified, or the customer's answer to a
 * quote that was sent. A lead in Follow up later waits for its next call, a closed one for nothing.
 */
export function leadWaitsFor(lead: LeadWaitFacts, now: Date): LeadWaitDto | null {
  const { nextCall, quote } = lead;
  if (lead.state === 'nurture') {
    const due = nextCall !== null && Date.parse(nextCall.dueAt) <= now.getTime();
    return { kind: due ? 'callback_due' : 'follow_up', at: nextCall?.dueAt ?? null, late: false };
  }
  if (lead.state !== 'open') return null;

  const enquiry = { at: lead.createdAt.toISOString(), late: firstCallLate(lead, now) };
  if (!lead.hasOwner) return { kind: 'owner', ...enquiry };
  const [rule] = rulesMet(lead, now);
  if (rule !== undefined) {
    const at = ruleTime(lead, rule);
    return { kind: rule, at: at === null ? null : new Date(at).toISOString(), late: false };
  }
  if (nextCall !== null) return { kind: 'call_set', at: nextCall.dueAt, late: false };
  if (!lead.everCalled && !lead.needsQuote) return { kind: 'first_call', ...enquiry };
  if (quote?.state === 'sent') return { kind: 'quote_answer', at: quote.validUntil, late: false };
  return null;
}

function firstCallLate(lead: LeadWaitFacts, now: Date): boolean {
  if (lead.everCalled || lead.firstContactMinutes === null) return false;
  return lead.createdAt.getTime() + lead.firstContactMinutes * 60_000 <= now.getTime();
}
