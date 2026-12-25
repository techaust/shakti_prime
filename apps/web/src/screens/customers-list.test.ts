import type { CustomerWorkDto } from '@shakti/contracts';
import { describe, expect, it } from 'vitest';
import { customersAddress, customersHref, workTone } from './customers-list';

const PERSON = '01990000-0000-7000-8000-00000000F001';
const id = (n: number) => `01990000-0000-7000-8000-${n.toString(16).padStart(12, '0')}`;

describe('the address of the customers list', () => {
  it('holds a view, a search and each filter', () => {
    expect(customersAddress({ view: 'all', q: ' Bagru ', with: PERSON, kind: 'farm' })).toEqual({
      view: 'all',
      filters: { q: 'Bagru', ownerId: PERSON.toLowerCase(), type: 'farm' },
    });
  });

  it('is read as if what it cannot hold were not there', () => {
    expect(customersAddress({ view: 'mine', q: 'Ba', with: 'me', kind: 'friend' })).toEqual({
      view: undefined,
      filters: {},
    });
    // Two values of one name are its first.
    expect(customersAddress({ kind: ['farm', 'dealer'] }).filters).toEqual({ type: 'farm' });
  });

  it('asks the dealers for no other kind', () => {
    expect(customersAddress({ view: 'dealers', kind: 'farm' }).filters).toEqual({});
  });

  it('keeps the filters from one view to the next, but where the next has none', () => {
    const query = { view: 'all', q: 'Bagru', kind: 'farm', page: '4' };
    expect(customersHref(query, { view: 'with_work' })).toBe(
      '/customers?view=with_work&q=Bagru&kind=farm',
    );
    expect(customersHref(query, { view: 'dealers' })).toBe('/customers?view=dealers&q=Bagru');
    expect(customersHref(query, { view: 'may_be_same' })).toBe('/customers?view=may_be_same');
    expect(customersHref({}, {})).toBe('/customers');
  });
});

describe('the colour of what is open', () => {
  const order = (state: string, creditHeld = false) =>
    ({ kind: 'order', id: id(1), soNo: 'SO/1', state, creditHeld }) as CustomerWorkDto;

  it('is red for an order held for credit, whatever its state', () => {
    expect(workTone(order('confirmed', true))).toBe('danger');
    expect(workTone(order('draft'))).toBe('warning');
    expect(workTone(order('confirmed'))).toBe('info');
  });

  it('is quiet for a project under way', () => {
    const project = (state: string) =>
      ({ kind: 'project', id: id(2), projectNo: 'PRJ/1', state }) as CustomerWorkDto;
    expect(workTone(project('active'))).toBe('neutral');
    expect(workTone(project('on_hold'))).toBe('warning');
  });
});
