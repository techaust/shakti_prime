import { describe, expect, it } from 'vitest';
import en from '../../messages/en.json';
import { homeListHref } from './home-waiting';
import { noticeTitle, type NoticeTitleFacts } from './notice-words';
import { noticeHref } from './notices';

const facts = (some: Partial<NoticeTitleFacts>): NoticeTitleFacts => ({
  type: 'lead_assigned',
  count: null,
  orderWaits: null,
  enquiry: null,
  endedAt: null,
  ...some,
});
const DONE = '2026-12-25T10:00:00.000Z';

describe('the sentence of a notice, as it stands now', () => {
  it('says how many it stands for', () => {
    expect(noticeTitle(facts({ count: 38 }))).toEqual({ key: 'now.leadsGiven', count: 38 });
    expect(noticeTitle(facts({}))).toEqual({ key: 'types.lead_assigned', count: 0 });
    expect(noticeTitle(facts({ type: 'first_call_late', count: 12 }))).toEqual({
      key: 'now.firstCallsLate',
      count: 12,
    });
    // Over, the number is of the past.
    expect(noticeTitle(facts({ type: 'first_call_late', count: 12, endedAt: DONE })).key).toBe(
      'now.firstCallsDone',
    );
  });

  it('names the press an accepted quote still waits for, to whoever may press it', () => {
    const accepted = (orderWaits: NoticeTitleFacts['orderWaits']) =>
      noticeTitle(facts({ type: 'quote_accepted', orderWaits })).key;
    expect(accepted('confirm')).toBe('now.orderNeedsYou');
    expect(accepted('others')).toBe('now.orderToConfirm');
    expect(accepted(null)).toBe('types.quote_accepted');
    expect(en.notifications.now.orderNeedsYou).toContain('Confirm');
  });

  it('says how a passed on enquiry stands, to whoever may give it to somebody', () => {
    const enquiry = (is: NoticeTitleFacts['enquiry']) =>
      noticeTitle(facts({ type: 'enquiry_routed', enquiry: is })).key;
    expect(enquiry('uncalled')).toBe('now.enquiryUncalled');
    expect(enquiry('qualified')).toBe('now.enquiryQualified');
    expect(enquiry(null)).toBe('types.enquiry_routed');
  });

  it('opens the list on Home that the number counts', () => {
    const counted = { entityId: 3, accountId: null, quoteId: null, subjectId: '', count: 5 };
    expect(noticeHref({ ...counted, type: 'first_call_late' })).toBe(
      homeListHref('first_calls_late', { entityId: 3 }),
    );
    expect(noticeHref({ ...counted, type: 'lead_assigned' })).toBe(
      homeListHref('leads_handed_over', { entityId: 3 }),
    );
  });
});
