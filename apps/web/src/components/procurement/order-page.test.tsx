import type {
  PurchaseArrivalsDto,
  PurchaseOrderDto,
  PurchaseOrderWithRatesDto,
} from '@shakti/contracts';
import { createTranslator, NextIntlClientProvider } from 'next-intl';
import type { ReactElement, ReactNode } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { describe, expect, it, vi } from 'vitest';
import en from '../../../messages/en.json';
import { approvalNotes, orderActions, type OrderPowers } from '../../screens/purchase-orders';
import { OrderBadge, OrderBand } from './order-band';
import { OrderSheet } from './order-sheet';

// The server's translator reads the request's catalogue; here it is the English one.
vi.mock('next-intl/server', () => ({
  getTranslations: (namespace: string) =>
    Promise.resolve(
      createTranslator({ locale: 'en', messages: en, namespace: namespace as 'app' }),
    ),
}));
vi.mock('./order-tasks', () => ({
  OrderTaskButton: ({ task, children }: { task: string; children: ReactNode }) => (
    <button data-task={task}>{children}</button>
  ),
}));

const TODAY = '2030-03-12';
const ID = '01990000-0000-7000-8000-00000000d001';

const plain = (over: Partial<PurchaseOrderDto> = {}): PurchaseOrderDto => ({
  id: ID,
  entityId: 1,
  poNo: 'SS/PO/1',
  vendorId: '01990000-0000-7000-8000-00000000d002',
  vendorName: 'Marudhar Pumps',
  vendorArchived: false,
  deliverToWarehouseId: '01990000-0000-7000-8000-00000000d003',
  hubName: 'Main godown',
  state: 'draft',
  source: 'manual',
  expectedAt: '2030-03-10',
  overdue: false,
  draftedBy: '01990000-0000-7000-8000-00000000d004',
  draftedByName: 'Harish',
  approvedBy: null,
  approvedByName: null,
  approvedAt: null,
  sentAt: null,
  sentVia: null,
  cancelReason: null,
  closeReason: null,
  vendorStateCode: '08',
  placeOfSupplyStateCode: '08',
  notes: null,
  createdAt: '2030-03-01T06:00:00.000Z',
  updatedAt: '2030-03-01T06:00:00.000Z',
  lines: [
    {
      id: '01990000-0000-7000-8000-00000000d005',
      lineNo: 1,
      itemId: '01990000-0000-7000-8000-00000000d006',
      sku: 'PMP-5',
      itemName: 'Pump 5 HP',
      isSerialTracked: true,
      serialPattern: null,
      isDcr: false,
      qty: '4.000',
      purchaseUnit: 'nos',
      stockUnit: 'nos',
      unitFactor: '1.000',
      boughtIn: { unit: 'nos', factor: '1.000' },
      qtyReceived: '0.000',
      hsn: '8413',
      taxRatePct: '12.00',
    },
  ],
  ...over,
});
const totals = {
  subtotal: '100000.00',
  cgst: '6000.00',
  sgst: '6000.00',
  taxTotal: '18000.00',
  igst: '0.00',
  roundOff: '0.00',
  grandTotal: '112000.00',
};
const rated = (
  order: PurchaseOrderDto,
  over: Partial<PurchaseOrderWithRatesDto> = {},
): PurchaseOrderWithRatesDto => ({
  ...order,
  lines: order.lines.map((line) => ({
    ...line,
    unitRate: '25000.0000',
    amount: '100000.00',
    quoteId: null,
  })),
  totals,
  approvalHolds: [],
  ...over,
});

const ALL: OrderPowers = { canWrite: true, canApprove: true, canReceive: true, readsRates: true };
const NONE: OrderPowers = {
  canWrite: false,
  canApprove: false,
  canReceive: false,
  readsRates: false,
};

/** An async server component drawn with everything inside it. */
async function settled(node: ReactNode): Promise<ReactNode> {
  if (Array.isArray(node)) return Promise.all(node.map(settled));
  if (typeof node !== 'object' || node === null || !('props' in node)) return node;
  const element = node as ReactElement<{ children?: ReactNode }>;
  if (typeof element.type === 'function' && element.type.constructor.name === 'AsyncFunction') {
    return settled(await (element.type as (props: unknown) => Promise<ReactNode>)(element.props));
  }
  if (element.props.children === undefined) return element;
  return {
    ...element,
    props: { ...element.props, children: await settled(element.props.children) },
  } as ReactElement;
}
const html = async (node: ReactNode) =>
  renderToStaticMarkup(
    <NextIntlClientProvider locale="en" messages={en} timeZone="Asia/Kolkata">
      {await settled(node)}
    </NextIntlClientProvider>,
  )
    // The kit keeps a date on one line; here a sentence is read whole.
    .replaceAll(/<span class="whitespace-nowrap">([\d-]+)<\/span>/g, '$1');
/** What a person reads of it. */
const words = (markup: string) => markup.replaceAll(/<[^>]*>/g, ' ').replaceAll(/\s+/g, ' ');

async function band(
  order: PurchaseOrderDto | PurchaseOrderWithRatesDto,
  powers: OrderPowers,
  emails = false,
): Promise<string> {
  const holds = 'totals' in order ? order.approvalHolds : undefined;
  return html(
    await OrderBand({
      order,
      allowed: orderActions(order.state, powers, order.approvedAt, holds, order.vendorArchived),
      notes: approvalNotes(order.state, powers, holds),
      emails,
      today: TODAY,
    }),
  );
}

describe('what a purchase order waits for', () => {
  it('names the total on the button of whoever may approve it', async () => {
    const page = await band(rated(plain()), ALL);
    expect(page).toContain('data-task="approve"');
    expect(page).toContain('Approve ₹1,12,000.00');
    expect(page).toContain('Harish drafted it on 01-03-2030.');
  });

  it('offers no Approve to whoever drafted it or is under the limit, and says who decides', async () => {
    const own = await band(rated(plain(), { approvalHolds: ['po_self_approval'] }), ALL);
    expect(own).not.toContain('data-task');
    expect(own).toContain('You drafted it, so somebody else must approve it.');
    const over = await band(rated(plain(), { approvalHolds: ['po_approval_limit'] }), ALL);
    expect(over).not.toContain('data-task');
    expect(over).toContain('An Executive approves it');
  });

  it('asks for the missing rates of whoever reads and writes them', async () => {
    const missing = rated(plain(), { totals: null, approvalHolds: ['po_lines_incomplete'] });
    const page = await band(missing, ALL);
    expect(page).toContain(`href="/procurement/orders/${ID}/edit"`);
    expect(page).toContain('Add rates');
    expect(await html(await OrderBadge({ order: missing, today: TODAY }))).toContain(
      'Rates missing',
    );
    expect(await band(missing, { ...ALL, canWrite: false })).not.toContain('href');
  });

  it('says nothing of missing rates to whoever reads none', async () => {
    const [line] = plain().lines;
    // A draft whose lines have no rate, as it arrives for a reader without the right to rates.
    const bare = plain({ lines: line === undefined ? [] : [{ ...line, taxRatePct: null }] });
    for (const powers of [NONE, { ...NONE, canWrite: true }]) {
      const page = words(await band(bare, powers));
      expect(page).toContain('This order waits for approval');
      expect(page).not.toMatch(/\brates?\b/i);
    }
    const badge = words(await html(await OrderBadge({ order: bare, today: TODAY })));
    expect(badge.trim()).toBe(en.buying.order.states.draft);
  });

  it('leaves a draft to an archived vendor nothing but to be cancelled', async () => {
    const holds = ['purchase_order_vendor_inactive'] as const;
    const gone = rated(plain({ vendorArchived: true }), { approvalHolds: [...holds] });
    const page = await band(gone, ALL);
    expect(page).toContain('This vendor is archived');
    expect(page).toContain('data-task="cancel"');
    expect(page).not.toContain('data-task="approve"');
    expect(page).not.toContain('href');
    expect(page).toContain('Cancel this draft, and write a new order to another vendor.');
    // Its missing rates are not asked for either.
    expect(await band({ ...gone, totals: null }, ALL)).not.toContain('Add rates');
    expect(await html(await OrderBadge({ order: gone, today: TODAY }))).toContain(
      'Vendor archived',
    );
    // Whoever only reads the order is told the same, with no button.
    const read = await band(plain({ vendorArchived: true }), NONE);
    expect(read).toContain('This vendor is archived');
    expect(read).toContain('Nothing more can be ordered from Marudhar Pumps.');
    expect(read).not.toContain('Cancel this draft');
    expect(read).not.toContain('data-task');
    // An order that was sent before the vendor left still takes its goods.
    expect(await band(plain({ vendorArchived: true, state: 'sent' }), ALL)).toContain('/receive');
  });

  it('calls no goods late that nobody was sent an order for', async () => {
    const approved = plain({
      state: 'approved',
      overdue: true,
      approvedAt: '2030-03-02T06:00:00.000Z',
    });
    const badge = await html(await OrderBadge({ order: approved, today: TODAY }));
    expect(badge).toContain(en.buying.order.states.approved);
    expect(badge).not.toContain('late');
    expect(await band(approved, ALL)).toContain('Send it to Marudhar Pumps');
  });

  it('asks nobody to count the goods who cannot receive them, and says who does', async () => {
    const sent = { state: 'sent' as const, sentAt: '2030-03-03T06:00:00.000Z' };
    const reader = { ...ALL, canReceive: false };
    for (const order of [plain(sent), plain({ ...sent, overdue: true })]) {
      const page = words(await band(order, reader));
      expect(page).toContain('The Inventory Manager receives the goods');
      expect(page).not.toMatch(/count the goods/i);
      expect(words(await band(order, ALL))).toMatch(/count the goods/i);
    }
  });

  it('is sent by email where somebody has an address, and marked by hand where nobody has', async () => {
    const approved = plain({ state: 'approved', approvedAt: '2030-03-02T06:00:00.000Z' });
    expect(await band(approved, ALL, true)).toContain('data-task="email"');
    const byHand = await band(approved, ALL);
    expect(byHand).toContain('data-task="sent"');
    expect(byHand).toContain('Nobody at this vendor has an email address here.');
    const others = await band(approved, NONE);
    expect(others).not.toContain('data-task');
    expect(others).not.toContain('email address');
  });

  it('counts the days of late goods, and says what is still to come', async () => {
    const late = plain({ state: 'sent', overdue: true });
    expect(await band(late, ALL)).toContain('The goods are 2 days late');
    expect(await html(await OrderBadge({ order: late, today: TODAY }))).toContain('2 days late');
    expect(await band(plain({ state: 'sent' }), ALL)).toContain('Due on 10-03-2030');
    const [line] = plain().lines;
    const partly = plain({
      state: 'partially_received',
      lines: line === undefined ? [] : [{ ...line, qtyReceived: '3.000' }],
    });
    const page = await band(partly, ALL);
    expect(page).toContain('1 piece of Pump 5 HP still to come');
    expect(page).toContain('What came in so far is counted in.');
    expect(page).toContain('close the order under More');
    expect(page).toContain(`/procurement/orders/${ID}/receive`);
    expect(await band(partly, NONE)).toContain('The Inventory Manager receives the goods');
  });

  it('says how an ended order ended', async () => {
    expect(
      await band(plain({ state: 'cancelled', cancelReason: 'No stock before May.' }), ALL),
    ).toContain('No stock before May.');
    expect(await band(plain({ state: 'received' }), ALL)).toContain('All the goods came in');
  });
});

describe('the page of a purchase order', () => {
  const receipt = (over: Partial<PurchaseArrivalsDto['receipts'][number]> = {}) => ({
    id: '01990000-0000-7000-8000-00000000e001',
    grnNo: 'SS/GRN/7',
    state: 'posted' as const,
    receivedAt: '2030-03-09T06:00:00.000Z',
    receivedByName: 'Mahendra',
    vendorInvoiceNo: 'VE/23',
    vendorInvoiceDate: null,
    reversal: null,
    lines: [
      {
        id: '01990000-0000-7000-8000-00000000e002',
        itemId: '01990000-0000-7000-8000-00000000d006',
        sku: 'PMP-5',
        itemName: 'Pump 5 HP',
        qty: '2.000',
        purchaseUnit: 'nos' as const,
        binCode: 'A4',
        held: false,
        serials: [{ id: '01990000-0000-7000-8000-00000000e003', serialNo: 'PC-1' }],
      },
    ],
    ...over,
  });
  const arrivals = (over: Partial<PurchaseArrivalsDto> = {}): PurchaseArrivalsDto => ({
    purchaseOrderId: ID,
    receipts: [],
    person: { name: 'Bhanwar Lal', role: 'sales', phone: '+919829012345' },
    ...over,
  });
  const sheet = (
    order: PurchaseOrderDto | PurchaseOrderWithRatesDto,
    came: PurchaseArrivalsDto | undefined = arrivals(),
  ) => Promise.resolve(html(OrderSheet({ order, arrivals: came })));

  it('has the rates, the parts of GST and the total for a reader of rates', async () => {
    const text = words(await sheet(rated(plain())));
    for (const part of ['₹25,000.00', 'Before GST', 'CGST', 'SGST', '₹1,12,000.00']) {
      expect(text).toContain(part);
    }
    expect(text).not.toContain('Rounding');
  });

  it('has not a word of rates or amounts for anybody else', async () => {
    const text = words(await sheet(plain()));
    expect(text).toContain('4 pieces');
    expect(text).not.toMatch(/\brate|amount|total|₹|hidden/i);
  });

  it('counts what came in against what was ordered, with its bin and serial numbers', async () => {
    const [line] = plain().lines;
    const order = plain({
      state: 'partially_received',
      lines: line === undefined ? [] : [{ ...line, qtyReceived: '2.000' }],
    });
    const markup = await sheet(order, arrivals({ receipts: [receipt()] }));
    const text = words(markup);
    expect(text).toContain('2 of 4 pieces');
    expect(text).toContain('2 pieces still to come');
    expect(text).toContain('by Mahendra. Vendor’s invoice VE/23.');
    expect(text).toContain('A4');
    expect(markup).toContain('>PC-1</a>');
  });

  it('says who took a receipt back, when and why, and which goods are held for checking', async () => {
    const [line] = receipt().lines;
    const text = words(
      await sheet(
        plain(),
        arrivals({
          receipts: [
            receipt({
              state: 'reversed',
              reversal: {
                at: '2030-03-10T06:00:00.000Z',
                byName: 'Kamla',
                reason: 'Counted for the wrong order',
              },
              lines: line === undefined ? [] : [{ ...line, held: true }],
            }),
          ],
        }),
      ),
    );
    expect(text).toMatch(/Kamla took it back on 10-03-2030/);
    expect(text).toContain('Reason: Counted for the wrong order');
    expect(text).toContain('A4, held for checking');
    expect(words(await sheet(plain(), arrivals({ receipts: [receipt()] })))).not.toMatch(
      /took it back|taken back|held/,
    );
  });

  it('keeps many serial numbers and the earlier receipts behind their count', async () => {
    const [line] = receipt().lines;
    const many = Array.from({ length: 5 }, (_, i) =>
      receipt({
        id: `01990000-0000-7000-8000-00000000f00${String(i)}`,
        grnNo: `SS/GRN/${String(i)}`,
        lines:
          line === undefined
            ? []
            : [
                {
                  ...line,
                  serials: Array.from({ length: 7 }, (_n, s) => ({
                    id: `01990000-0000-7000-8000-0000000${String(i)}a00${String(s)}`,
                    serialNo: `PC-${String(i)}-${String(s)}`,
                  })),
                },
              ],
      }),
    );
    const text = words(await sheet(plain(), arrivals({ receipts: many })));
    expect(text).toContain('7 serial numbers');
    expect(text).toContain('2 earlier receipts');
  });

  it('calls the vendor’s person, or says that nobody is written down', async () => {
    expect(await sheet(plain())).toContain('href="tel:+919829012345"');
    expect(await sheet(plain(), arrivals({ person: null }))).toContain('Nobody is written down');
  });
});
