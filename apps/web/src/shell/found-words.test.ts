import type { RecordSearchDto } from '@shakti/contracts';
import { createTranslator } from 'next-intl';
import { describe, expect, it } from 'vitest';
import messages from '../../messages/en.json';
import { foundWords } from './found-words';

const id = (n: number) => `01990000-0000-7000-8000-${String(n).padStart(12, '0')}`;
const NOTHING: RecordSearchDto = {
  customers: [],
  quotes: [],
  orders: [],
  projects: [],
  dispatches: [],
  purchaseOrders: [],
  vendors: [],
  serials: [],
  people: [],
  staff: [],
};
const t = createTranslator({ locale: 'en', messages, namespace: 'paletteFound' });
const words = (found: Partial<RecordSearchDto>) =>
  Object.values(foundWords('x', { ...NOTHING, ...found }, t));

describe('what the search box says of a record found', () => {
  it('a customer or a dealer, with their village when it is known', () => {
    const customer = { id: id(1), entityId: 1, name: 'Ramesh Kale', type: 'farm' as const };
    expect(words({ customers: [{ ...customer, village: 'Chomu' }] })).toEqual([
      { label: 'Ramesh Kale', hint: 'Customer in Chomu' },
    ]);
    expect(words({ customers: [{ ...customer, type: 'dealer', village: null }] })).toEqual([
      { label: 'Ramesh Kale', hint: 'Dealer' },
    ]);
  });

  it('a dispatch by its number, with its challan and customer when it has them', () => {
    const dispatch = { id: id(2), entityId: 1, dispatchNo: 14, state: 'ready' as const };
    const hint = (challanNo: string | null, customerName: string | null) =>
      words({ dispatches: [{ ...dispatch, challanNo, customerName }] })[0];
    expect(hint('SS/DC/14', 'Ramesh Kale')).toEqual({
      label: 'Dispatch 14',
      hint: 'SS/DC/14 for Ramesh Kale',
    });
    expect(hint('SS/DC/14', null)?.hint).toBe('SS/DC/14 between hubs');
    expect(hint(null, 'Ramesh Kale')?.hint).toBe('For Ramesh Kale');
    expect(hint(null, null)?.hint).toBe('Between hubs');
  });

  it('a vendor with the city, a project with its customer, a team member and one of the staff', () => {
    expect(
      words({
        vendors: [{ id: id(3), name: 'Jaipur Pumps', city: 'Jaipur' }],
        people: [{ id: id(4), displayName: 'Neha Saini', email: 'neha@shakti.test' }],
        staff: [
          { id: id(5), entityId: 1, name: 'Neha Saini', office: 'Jaipur office' },
          { id: id(6), entityId: 1, name: 'Mohan Saini', office: null },
        ],
      }),
    ).toEqual([
      { label: 'Jaipur Pumps', hint: 'Vendor in Jaipur' },
      { label: 'Neha Saini', hint: 'Team member' },
      { label: 'Neha Saini', hint: 'Staff, Jaipur office' },
      { label: 'Mohan Saini', hint: 'Staff' },
    ]);
  });
});
