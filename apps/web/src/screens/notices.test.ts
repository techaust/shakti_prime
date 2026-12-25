import { describe, expect, it } from 'vitest';
import { BELL_POLL_MS } from './bell';
import { noticeHref } from './notices';

const account = '0199a0c4-7a10-7c3e-8f21-3b5d6e7f8a10';
const quote = '0199a0c4-7a10-7c3e-8f21-3b5d6e7f8a11';
const subject = '0199a0c4-7a10-7c3e-8f21-3b5d6e7f8a12';

describe('where a notice takes its person (docs/03-roadmap-appendix/phase1.md §8.1)', () => {
  it('opens the screen each kind of notice is acted on', () => {
    expect(
      noticeHref({
        type: 'call_due',
        entityId: 2,
        accountId: account,
        quoteId: null,
        subjectId: subject,
      }),
    ).toBe('/calling');
    expect(
      noticeHref({
        type: 'quote_expiring',
        entityId: 2,
        accountId: account,
        quoteId: quote,
        subjectId: subject,
      }),
    ).toBe(`/quotes/2/${quote}`);
    expect(
      noticeHref({
        type: 'enquiry_routed',
        entityId: 2,
        accountId: account,
        quoteId: null,
        subjectId: subject,
      }),
    ).toBe('/inbox');
    // AU1: Admin › Agents at the company whose agent went back to asking for approval.
    expect(
      noticeHref({
        type: 'agent_demoted',
        entityId: 3,
        accountId: null,
        quoteId: null,
        subjectId: subject,
      }),
    ).toBe('/admin/agents?company=3');
    expect(
      noticeHref({
        type: 'order_credit_held',
        entityId: 2,
        accountId: account,
        quoteId: null,
        subjectId: subject,
      }),
    ).toBe(`/orders/2/${subject}`);
    // fu-phone-empty: the register of incidents of the notice's company, for the lost phone.
    expect(
      noticeHref({
        type: 'phone_being_emptied',
        entityId: 3,
        accountId: null,
        quoteId: null,
        subjectId: subject,
      }),
    ).toBe(`/admin/privacy/incidents?company=3&phone=${subject}`);
    // A person who left and can still sign in, on their page, or the list to who may not read them.
    const left = {
      type: 'left_can_sign_in' as const,
      entityId: 2,
      accountId: null,
      quoteId: null,
      subjectId: subject,
    };
    expect(noticeHref({ ...left, left: { userId: account } })).toBe(`/admin/users/${account}`);
    expect(noticeHref({ ...left, left: null })).toBe('/admin/users');
    // J1: a project kept for its cancelled order opens the project.
    expect(
      noticeHref({
        type: 'project_order_cancelled',
        entityId: 2,
        accountId: account,
        quoteId: null,
        subjectId: subject,
      }),
    ).toBe(`/projects/2/${subject}`);
    // A quote accepted, or Accept pressed on WhatsApp after it lapsed (phase2.md §7.1).
    for (const type of [
      'quote_accepted',
      'whatsapp_quote_expired',
      'whatsapp_quote_not_sent',
    ] as const) {
      expect(
        noticeHref({ type, entityId: 2, accountId: account, quoteId: quote, subjectId: quote }),
      ).toBe(`/quotes/2/${quote}`);
    }
    const toCustomer = ['lead_assigned', 'duplicate_found', 'first_call_late'] as const;
    for (const type of toCustomer) {
      expect(
        noticeHref({ type, entityId: 3, accountId: account, quoteId: null, subjectId: subject }),
      ).toBe(`/customers/${account}?company=3`);
    }
  });

  it('takes an erasure that can be finished to its case', () => {
    expect(
      noticeHref({
        type: 'erasure_ready',
        entityId: 2,
        accountId: null,
        quoteId: null,
        subjectId: subject,
      }),
    ).toBe(`/admin/privacy/${subject}?company=2`);
  });

  it('falls back to a screen everyone has when the record is not named', () => {
    expect(
      noticeHref({
        type: 'lead_assigned',
        entityId: 1,
        accountId: null,
        quoteId: null,
        subjectId: subject,
      }),
    ).toBe('/home');
    expect(
      noticeHref({
        type: 'quote_expiring',
        entityId: 1,
        accountId: null,
        quoteId: null,
        subjectId: subject,
      }),
    ).toBe('/quotes');
  });

  it('asks for the count every 15 seconds (DECISIONS 29-09-2026)', () => {
    expect(BELL_POLL_MS).toBe(15_000);
  });
});
