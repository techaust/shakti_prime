import type {
  ItemVendorDto,
  PurchaseOrderWorthDto,
  PurchaseWorkRowDto,
  VendorDto,
  VendorQuoteDto,
  VendorWorkRowDto,
} from '@shakti/contracts';
import { createTranslator, NextIntlClientProvider } from 'next-intl';
import type { ReactNode } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { describe, expect, it, vi } from 'vitest';
import en from '../../../messages/en.json';
import { suppliedRows } from '../../screens/vendor-supplies';
import { VendorList } from './vendor-list';
import {
  VendorArchived,
  VendorOrders,
  VendorPeople,
  VendorSupplies,
  VendorTerms,
} from './vendor-page';
import type { VendorMoreItem } from './vendor-tasks';

// The server's translator reads the request's catalogue; here it is the English one.
vi.mock('next-intl/server', () => ({
  getTranslations: (namespace: string) =>
    Promise.resolve(
      createTranslator({ locale: 'en', messages: en, namespace: namespace as 'app' }),
    ),
}));
vi.mock('./vendor-tasks', () => ({
  SuppliesPlace: ({ children }: { children: ReactNode }) => <div>{children}</div>,
  VendorTaskButton: ({ children }: { children: ReactNode }) => <button>{children}</button>,
  VendorMore: ({ label, items }: { label: string; items: readonly VendorMoreItem[] }) => (
    <div>{items.length === 0 ? null : [label, ...items.map((item) => item.label)].join('|')}</div>
  ),
}));

const id = (n: number) => `01990000-0000-7000-8000-00000000d${String(n).padStart(3, '0')}`;
const drawn = async (part: Promise<ReactNode>) =>
  renderToStaticMarkup(
    <NextIntlClientProvider locale="en" messages={en} timeZone="Asia/Kolkata">
      {await part}
    </NextIntlClientProvider>,
  );

const pump: ItemVendorDto = {
  id: id(11),
  vendorId: id(1),
  itemId: id(2),
  sku: 'PMP-5',
  itemName: 'Pump 5 HP',
  category: 'pump',
  unit: 'nos',
  unitFactor: '1.000',
  vendorItemCode: 'K-5',
  isPreferred: true,
};
const quote: VendorQuoteDto = {
  id: id(21),
  vendorId: id(1),
  vendorName: 'Marudhar Pumps',
  itemId: id(2),
  sku: 'PMP-5',
  itemName: 'Pump 5 HP',
  unit: 'nos',
  unitFactor: '1.000',
  packInUse: true,
  entityId: 1,
  rate: '12500.5000',
  moq: '10.000',
  leadTimeDays: 5,
  validFrom: '2030-01-01',
  validUntil: '2030-03-31',
  fileId: id(31),
  status: 'live',
  recordedAt: '2030-01-01T06:00:00.000Z',
  withdrawnAt: null,
};
const ALL = { writes: true, quotes: true };
const NONE = { writes: false, quotes: false };

describe('a vendor off the list', () => {
  const words = en.buying.vendor.archived;

  it('offers to keep out one the undo of an import took off, and says why', async () => {
    const html = await drawn(VendorArchived({ mayKeep: true }));
    expect(html).toContain(words.undone);
    expect(html).toContain(`${words.keep}</button>`);
  });

  it('says of any other, and to a reader, only that it is archived', async () => {
    const html = await drawn(VendorArchived({ mayKeep: false }));
    expect(html).toContain(words.note);
    expect(html).not.toContain('<button');
  });
});

describe('what a vendor supplies', () => {
  const supplies = (
    quotes: readonly VendorQuoteDto[],
    { rates = true, rights = ALL }: { rates?: boolean; rights?: typeof ALL } = {},
  ) =>
    drawn(
      VendorSupplies({ ...suppliedRows([pump], quotes), rates, rights, quotedTo: () => undefined }),
    );

  it('shows a reader of rates the quote, with its unit in words', async () => {
    const html = await supplies([quote]);
    for (const text of [
      'What they supply, and their rates',
      'Pump 5 HP',
      'their code K-5',
      'bought here first',
      '10 pieces',
      'delivered in 5 days',
      '₹12,500.50',
      'each',
      'Take off the list',
      'Withdraw this quote',
      'Open the quote',
    ]) {
      expect(html).toContain(text);
    }
  });

  it('says nothing of rates or quotes to anyone else', async () => {
    const html = await supplies([], { rates: false, rights: { writes: true, quotes: false } });
    expect(html).toContain('Pump 5 HP');
    expect(html).toContain('Take off the list');
    expect(html).not.toMatch(/rate|quote|₹|valid|smallest/i);
  });

  it('says of a quote for a pack the item is no longer bought in that it is for another', async () => {
    const words = en.buying.vendor.supplies.otherPack;
    expect(await supplies([quote])).not.toContain(words);
    const html = await supplies([{ ...quote, unit: 'set', unitFactor: '6.000', packInUse: false }]);
    expect(html).toContain('per set');
    expect(html).toContain(words);
  });

  it('marks a quote that has ended, which can no longer be withdrawn', async () => {
    const html = await supplies([{ ...quote, status: 'expired' }]);
    expect(html).toContain('Ended <time');
    expect(html).toContain('Add a quote for this');
    expect(html).not.toContain('Withdraw this quote');
  });

  it('keeps the earlier quotes behind their count, and offers a reader without rights no change', async () => {
    const html = await supplies(
      [quote, { ...quote, id: id(22), status: 'withdrawn', fileId: null }],
      {
        rights: NONE,
      },
    );
    expect(html).toContain('Earlier quotes');
    expect(html).toContain('Withdrawn');
    expect(html).not.toMatch(/Add an item|Take off|Withdraw this|Add a quote/);
  });

  it('says of an item only a quote names that it is not on the list, and offers to add it', async () => {
    const only = (rights: typeof ALL) =>
      drawn(
        VendorSupplies({
          ...suppliedRows([], [quote]),
          rates: true,
          rights,
          quotedTo: () => undefined,
        }),
      );
    const html = await only(ALL);
    expect(html).toContain('Not on the list yet. Add it before you order it.');
    expect(html).toContain('Add it');
    expect(html).not.toContain('Take off the list');
    expect(await only({ writes: false, quotes: true })).not.toContain('Add it|');
    expect(await supplies([quote])).not.toContain('Not on the list yet');
  });

  it('says what to do while no item is written down', async () => {
    const empty = (rights: typeof ALL) =>
      drawn(
        VendorSupplies({ rows: [], earlier: [], rates: false, rights, quotedTo: () => undefined }),
      );
    expect(await empty(ALL)).toContain('Add an item');
    expect(await empty(NONE)).not.toContain('Add an item');
  });
});

describe('the orders open with a vendor', () => {
  const order = {
    id: id(41),
    entityId: 1,
    poNo: 'SS/PO/7',
    vendorId: id(1),
    vendorName: 'Marudhar Pumps',
    vendorArchived: false,
    hubId: id(5),
    hubName: 'Main godown',
    state: 'draft',
    source: 'manual',
    waitsFor: 'approval',
    expectedAt: '2030-03-10',
    overdue: false,
    daysLate: null,
    firstItem: 'Pump 5 HP',
    moreItems: 1,
    personName: null,
    createdAt: '2030-03-01T06:00:00.000Z',
    approvedAt: null,
    sentAt: null,
    lastReceipt: null,
  } satisfies PurchaseWorkRowDto;
  const orders = (
    worth?: ReadonlyMap<string, Pick<PurchaseOrderWorthDto, 'totals' | 'approvalHolds'>>,
  ) =>
    drawn(
      VendorOrders({
        rows: [order],
        worth,
        companies: undefined,
        all: '/procurement/orders',
        more: false,
      }),
    );

  it('say what is missing only to a reader of rates', async () => {
    const without = await orders();
    expect(without).toContain('SS/PO/7');
    expect(without).toContain('Pump 5 HP and 1 more item');
    expect(without).not.toMatch(/total|rate|₹/i);
    const reader = await orders(new Map([[order.id, { totals: null, approvalHolds: [] }]]));
    expect(reader).toContain('Total with GST');
    expect(reader).toContain('Rates missing');
  });
});

describe('the people and the terms', () => {
  it('put each number one press away and say when none is written down', async () => {
    const html = await drawn(
      VendorPeople({
        contacts: [
          {
            id: id(51),
            name: 'Anil',
            role: 'sales',
            phone: '+919829012345',
            email: 'sales@example.com',
            position: 1,
          },
          { id: id(52), name: 'Sunita', role: null, phone: null, email: null, position: 2 },
        ],
        rights: NONE,
      }),
    );
    expect(html).toContain('href="tel:+919829012345"');
    expect(html).toContain('Call Anil on +91 98290 12345');
    // As tall as a button on a phone.
    expect(html).toMatch(/href="mailto:sales@example\.com" class="[^"]*max-md:min-h-control-phone/);
    expect(html).toContain('No number is written down.');
    expect(await drawn(VendorPeople({ contacts: [], rights: NONE }))).not.toContain('Add a person');
  });

  it('say in words what is not known', async () => {
    const vendor: VendorDto = {
      id: id(1),
      name: 'Marudhar Pumps',
      gstin: null,
      stateCode: null,
      pan: null,
      address: {},
      paymentTermsDays: 0,
      leadTimeDays: null,
      kind: 'supplier',
      isActive: true,
      notes: null,
      updatedAt: '2030-01-01T06:00:00.000Z',
    };
    const html = await drawn(VendorTerms({ vendor }));
    expect(html).toContain('The same day');
    expect(html).toContain('Not written down');
    expect(html).toContain('Not registered for GST');
  });
});

describe('a row of Vendors', () => {
  const row: VendorWorkRowDto = {
    id: id(1),
    name: 'Marudhar Pumps',
    city: 'Jaipur',
    kind: 'supplier',
    isActive: true,
    person: { name: 'Anil', role: 'sales', phone: '+919829012345' },
    goods: ['pump', 'motor', 'cable', 'pipe', 'other'],
    leadTimeDays: 4,
    orders: { open: 3, late: 1 },
  };

  it('opens the vendor, calls its person and marks what is late', async () => {
    const html = await drawn(VendorList({ rows: [row], view: 'suppliers' }));
    expect(html).toContain(`href="/procurement/vendors/${id(1)}"`);
    expect(html).toContain('Call Anil at Marudhar Pumps on +91 98290 12345');
    expect(html).toContain('Pump, Motor, Cable and 2 more');
    expect(html).toContain('4 days');
    expect(html).toContain('1 late');
  });

  it('leaves the orders out for whoever reads none, and the call out once archived', async () => {
    const blind = await drawn(VendorList({ rows: [{ ...row, orders: null }], view: 'suppliers' }));
    expect(blind).not.toContain('Open orders');
    const old = await drawn(VendorList({ rows: [{ ...row, isActive: false }], view: 'archived' }));
    expect(old).not.toMatch(/tel:|Open orders|Delivers in/);
  });
});
