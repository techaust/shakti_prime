// The delivery challan's structure (D2, docs/03-roadmap-appendix/phase3.md §8.1), without Chromium:
// the lines with quantities, HSN, serials and their value with GST; a kit as the order's one kit
// line with its value and its components under it, each at its own; a part of a kit without values;
// a transfer with no value at all.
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
  cancelledAt: null,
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
      partOfValue: null,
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
      partOfValue: null,
      serials: [],
      components: [
        {
          sku: 'PANEL-540',
          description: 'Solar panel 540 W',
          unit: 'nos',
          qty: '6.000',
          value: '30100.00',
          serials: [],
        },
        {
          sku: 'INV-3KW',
          description: 'Inverter 3 kW',
          unit: 'nos',
          qty: '1.000',
          value: '17100.00',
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
    expect(page).toContain('Leaves from Jaipur hub (JPR) Plot 9, Sitapura, 302022');
    expect(page).toContain('Deliver to Test farm Bassi Jaipur, 303301');
  });

  it('ties each PIN code to the word before it, so that none stands on a line alone', () => {
    const { html } = renderChallan(delivery, company, '2026-11-29');
    expect(html).toContain('Sitapura,\u00a0302022');
    expect(html).toContain('Jaipur,\u00a0303301');
  });

  it('names the hub of a collection as the place, and the customer as who collects', () => {
    const page = words(
      renderChallan({ ...delivery, kind: 'collect', site: null }, company, '2026-11-29').html,
    );
    expect(page).toContain('Collected from Jaipur hub (JPR) Plot 9, Sitapura, 302022');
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

  it('prints each line with its value, a kit with its value and each of its parts with its own', () => {
    const { html } = renderChallan(delivery, company, '2026-11-29');
    expect(html).toContain('Delivery challan');
    expect(html).toContain('SS/DC/2026-27/0003');
    expect(html).toContain('SS/SO/2026-27/0041');
    expect(html).toContain('RJ14AB1234');
    expect(html).toContain('Phone: +91 98123 45678');
    expect(html).toContain('281234567890');
    expect(words(html)).toContain('Serial numbers: SP-0001');
    expect(html).toContain('20,000.00');
    expect(html).toContain('47,200.00');
    expect(html).toContain('₹67,200.00');
    // The kit's parts, in the kit's own line, with their quantities, values and serials.
    const parts = /<ul class="parts">([\s\S]*?)<\/ul>/.exec(html)?.[1] ?? '';
    expect(words(html)).toContain('In this kit:');
    expect(words(parts)).toContain('Solar panel 540 W, PANEL-540 6 nos, ₹30,100.00');
    expect(words(parts)).toContain('Inverter 3 kW, INV-3KW 1 nos, ₹17,100.00 Serial numbers: IN-9');
  });

  it('says that a kit goes in part, and never counts what is not there', () => {
    const [pump, kit] = delivery.lines;
    if (pump === undefined || kit === undefined) throw new Error('no lines');
    const inverter = kit.components.slice(1);
    const page = (line: ChallanForPrint['lines'][number], total: string) =>
      words(
        renderChallan(
          { ...delivery, lines: [pump, line], consignmentValue: total },
          company,
          '2026-11-29',
        ).html,
      );
    const priced = page({ ...kit, qty: '0', value: '17100.00', components: inverter }, '37100.00');
    expect(priced).toContain('In part');
    expect(priced).toContain('INV-3KW 1 nos, ₹17,100.00');
    expect(priced).toContain('Total value with GST ₹37,100.00');
    expect(priced).not.toContain('Part of a kit');
    // One part of the kit had no price: the paper names the kit's worth, and adds up nothing.
    const unpriced = page(
      {
        ...kit,
        qty: '0',
        value: null,
        partOfValue: '47200.00',
        components: inverter.map((part) => ({ ...part, value: null })),
      },
      '67200.00',
    );
    expect(unpriced).toContain('Part of a kit worth ₹47,200.00 with GST');
    expect(unpriced).toContain('INV-3KW 1 nos Serial numbers: IN-9');
    expect(unpriced).not.toContain('Total value with GST');
    expect(unpriced).not.toContain('67,200.00');
  });

  it('prints a line to write on for each thing that is not recorded yet, and no line when all are', () => {
    const blanks = (html: string) => html.split('class="write"').length - 1;
    expect(blanks(renderChallan(delivery, company, '2026-11-29').html)).toBe(0);
    const open = { ...delivery, vehicleNo: null, driverName: null, ewayBillNo: null, packages: 0 };
    const { html } = renderChallan(open, company, '2026-11-29');
    expect(blanks(html)).toBe(4);
    for (const label of ['Vehicle', 'Driver', 'E-way bill', 'Packages']) {
      expect(words(html)).toContain(label);
    }
  });

  it('has room for who hands over and who receives, naming only a driver who is recorded', () => {
    const signs = (data: ChallanForPrint) =>
      words(
        /<section class="signs[\s\S]*?<\/section>/.exec(
          renderChallan(data, company, '2026-11-29').html,
        )?.[0] ?? '',
      ).trim();
    const received =
      'Received by All came in good condition, except what is written below. Name Date and time Missing or damaged Signature';
    expect(signs(delivery)).toBe(
      `Handed over by Name Test driver Date and time Signature ${received}`,
    );
    // Who hands over a collection is not recorded; the driver is the customer's.
    expect(signs({ ...delivery, kind: 'collect' })).toBe(
      `Handed over by Name Date and time Signature ${received}`,
    );
  });

  it('says a cancelled challan is cancelled, and the day in India, in its box and its foot', () => {
    const { html, options } = renderChallan(
      // 01:00 in India on the 30th.
      { ...delivery, state: 'cancelled', cancelledAt: '2026-11-29T19:30:00.000Z' },
      company,
      '2026-11-30',
    );
    expect(words(html)).toContain(
      'Cancelled on 30-11-2026 Please do not send or hand over goods against this challan.',
    );
    expect(words(options.footerTemplate ?? '')).toContain('Cancelled on 30-11-2026');
    const standing = renderChallan(delivery, company, '2026-11-29');
    expect(words(standing.html)).not.toContain('Cancelled');
    expect(words(standing.options.footerTemplate ?? '')).not.toContain('Cancelled');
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
    expect(html).toContain('Delivery challan, stock transfer');
    expect(words(html)).toContain('Leaves from Jaipur hub (JPR) Plot 9, Sitapura, 302022');
    expect(words(html)).toContain('Goes to Kota factory (KTA) Road No. 5, Kota');
    expect(html).toContain('This is not a sale');
    expect(html).not.toContain('Value with GST');
    expect(html).not.toMatch(/₹/);
  });
});
