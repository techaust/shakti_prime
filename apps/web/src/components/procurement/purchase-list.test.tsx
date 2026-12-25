import type { PurchaseWorkRowDto } from '@shakti/contracts';
import { createTranslator, NextIntlClientProvider } from 'next-intl';
import { renderToStaticMarkup } from 'react-dom/server';
import { describe, expect, it, vi } from 'vitest';
import en from '../../../messages/en.json';
import type { PurchaseTab } from '../../screens/buying-list';
import { PurchaseList, type PurchaseRights, type PurchaseWorth } from './purchase-list';

// The server's translator reads the request's catalogue; here it is the English one.
vi.mock('next-intl/server', () => ({
  getTranslations: (namespace: string) =>
    Promise.resolve(
      createTranslator({ locale: 'en', messages: en, namespace: namespace as 'buying.work' }),
    ),
}));

const ID = '01990000-0000-7000-8000-00000000d001';
const row = (over: Partial<PurchaseWorkRowDto> = {}): PurchaseWorkRowDto => ({
  id: ID,
  entityId: 1,
  poNo: 'SS/PO/1',
  vendorId: '01990000-0000-7000-8000-00000000d002',
  vendorName: 'Marudhar Pumps',
  vendorArchived: false,
  hubId: '01990000-0000-7000-8000-00000000d003',
  hubName: 'Main godown',
  state: 'draft',
  source: 'manual',
  waitsFor: 'approval',
  expectedAt: '2030-03-10',
  overdue: false,
  daysLate: null,
  firstItem: 'Pump 5 HP',
  moreItems: 2,
  personName: 'Bhanwar Lal',
  createdAt: '2030-03-01T06:00:00.000Z',
  approvedAt: null,
  sentAt: null,
  lastReceipt: null,
  ...over,
});
const late = row({ state: 'sent', waitsFor: 'late', overdue: true, daysLate: 9 });
const toSend = row({
  state: 'approved',
  waitsFor: 'send',
  approvedAt: '2030-03-02T06:00:00.000Z',
});

const ALL: PurchaseRights = { writes: true, approves: true, receives: true };
const NONE: PurchaseRights = { writes: false, approves: false, receives: false };
const totals = {
  taxable: '100.00',
  cgst: '9.00',
  sgst: '9.00',
  igst: '0.00',
  roundOff: '0.00',
  grandTotal: '264320.00',
};
const worth = (over: Partial<PurchaseWorth> = {}) =>
  new Map([[ID, { totals, approvalHolds: [], ...over } as PurchaseWorth]]);

async function listed(
  one: PurchaseWorkRowDto,
  rights: PurchaseRights,
  {
    tab = 'attention',
    of,
    companies,
  }: {
    tab?: PurchaseTab;
    of?: ReadonlyMap<string, PurchaseWorth>;
    companies?: Record<number, string>;
  } = {},
): Promise<string> {
  const list = await PurchaseList({
    rows: [one],
    tab,
    rightsOf: () => rights,
    companies,
    worth: of,
  });
  return renderToStaticMarkup(
    <NextIntlClientProvider locale="en" messages={en} timeZone="Asia/Kolkata">
      {list}
    </NextIntlClientProvider>,
  );
}

describe('a row of Purchase orders', () => {
  it('names the vendor first, with the number under it, its first item and what follows', async () => {
    const html = await listed(row(), NONE);
    expect(html).toContain(`href="/procurement/orders/${ID}"`);
    expect(html.indexOf('Marudhar Pumps')).toBeLessThan(html.indexOf('SS/PO/1'));
    expect(html).toContain('Pump 5 HP');
    expect(html).toContain('and 2 more');
    expect(html).toContain('10-03-2030');
  });

  it('names its company only while the list covers several', async () => {
    expect(await listed(row(), NONE, { companies: { 1: 'Shakti Supreme' } })).toContain(
      'SS/PO/1, Shakti Supreme',
    );
    expect(await listed(row(), NONE)).not.toContain('Shakti Supreme');
  });

  it('says how late the goods are and whom to call, and receives them', async () => {
    const html = await listed(late, ALL);
    expect(html).toContain('9 days late');
    expect(html).toContain('Call Bhanwar Lal');
    expect(html).toContain(`href="/procurement/orders/${ID}/receive"`);
    expect(await listed({ ...late, personName: null }, ALL)).toContain('Ask the vendor');
  });

  it('offers Review to whoever may approve it now, and to nobody else', async () => {
    expect(await listed(row(), ALL, { of: worth() })).toContain('Review: SS/PO/1, Marudhar Pumps');
    expect(await listed(row(), { ...ALL, approves: false }, { of: worth() })).not.toContain(
      'Review',
    );
    const own = await listed(row(), ALL, { of: worth({ approvalHolds: ['po_self_approval'] }) });
    expect(own).not.toContain('Review');
    expect(own).toContain('You drafted it');
  });

  it('says that a draft’s vendor is archived, and offers neither Review nor Add rates', async () => {
    for (const missing of [false, true]) {
      const of = worth({
        ...(missing ? { totals: null } : {}),
        approvalHolds: ['purchase_order_vendor_inactive'],
      });
      const html = await listed(row({ vendorArchived: true }), ALL, { of });
      expect(html).toContain('Vendor archived');
      expect(html).not.toContain('Review');
      expect(html).not.toContain('Add rates');
    }
  });

  it('asks for rates only of whoever reads them, and only where one is missing', async () => {
    const without = worth({ totals: null, approvalHolds: ['po_lines_incomplete'] });
    const html = await listed(row(), ALL, { of: without });
    expect(html).toContain('Rates missing');
    expect(html).toContain('Add rates');
    expect(await listed(row(), { ...ALL, writes: false }, { of: without })).not.toContain(
      'Add rates',
    );
  });

  it('has not a word of rates, totals or what is not shown for whoever reads no rate', async () => {
    for (const one of [row(), row({ waitsFor: 'reorder' }), late, toSend]) {
      const words = (await listed(one, { ...ALL, approves: false })).replaceAll(/<[^>]*>/g, ' ');
      expect(words).not.toMatch(/rate|total|GST|₹|hidden/i);
    }
    expect(await listed(late, ALL, { of: worth() })).toContain('₹2,64,320.00');
  });

  it('sends an approved order with its question already open', async () => {
    const html = await listed(toSend, ALL);
    expect(html).toContain('Approved on 02-03-2030');
    expect(html).toContain(`href="/procurement/orders/${ID}?ask=send"`);
    expect(await listed(toSend, { ...ALL, writes: false })).not.toContain('?ask=send');
  });

  it('has no button for whoever does nothing here', async () => {
    for (const one of [row(), late, toSend]) {
      expect(await listed(one, NONE)).not.toContain('What you can do');
    }
  });

  it('says what came in on Received, with the vendor’s invoice', async () => {
    const lastReceipt = {
      grnNo: 'SS/GRN/7',
      receivedAt: '2030-03-09T06:00:00.000Z',
      vendorInvoiceNo: 'INV 88',
    };
    const html = await listed(row({ state: 'received', waitsFor: null, lastReceipt }), ALL, {
      tab: 'received',
    });
    expect(html).toContain('Receipt SS/GRN/7');
    expect(html).toContain('INV 88');
    expect(html).toContain('09-03-2030');
    const cancelled = await listed(row({ state: 'cancelled', waitsFor: null }), ALL, {
      tab: 'received',
    });
    expect(cancelled).toContain('Cancelled');
    expect(cancelled).toContain('Nothing came in');
  });
});
