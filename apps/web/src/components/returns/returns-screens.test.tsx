import type {
  LeftoverRowDto,
  ReturnLineDto,
  ReturnSheetDto,
  ReturnWorkRowDto,
} from '@shakti/contracts';
import { createTranslator, NextIntlClientProvider } from 'next-intl';
import type { ReactNode } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { describe, expect, it, vi } from 'vitest';
import en from '../../../messages/en.json';
import { returnActions } from '../../screens/returns';
import { LeftoverList } from './leftover-list';
import {
  ReturnAnswers,
  ReturnBadge,
  ReturnBand,
  ReturnDecided,
  ReturnFactsAside,
  ReturnItems,
} from './return-record';
import { ReturnWorkList, type ReturnRights } from './return-work-list';

// The server's translator reads the request's catalogue; here it is the English one.
vi.mock('next-intl/server', () => ({
  getTranslations: (namespace: string) =>
    Promise.resolve(
      createTranslator({ locale: 'en', messages: en, namespace: namespace as 'returns' }),
    ),
}));
vi.mock('./return-tasks', () => ({
  ReturnTaskButton: ({ task, children }: { task: string; children: ReactNode }) => (
    <button data-task={task}>{children}</button>
  ),
}));
vi.mock('./change-answer', () => ({
  ChangeAnswer: ({ item }: { item: string }) => <button data-item={item}>Change</button>,
}));
vi.mock('./leftover-more', () => ({
  LeftoverMore: ({ canWriteOff, source }: { canWriteOff: boolean; source?: string }) => (
    <button data-writes-off={String(canWriteOff)} data-source={source}>
      More
    </button>
  ),
}));

const NOW = new Date('2030-03-05T10:00:00.000Z');
const ID = '01990000-0000-7000-8000-00000000d001';

const html = (node: ReactNode) =>
  renderToStaticMarkup(
    <NextIntlClientProvider locale="en" messages={en} timeZone="Asia/Kolkata">
      {node}
    </NextIntlClientProvider>,
  );

const work = (over: Partial<ReturnWorkRowDto> = {}): ReturnWorkRowDto => ({
  id: ID,
  entityId: 1,
  returnNo: 41,
  kind: 'customer',
  state: 'draft',
  waitsFor: 'receive',
  party: 'Dudu Agro Centre',
  lines: 3,
  linesToDecide: 3,
  firstItem: 'Pump controller',
  reason: 'One too many',
  cancelReason: null,
  sourceNo: '944',
  sourceId: 'd1',
  hubName: 'Jaipur godown',
  createdAt: '2030-03-05T05:00:00.000Z',
  stateChangedAt: '2030-03-05T05:00:00.000Z',
  ...over,
});

const BOTH: ReturnRights = { customer: true, supplier: true };
const NONE: ReturnRights = { customer: false, supplier: false };

const listed = async (row: ReturnWorkRowDto, rights: ReturnRights, finished = false) =>
  html(
    await ReturnWorkList({
      rows: [row],
      finished,
      rightsOf: () => rights,
      companies: { 1: 'First company' },
      now: NOW,
    }),
  );

describe('ReturnWorkList', () => {
  it('gives each return the one button that is the reader’s, or says whose move it is', async () => {
    const cases = [
      [work(), 'Not here yet', 'The store takes it in when it comes', '?act=receive"'],
      [
        work({ state: 'received', waitsFor: 'decide', linesToDecide: 2 }),
        '2 items to decide',
        'The store decides where each one goes',
        `href="/inventory/returns/${ID}"`,
      ],
      [
        work({ kind: 'supplier', waitsFor: 'send' }),
        'Not sent yet',
        'The store sends it to the vendor',
        '?act=send"',
      ],
    ] as const;
    for (const [row, badge, who, href] of cases) {
      const mine = await listed(row, BOTH);
      expect(mine).toContain(badge);
      expect(mine).toContain(href);
      const theirs = await listed(row, NONE);
      expect(theirs).toContain(who);
      expect(theirs).not.toContain('?act=');
      expect(theirs).not.toContain('What to do');
    }
  });

  it('takes the right of the return’s own kind', async () => {
    const vendors = work({ kind: 'supplier', waitsFor: 'send' });
    expect(await listed(vendors, { customer: true, supplier: false })).not.toContain('?act=');
    expect(await listed(vendors, { customer: false, supplier: true })).toContain('?act=send"');
  });

  it('names the company, and says that a name is not shown rather than leaving it out', async () => {
    const text = await listed(work({ party: null }), NONE);
    expect(text).toContain('Name not shown to you');
    expect(text).toContain('First company');
  });

  it('says how a finished one ended', async () => {
    const cancelled = work({ state: 'cancelled', waitsFor: null, cancelReason: 'Kept it' });
    expect(await listed(cancelled, BOTH, true)).toContain('Kept it');
    expect(await listed(work({ state: 'sent', waitsFor: null }), BOTH, true)).toContain(
      'Pump controller and 2 other items',
    );
  });
});

const line = (over: Partial<ReturnLineDto> = {}): ReturnLineDto => ({
  id: 'l1',
  position: 1,
  itemId: 'i1',
  sku: 'CTL-5',
  itemName: 'Pump controller',
  tracked: false,
  qty: '3.000',
  binCode: null,
  serials: [],
  qtyToStorage: '0.000',
  qtyToSurplus: '0.000',
  qtyScrapped: '0.000',
  answer: null,
  ...over,
});

const sheet = (over: Partial<ReturnSheetDto> = {}): ReturnSheetDto => ({
  id: ID,
  entityId: 1,
  returnNo: 41,
  kind: 'customer',
  state: 'draft',
  reason: 'One too many',
  cancelReason: null,
  sourceId: 'd1',
  sourceNo: '944',
  salesOrderId: null,
  soNo: 'SO-1',
  purchaseOrderId: null,
  poNo: null,
  customerName: 'Dudu Agro Centre',
  vendorName: null,
  place: 'Dudu',
  hubName: 'Jaipur godown',
  value: null,
  ewbNo: null,
  ewbValidUntil: null,
  vehicleNo: null,
  createdAt: '2030-03-04T10:00:00.000Z',
  receivedAt: null,
  sentAt: null,
  closedAt: null,
  lines: [line()],
  storageBins: [],
  qty: '3.000',
  lineCount: 1,
  ...over,
});

const band = async (ret: ReturnSheetDto, may: boolean) => {
  const element = await ReturnBand({
    ret,
    allowed: returnActions(ret, { customer: may, supplier: may }),
  });
  return element === null ? '' : html(element);
};

describe('a return’s page', () => {
  it('waits for one thing, with its button or who does it', async () => {
    const mine = await band(sheet(), true);
    expect(mine).toContain('Dudu Agro Centre has not brought these back yet');
    expect(mine).toContain('data-task="receive"');
    const theirs = await band(sheet(), false);
    expect(theirs).toContain('The store takes them in');
    expect(theirs).not.toContain('<button');
    expect(await band(sheet({ customerName: null }), false)).toContain(
      'The customer has not brought these back yet',
    );
    const vendor = sheet({ kind: 'supplier', customerName: null, vendorName: 'Vikas' });
    expect(await band(vendor, true)).toContain('data-task="send"');
  });

  it('shows no band to whoever decides, whose items stand there, and none once it is over', async () => {
    const received = sheet({ state: 'received' });
    expect(await band(received, true)).toBe('');
    expect(await band(received, false)).toContain('1 item is still to decide');
    expect(await band(sheet({ state: 'closed' }), true)).toBe('');
    const cancelled = sheet({ state: 'cancelled', cancelReason: 'Kept it' });
    expect(await band(cancelled, true)).toContain('Kept it');
  });

  it('has a badge for every state, and the worth only when the read brings it', async () => {
    for (const [state, words] of [
      ['draft', 'Not here yet'],
      ['received', '1 item to decide'],
      ['closed', 'Finished'],
      ['sent', 'Sent to the vendor'],
      ['cancelled', 'Cancelled'],
    ] as const) {
      expect(html(await ReturnBadge({ ret: sheet({ state }) }))).toContain(words);
    }
    const aside = async (ret: ReturnSheetDto) =>
      html(await ReturnFactsAside({ ret, orderPage: undefined, now: NOW }));
    const vendor = { kind: 'supplier', poNo: 'PO-7', soNo: null } as const;
    expect(await aside(sheet(vendor))).not.toMatch(/₹|Worth/);
    expect(await aside(sheet({ ...vendor, value: '500.00' }))).toContain('₹500');
    expect(await aside(sheet())).not.toContain('href="/orders');
  });

  it('says where each part of an item went, with its serial numbers', async () => {
    const decided = line({
      tracked: true,
      qtyToStorage: '1.000',
      qtyScrapped: '1.000',
      serials: [
        { serialNo: 'PC-1', decision: 'storage' },
        { serialNo: 'PC-2', decision: 'scrapped' },
        { serialNo: 'PC-3', decision: null },
      ],
    });
    const element = await ReturnDecided({ lines: [decided, line({ id: 'l2' })] });
    expect(element).not.toBeNull();
    const text = html(element);
    expect(text).toContain('1 back on the shelf');
    expect(text).toContain('1 written off');
    expect(text).not.toContain('PC-3');
    expect(await ReturnDecided({ lines: [line()] })).toBeNull();
    expect(html(await ReturnItems({ title: 'What comes back', lines: [decided] }))).toContain(
      '1 of 3',
    );
  });
});

describe('what the customer gets', () => {
  const answered = sheet({
    state: 'closed',
    lines: [
      line({ answer: 'again' }),
      line({ id: 'l2', itemName: 'Pump 5 HP', answer: 'credited' }),
    ],
  });

  it('stands with every item once the goods are in, and is put right by who takes returns in', async () => {
    const mine = html(await ReturnAnswers({ ret: answered, changes: true }));
    expect(mine).toContain('What the customer gets');
    expect(mine).toContain('The order waits for it');
    expect(mine).toContain('Accounts write the credit note in Tally');
    expect(mine).toContain('data-item="Pump controller"');
    const theirs = html(await ReturnAnswers({ ret: answered, changes: false }));
    expect(theirs).toContain('It is credited');
    expect(theirs).not.toContain('data-item');
  });

  it('is not there before the goods are in, nor for a vendor’s', async () => {
    expect(await ReturnAnswers({ ret: sheet(), changes: true })).toBeNull();
    expect(
      await ReturnAnswers({ ret: sheet({ kind: 'supplier', state: 'sent' }), changes: true }),
    ).toBeNull();
  });
});

const leftover = (over: Partial<LeftoverRowDto> = {}): LeftoverRowDto =>
  ({
    id: ID,
    entityId: 1,
    itemId: 'i1',
    itemName: 'Cable 4 sq mm',
    sku: 'CBL-4',
    serialNo: null,
    qty: '85.000',
    hubName: 'Jaipur godown',
    binCode: 'S1',
    state: 'available',
    source: { kind: 'dispatch', id: 'd1', no: '944', customerName: 'Kisan Seva Kendra' },
    uses: [],
    moreUses: false,
    takenBy: null,
    note: null,
    createdAt: '2030-03-04T10:00:00.000Z',
    ...over,
  }) as LeftoverRowDto;

const leftovers = async (row: LeftoverRowDto, writesOff: boolean, opensOrders = true) =>
  html(
    await LeftoverList({
      rows: [row],
      rightsOf: () => ({ writesOff, opensOrders }),
      companies: undefined,
      now: NOW,
    }),
  );

describe('LeftoverList', () => {
  it('names the dispatches that could take one, as links, and says when none needs it', async () => {
    const quiet = await leftovers(leftover(), true);
    expect(quiet).toContain('No dispatch needs it today');
    expect(quiet).toContain('Dispatch 944, Kisan Seva Kendra');
    expect(quiet).not.toMatch(/₹/);
    const wanted = leftover({
      uses: [{ dispatchId: 'd9', dispatchNo: 962, customerName: 'Sita Devi', qty: '20.000' }],
    });
    const text = await leftovers(wanted, false);
    expect(text).toContain('Dispatch 962 could take 20');
    expect(text).toContain('href="/inventory/dispatch/d9"');
  });

  it('offers the write-off to whoever may, and only of one that is free', async () => {
    expect(await leftovers(leftover(), true)).toContain('data-writes-off="true"');
    expect(await leftovers(leftover(), false)).toContain('data-writes-off="false"');
    const held = leftover({ state: 'held', takenBy: { dispatchId: 'd9', dispatchNo: 962 } });
    const text = await leftovers(held, true);
    expect(text).toContain('data-writes-off="false"');
    expect(text).toContain('Held for a dispatch');
  });

  it('links an order only for whoever opens orders', async () => {
    const row = leftover({
      source: { kind: 'order', id: 'o1', no: 'SO/12', customerName: null },
    });
    expect(await leftovers(row, true)).toContain('/orders/1/o1');
    const text = await leftovers(row, true, false);
    expect(text).toContain('Order SO/12');
    expect(text).not.toContain('/orders/');
  });
});
