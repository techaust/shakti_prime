import { describe, expect, it } from 'vitest';
import { decideSend, type SendFacts, type SendState } from './send-checks';

const NOW = new Date('2026-11-14T06:00:00.000Z');
const OPEN = new Date(NOW.getTime() + 3_600_000);
const CLOSED = new Date(NOW.getTime() - 3_600_000);
const RULES = {
  marketingHoldShare: 0.8,
  messagesPerThreadHour: 20,
  linkHosts: [],
  companyNumbers: ['+919000000001'],
};

function facts(over: Partial<SendFacts> = {}): SendFacts {
  return {
    kind: 'text',
    status: 'queued',
    sendAttempted: false,
    templateName: null,
    templateParams: [],
    body: 'Your engineer visits tomorrow.',
    windowOpenUntil: OPEN,
    optedOut: false,
    confirmation: false,
    templateCategory: null,
    templateStatus: null,
    sentLastHour: 0,
    numberInUse: true,
    ...over,
  };
}
const template = (over: Partial<SendFacts> = {}) =>
  facts({
    kind: 'template',
    body: null,
    templateName: 'visit_update',
    templateParams: ['28-11-2026'],
    templateCategory: 'utility',
    templateStatus: 'approved',
    ...over,
  });
const budget = (over: Partial<SendState> = {}): SendState => ({
  used: 0,
  limit: 250,
  alreadyCounted: false,
  qualityLow: false,
  visitRefusal: null,
  ...over,
});

describe('decideSend: the messaging worker’s checks, in order (docs/06-api.md §6)', () => {
  it('sends a session message in the window, which is not business-initiated', () => {
    expect(decideSend(facts(), budget(), NOW, RULES)).toEqual({
      kind: 'send',
      businessInitiated: false,
    });
  });

  it('skips a message no longer queued or already handed to Meta, before any other check', () => {
    expect(decideSend(facts({ status: 'sent', optedOut: true }), budget(), NOW, RULES)).toEqual({
      kind: 'skip',
    });
    expect(decideSend(facts({ sendAttempted: true }), budget(), NOW, RULES)).toEqual({
      kind: 'skip',
    });
  });

  it.each(['text', 'template', 'system'])(
    'refuses any message on a number out of use: a %s, before the visit it is about',
    (kind) => {
      const waiting = kind === 'text' ? facts() : template({ kind });
      const now = { ...waiting, numberInUse: false };
      const refused = { kind: 'refuse', refusal: 'number_out_of_use' };
      expect(decideSend(now, budget(), NOW, RULES)).toEqual(refused);
      expect(decideSend(now, budget({ visitRefusal: 'visit_changed' }), NOW, RULES)).toEqual(
        refused,
      );
      // Never one already handed to WhatsApp, and a STOP is said first.
      expect(decideSend({ ...now, sendAttempted: true }, budget(), NOW, RULES)).toEqual({
        kind: 'skip',
      });
      expect(decideSend({ ...now, optedOut: true }, budget(), NOW, RULES)).toEqual({
        kind: 'refuse',
        refusal: 'opted_out',
      });
    },
  );

  it('refuses an opted-out number first, but sends the one confirmation of its STOP', () => {
    const all = facts({
      optedOut: true,
      windowOpenUntil: CLOSED,
      body: 'https://bit.ly/x',
      sentLastHour: 99,
    });
    expect(decideSend(all, budget({ used: 999 }), NOW, RULES)).toEqual({
      kind: 'refuse',
      refusal: 'opted_out',
    });
    expect(
      decideSend(
        template({ kind: 'system', optedOut: true, confirmation: true }),
        budget(),
        NOW,
        RULES,
      ),
    ).toMatchObject({ kind: 'send' });
    // A template that is not the confirmation stays refused.
    expect(decideSend(template({ optedOut: true }), budget(), NOW, RULES)).toEqual({
      kind: 'refuse',
      refusal: 'opted_out',
    });
  });

  it.each([
    ['has changed', 'visit_changed'],
    ['had its time come', 'visit_time_passed'],
  ] as const)('then refuses a message about a visit that %s, whatever else holds it', (_, why) => {
    const changed = budget({ visitRefusal: why, qualityLow: true, used: 999 });
    expect(decideSend(template({ templateStatus: 'paused' }), changed, NOW, RULES)).toEqual({
      kind: 'refuse',
      refusal: why,
    });
    expect(decideSend(template({ optedOut: true }), changed, NOW, RULES)).toMatchObject({
      refusal: 'opted_out',
    });
    expect(decideSend(template({ sendAttempted: true }), changed, NOW, RULES)).toEqual({
      kind: 'skip',
    });
  });

  it('then refuses free text outside the window, and an unapproved template', () => {
    expect(
      decideSend(
        facts({ windowOpenUntil: CLOSED, body: 'https://bit.ly/x' }),
        budget(),
        NOW,
        RULES,
      ),
    ).toEqual({ kind: 'refuse', refusal: 'window_closed' });
    expect(decideSend(facts({ windowOpenUntil: null }), budget(), NOW, RULES)).toEqual({
      kind: 'refuse',
      refusal: 'window_closed',
    });
    for (const status of ['pending', 'rejected', 'paused', null]) {
      expect(
        decideSend(
          template({ templateStatus: status, windowOpenUntil: CLOSED }),
          budget({ used: 999 }),
          NOW,
          RULES,
        ),
      ).toEqual({ kind: 'refuse', refusal: 'template_not_approved' });
    }
  });

  it('then counts a business-initiated template against the budget: marketing waits at 80%, others stop at the limit', () => {
    const outside = { windowOpenUntil: CLOSED };
    expect(decideSend(template(outside), budget({ used: 199 }), NOW, RULES)).toEqual({
      kind: 'send',
      businessInitiated: true,
    });
    expect(
      decideSend(
        template({ ...outside, templateCategory: 'marketing' }),
        budget({ used: 200 }),
        NOW,
        RULES,
      ),
    ).toEqual({ kind: 'wait', until: 'marketing_held' });
    expect(decideSend(template(outside), budget({ used: 250 }), NOW, RULES)).toEqual({
      kind: 'refuse',
      refusal: 'tier_budget_reached',
    });
    // A customer already counted opens no new chat; a template in the window counts nothing.
    expect(
      decideSend(template(outside), budget({ used: 250, alreadyCounted: true }), NOW, RULES),
    ).toMatchObject({ kind: 'send' });
    expect(decideSend(template(), budget({ used: 250 }), NOW, RULES)).toEqual({
      kind: 'send',
      businessInitiated: false,
    });
  });

  it('then runs the output filter over the text or the template values', () => {
    expect(
      decideSend(facts({ body: 'Call 98123 45678', sentLastHour: 99 }), budget(), NOW, RULES),
    ).toEqual({
      kind: 'refuse',
      refusal: 'output_filter',
    });
    expect(
      decideSend(template({ templateParams: ['www.cheap-pumps.com'] }), budget(), NOW, RULES),
    ).toEqual({ kind: 'refuse', refusal: 'output_filter' });
  });

  it('last, holds a thread at 20 messages an hour, to be tried again', () => {
    expect(decideSend(facts({ sentLastHour: 19 }), budget(), NOW, RULES)).toMatchObject({
      kind: 'send',
    });
    expect(decideSend(facts({ sentLastHour: 20 }), budget(), NOW, RULES)).toEqual({
      kind: 'wait',
      until: 'rate_limited',
    });
  });

  it('holds a company’s marketing while its number is rated Low, and nothing else', () => {
    const low = budget({ qualityLow: true });
    const held = { kind: 'wait', until: 'quality_held' };
    const offer = { templateCategory: 'marketing' };
    // Whatever the window, and before the share of the limit is looked at.
    expect(decideSend(template(offer), low, NOW, RULES)).toEqual(held);
    const closed = { ...offer, windowOpenUntil: CLOSED };
    expect(decideSend(template(closed), low, NOW, RULES)).toEqual(held);
    expect(decideSend(template(closed), { ...low, used: 999 }, NOW, RULES)).toEqual(held);
    expect(decideSend(template(closed), budget(), NOW, RULES)).toMatchObject({ kind: 'send' });
    // A reply, a service message, and the confirmation of a STOP go on.
    expect(decideSend(facts(), low, NOW, RULES)).toMatchObject({ kind: 'send' });
    expect(decideSend(template({ windowOpenUntil: CLOSED }), low, NOW, RULES)).toMatchObject({
      kind: 'send',
    });
    expect(
      decideSend(
        template({ ...offer, kind: 'system', optedOut: true, confirmation: true }),
        low,
        NOW,
        RULES,
      ),
    ).toMatchObject({ kind: 'send' });
  });

  it('never lets a rating stand in for consent: an offer to a number that opted out is refused', () => {
    for (const qualityLow of [true, false]) {
      expect(
        decideSend(
          template({ templateCategory: 'marketing', optedOut: true }),
          budget({ qualityLow }),
          NOW,
          RULES,
        ),
      ).toEqual({ kind: 'refuse', refusal: 'opted_out' });
    }
  });
});
