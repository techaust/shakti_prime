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
  );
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
      allowed: orderActions(order.state, powers, order.approvedAt, holds),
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
    expect(page).toContain(
      'Harish drafted it on <span class="whitespace-nowrap">01-03-2030</span>.',
    );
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
    expect(await band(plain({ state: 'sent' }), ALL)).toContain(
      'Due on <span class="whitespace-nowrap">10-03-2030</span>',
    );
    const [line] = plain().lines;
    const partly = plain({
      state: 'partially_received',
      lines: line === undefined ? [] : [{ ...line, qtyReceived: '3.000' }],
    });
    const page = await band(partly, ALL);
    expect(page).toContain('1 piece of Pump 5 HP still to come');
    expect(page).toContain('close the order under More');
    expect(page).toContain(`/procurement/orders/${ID}/receive`);
    expect(await band(partly, NONE)).toContain('The store receives the goods');
  });

  it('says how an ended order ended', async () => {
    expect(
      await band(plain({ state: 'cancelled', cancelReason: 'No stock before May.' }), ALL),
    ).toContain('No stock before May.');
    expect(await band(plain({ state: 'received' }), ALL)).toContain('All the goods are in stock');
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
    lines: [
      {
        id: '01990000-0000-7000-8000-00000000e002',
        itemId: '01990000-0000-7000-8000-00000000d006',
        sku: 'PMP-5',
        itemName: 'Pump 5 HP',
        qty: '2.000',
        purchaseUnit: 'nos' as const,
        binCode: 'A4',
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
