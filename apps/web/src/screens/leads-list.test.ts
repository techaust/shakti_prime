import { LEAD_VIEWS, type LeadWaitDto } from '@shakti/contracts';
import { describe, expect, it } from 'vitest';
import { leadsAddress, leadsHref, waitTone } from './leads-list';

const PERSON = '01990000-0000-7000-8000-00000000F001';

describe('the address of the leads list', () => {
  it('holds a view, a search and each filter', () => {
    expect(
      leadsAddress({
        view: 'unowned',
        q: ' Bagru ',
        with: PERSON,
        stage: 'qualified',
        work: 'farmer_pumps',
        source: PERSON,
        campaign: 'Rabi 2026',
      }),
    ).toEqual({
      view: 'unowned',
      filters: {
        q: 'Bagru',
        ownerId: PERSON.toLowerCase(),
        stageKey: 'qualified',
        segment: 'farmer_pumps',
        sourceId: PERSON.toLowerCase(),
        campaign: 'Rabi 2026',
      },
    });
    for (const view of LEAD_VIEWS) expect(leadsAddress({ view }).view).toBe(view);
  });

  it('is read as if what it cannot hold were not there', () => {
    expect(
      leadsAddress({
        view: 'all of them',
        q: 'B',
        with: 'me',
        stage: 'x'.repeat(65),
        work: ['', 'farmer_pumps'],
        source: '7',
        campaign: ' ',
      }),
    ).toEqual({ view: undefined, filters: {} });
  });

  it('is written in one order, keeping what is not changed', () => {
    const query = { q: 'Bagru', view: 'open', stage: 'new', company: '2' };
    expect(leadsHref(query, { view: 'closed' })).toBe('/leads?view=closed&q=Bagru&stage=new');
    expect(leadsHref(query, { q: '', stage: '', view: '' })).toBe('/leads');
  });
});

describe('the colour of a wait', () => {
  const wait = (kind: LeadWaitDto['kind'], late = false): LeadWaitDto => ({ kind, at: null, late });

  it('is red for a lead nobody has, and for the reader’s own late calls', () => {
    expect(waitTone(wait('owner'), false)).toBe('danger');
    expect(waitTone(wait('callback_due'), true)).toBe('danger');
    expect(waitTone(wait('first_call', true), true)).toBe('danger');
  });

  it('is amber for a late call in a team’s list, and quiet for one that is not late', () => {
    expect(waitTone(wait('callback_due'), false)).toBe('warning');
    expect(waitTone(wait('first_call', true), false)).toBe('warning');
    expect(waitTone(wait('first_call'), true)).toBe('neutral');
    expect(waitTone(null, true)).toBe('neutral');
  });
});
