// The delivery challan's structure (D2, docs/03-roadmap-appendix/phase3.md §8.1), without Chromium:
// the lines with quantities, HSN, serials and their value with GST; a kit as the order's one kit
// line with its value and its components under it with no value; a transfer with no value at all.
import type { ChallanForPrint } from '@shakti/contracts';
import { describe, expect, it } from 'vitest';
import type { CompanyPrint } from './company';
import { renderChallan } from './challan-template';

const ID = '01a21e74-1abf-762f-8c91-ae74e2aa2280';

const company: CompanyPrint = {
  legalName: 'Shakti Supreme Private Limited',
  brandName: 'Shakti Supreme',
  addressLines: ['Plot 4, Industrial Area', 'Jaipur 302013'],
  gstin: '08AAACS1234A1Z5',
  phone: '+91 98123 45678',
  email: null,
  website: null,
  logo: null,
  letterhead: null,
  bank: null,
};

const delivery: ChallanForPrint = {
  id: ID,
  entityId: 1,
  challanNo: 'SS/DC/2026-27/0003',
  createdAt: '2026-11-29T06:00:00.000Z',
  dispatchId: ID,
  dispatchNo: 12,
  kind: 'delivery',
  state: 'ready',
  vehicleNo: 'RJ14AB1234',
  driverName: 'Test driver',
  consignmentValue: '67200.00',
  fromHub: { code: 'JPR', name: 'Jaipur hub', address: 'Plot 9, Sitapura', pin: '302022' },
  toHub: null,
  soNo: 'SS/SO/2026-27/0041',
  placeOfSupplyState: '08',
  customerName: 'Test farm',
  customerGstin: null,
  site: { address: null, village: 'Bassi', tehsil: null, district: 'Jaipur', pin: '303301' },
  ewayBillNo: '281234567890',
  packages: 2,
  lines: [
    {
      sku: 'PUMP-5HP',
      description: 'Submersible pump 5 HP',
      hsn: '8413',
      unit: 'nos',
      kit: false,
      qty: '1.000',
      value: '20000.00',
      serials: ['SP-0001'],
      components: [],
    },
    {
      sku: 'KIT-3KW',
      description: 'Rooftop kit 3 kW',
      hsn: '8541',
      unit: 'set',
      kit: true,
      qty: '1',
      value: '47200.00',
      serials: [],
      components: [
        {
          sku: 'PANEL-540',
          description: 'Solar panel 540 W',
          unit: 'nos',
          qty: '6.000',
          serials: [],
        },
        {
          sku: 'INV-3KW',
          description: 'Inverter 3 kW',
          unit: 'nos',
          qty: '1.000',
          serials: ['IN-9'],
        },
      ],
    },
  ],
};

/** The page's words in reading order. */
const words = (html: string) =>
  html
    .replace(/<style>[\s\S]*?<\/style>/g, '')
    .replace(/<[^>]+>/g, ' ')
    .replace(/\s+/g, ' ');

describe('the delivery challan', () => {
  it('names the hub a delivery left from, with its address, and where it goes', () => {
    const page = words(renderChallan(delivery, company, '2026-11-29').html);
    expect(page).toContain('Sent from Jaipur hub Plot 9, Sitapura, 302022 JPR');
    expect(page).toContain('Deliver to Test farm Bassi Jaipur, 303301');
  });

  it('names the hub of a collection as the place, and the customer as who collects', () => {
    const page = words(
      renderChallan({ ...delivery, kind: 'collect', site: null }, company, '2026-11-29').html,
    );
    expect(page).toContain('Collected at Jaipur hub Plot 9, Sitapura, 302022 JPR');
    expect(page).toContain('Collected by Test farm');
    expect(page).not.toContain('Deliver to');
  });

  it('calls only a transfer a stock transfer, whatever value it holds', () => {
    const page = words(
      renderChallan({ ...delivery, consignmentValue: null }, company, '2026-11-29').html,
    );
    expect(page).not.toContain('Stock moved between');
    expect(page).not.toContain('Total value with GST');
  });

  it('prints each line with its value, a kit once with its value and its parts without one', () => {
    const { html } = renderChallan(delivery, company, '2026-11-29');
    expect(html).toContain('Delivery challan');
    expect(html).toContain('SS/DC/2026-27/0003');
    expect(html).toContain('SS/SO/2026-27/0041');
    expect(html).toContain('RJ14AB1234');
    expect(html).toContain('Phone: +91 98123 45678');
    expect(html).toContain('281234567890');
    expect(html).toContain('Serial numbers: SP-0001');
    expect(html).toContain('20,000.00');
    expect(html).toContain('47,200.00');
    expect(html).toContain('₹67,200.00');
    // The kit's parts, under it, with their quantities and serials and an empty value cell.
    expect(html).toContain('Part of this kit');
    expect(html).toContain('Serial numbers: IN-9');
    const parts = [...html.matchAll(/<tr class="part">([\s\S]*?)<\/tr>/g)].map((m) => m[1] ?? '');
    expect(parts).toHaveLength(2);
    for (const part of parts) expect(part).not.toMatch(/\d,?\d{3}\.\d{2}/);
  });

  it('prints a transfer between hubs with the two hubs and no value', () => {
    const transfer: ChallanForPrint = {
      ...delivery,
      kind: 'transfer',
      soNo: null,
      customerName: null,
      site: null,
      placeOfSupplyState: null,
      consignmentValue: null,
      toHub: { code: 'KTA', name: 'Kota factory', address: 'Road No. 5, Kota', pin: null },
      lines: delivery.lines.map((l) => ({ ...l, value: null, kit: false, components: [] })),
    };
    const { html } = renderChallan(transfer, company, '2026-11-29');
    expect(html).toContain('Delivery challan for stock transfer');
    expect(words(html)).toContain('Sent from Jaipur hub Plot 9, Sitapura, 302022 JPR');
    expect(words(html)).toContain('Sent to Kota factory Road No. 5, Kota KTA');
    expect(html).toContain('Not a sale');
    expect(html).not.toContain('Value with GST');
    expect(html).not.toMatch(/₹/);
  });
});
