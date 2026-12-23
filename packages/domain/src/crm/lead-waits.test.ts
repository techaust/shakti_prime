import type { NextActionRule } from '@shakti/contracts';
import { describe, expect, it } from 'vitest';
import { leadWaitsFor, type LeadWaitFacts } from './lead-waits';

const NOW = new Date('2030-03-05T10:00:00.000Z');
const HOUR = 3_600_000;
const at = (offsetMs: number) => new Date(NOW.getTime() + offsetMs).toISOString();
const ID = '0199e2e0-0000-7000-8000-00000000cccc';
const quote = (state: 'draft' | 'sent' | 'accepted', validIn: number) => ({
  id: ID,
  quoteNo: 'Q/1',
  state,
  validUntil: at(validIn),
  grandTotal: '1000.00',
});
const held = { id: ID, soNo: 'SO/1', heldAt: at(-HOUR), grandTotal: '5.00' };
const callback = (offset: number) => ({ kind: 'callback' as const, dueAt: at(offset) });

/** A lead somebody has, called before, with nothing set and nothing due. */
const lead = (over: Partial<LeadWaitFacts> = {}): LeadWaitFacts => ({
  state: 'open',
  hasOwner: true,
  createdAt: new Date(NOW.getTime() - 48 * HOUR),
  firstContactMinutes: null,
  everCalled: true,
  needsQuote: false,
  nextCall: null,
  sizeGap: null,
  quote: null,
  quoteReady: false,
  heldOrder: null,
  ...over,
});
const waits = (over: Partial<LeadWaitFacts>) => leadWaitsFor(lead(over), NOW);

describe('leadWaitsFor', () => {
  it('waits for nothing when nothing is due or set', () => {
    expect(waits({})).toBeNull();
  });

  it('waits for a person first, whatever else is due', () => {
    expect(waits({ hasOwner: false, nextCall: callback(-HOUR), heldOrder: held })).toEqual({
      kind: 'owner',
      at: at(-48 * HOUR),
      late: false,
    });
  });

  // Each rule of the converters' list, so that a rule added there is said here too.
  const RULES: Record<NextActionRule, [Partial<LeadWaitFacts>, string | null]> = {
    callback_due: [{ nextCall: callback(-HOUR) }, at(-HOUR)],
    quote_expiring: [{ quote: quote('sent', HOUR) }, at(HOUR)],
    order_held: [{ heldOrder: held }, at(-HOUR)],
    quote_ready: [{ needsQuote: true, quoteReady: true }, null],
    sizing_missing: [{ needsQuote: true, sizeGap: 'size_missing' }, null],
  };
  it.each(Object.entries(RULES))(
    'says what the converters’ list says: %s',
    (kind, [over, time]) => {
      expect(waits(over)).toEqual({ kind, at: time, late: false });
    },
  );

  it('waits for the first call of a new lead, late only where a limit is set and has passed', () => {
    const fresh = { everCalled: false };
    const first = { kind: 'first_call', at: at(-48 * HOUR) };
    expect(waits(fresh)).toEqual({ ...first, late: false });
    expect(waits({ ...fresh, firstContactMinutes: 48 * 60 })).toEqual({ ...first, late: true });
    expect(waits({ ...fresh, firstContactMinutes: 48 * 60 + 1 })).toEqual({
      ...first,
      late: false,
    });
    // Past Qualified without a call: the quote is what it needs, not a first call.
    expect(waits({ ...fresh, needsQuote: true })).toBeNull();
  });

  it('waits for a call that is set, before the answer to a quote', () => {
    const sent = quote('sent', 200 * HOUR);
    expect(waits({ nextCall: callback(3 * HOUR), quote: sent, everCalled: false })).toEqual({
      kind: 'call_set',
      at: at(3 * HOUR),
      late: false,
    });
    expect(waits({ quote: sent })).toEqual({
      kind: 'quote_answer',
      at: at(200 * HOUR),
      late: false,
    });
    expect(waits({ quote: quote('draft', 200 * HOUR) })).toBeNull();
    expect(waits({ quote: quote('accepted', 200 * HOUR) })).toBeNull();
  });

  it('waits in Follow up later for its next call, and says when that is due', () => {
    const nurture = (offset: number) => ({ kind: 'nurture' as const, dueAt: at(offset) });
    expect(waits({ state: 'nurture', nextCall: nurture(HOUR) })).toEqual({
      kind: 'follow_up',
      at: at(HOUR),
      late: false,
    });
    expect(waits({ state: 'nurture', nextCall: nurture(0) })?.kind).toBe('callback_due');
    expect(waits({ state: 'nurture' })).toEqual({ kind: 'follow_up', at: null, late: false });
  });

  it.each(['won', 'lost'] as const)('waits for nothing once it is %s', (state) => {
    expect(waits({ state, hasOwner: false, nextCall: callback(-HOUR) })).toBeNull();
  });
});
