import { DISPATCH_HOLDS, type DispatchSheetDto, type DispatchWorkRowDto } from '@shakti/contracts';
import { createTranslator, NextIntlClientProvider } from 'next-intl';
import type { ReactNode } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { describe, expect, it, vi } from 'vitest';
import en from '../../../messages/en.json';
import type { DispatchTab } from '../../screens/dispatch';
import { DispatchBand } from './dispatch-band';
import { DispatchWorkList, type DispatchRights } from './dispatch-work-list';

// The server's translator reads the request's catalogue; here it is the English one.
vi.mock('next-intl/server', () => ({
  getTranslations: (namespace: string) =>
    Promise.resolve(
      createTranslator({ locale: 'en', messages: en, namespace: namespace as 'dispatch' }),
    ),
}));
vi.mock('./dispatch-tasks', () => ({
  TaskButton: ({ task, children }: { task: string; children: ReactNode }) => (
    <button data-task={task}>{children}</button>
  ),
}));

const NOW = new Date('2030-03-05T10:00:00.000Z');
const ID = '01990000-0000-7000-8000-00000000d001';

const row = (over: Partial<DispatchWorkRowDto> = {}): DispatchWorkRowDto =>
  ({
    id: ID,
    entityId: 1,
    dispatchNo: 41,
    kind: 'delivery',
    state: 'draft',
    soNo: 'SO/1',
    customerName: 'Sharma Agro Traders',
    place: 'Sikar',
    fromHubName: 'North godown',
    toHubName: null,
    challanNo: null,
    ewayValidUntil: null,
    ewayLapsing: false,
    createdAt: '2030-03-04T10:00:00.000Z',
    departedAt: null,
    deliveredAt: null,
    lines: 3,
    linesPicked: 1,
    holds: [],
    ...over,
  }) as DispatchWorkRowDto;

const SENDS: DispatchRights = { sends: true, bills: false };
const NOTHING: DispatchRights = { sends: false, bills: false };
const BILLS: DispatchRights = { sends: false, bills: true };

function html(node: ReactNode): string {
  return renderToStaticMarkup(
    <NextIntlClientProvider locale="en" messages={en} timeZone="Asia/Kolkata">
      {node}
    </NextIntlClientProvider>,
  );
}

const listed = async (
  rows: DispatchWorkRowDto[],
  rights: DispatchRights,
  tab: DispatchTab | undefined = 'to_do',
) =>
  html(
    await DispatchWorkList({
      rows,
      tab,
      rightsOf: () => rights,
      companies: undefined,
      now: NOW,
    }),
  );

describe('DispatchWorkList', () => {
  it('says what is left to pick, and gives whoever sends goods the picking screen', async () => {
    const mine = await listed([row()], SENDS);
    expect(mine).toContain('2 of 3 items to pick');
    expect(mine).toContain('Dispatch 41, SO/1');
    expect(mine).toContain(`href="/inventory/dispatch/${ID}/pick"`);
    const theirs = await listed([row()], BILLS);
    expect(theirs).toContain('The store picks it');
    expect(theirs).not.toContain('/pick"');
  });

  it('names the one thing a ready dispatch waits for, with its button for whoever records it', async () => {
    const held = row({ state: 'ready', linesPicked: 3, holds: ['eway_bill_required'] });
    expect(await listed([held], BILLS)).toContain('?act=eway"');
    const sender = await listed([held], SENDS);
    expect(sender).toContain('Accounts or the store records it');
    expect(sender).not.toContain('?act=');
    const free = await listed([row({ state: 'ready', linesPicked: 3 })], SENDS);
    expect(free).toContain('?act=depart"');
  });

  it('puts a bill that ends on the road before the arrival', async () => {
    const road = row({
      state: 'in_transit',
      departedAt: '2030-03-05T05:00:00.000Z',
      ewayValidUntil: '2030-03-05T09:00:00.000Z',
      ewayLapsing: true,
    });
    const both = await listed([road], { sends: true, bills: true }, 'on_the_road');
    expect(both).toContain('E-way bill has run out');
    expect(both).toContain('?act=eway"');
    expect(both).not.toContain('?act=deliver"');
    expect(await listed([road], SENDS, 'on_the_road')).toContain('?act=deliver"');
  });

  it('tells who may not know what holds it that Accounts sees to it, with no Send off', async () => {
    const held = row({ state: 'ready', linesPicked: 3, holds: ['accounts_to_clear'] });
    for (const rights of [NOTHING, SENDS]) {
      const text = await listed([held], rights);
      expect(text).toContain('Cannot leave yet');
      expect(text).toContain('Accounts sees to it');
      expect(text).not.toMatch(/loan|payment|in place|\?act=depart/i);
    }
  });

  it('has words for every hold, and says who moves it on', async () => {
    for (const hold of DISPATCH_HOLDS) {
      const text = await listed([row({ state: 'ready', holds: [hold] })], NOTHING);
      expect(text).toContain(en.dispatch.work.movedOnBy[hold]);
      expect(en.dispatch.band.holds[hold].who).toMatch(
        /Accounts|Inventory Manager|Whoever looks after the customer/,
      );
    }
  });
});

describe('DispatchBand', () => {
  const NONE = {
    pick: false,
    ready: false,
    eway: false,
    depart: false,
    deliver: false,
    cancel: false,
    labels: false,
  };
  const sheet = (over: Partial<DispatchSheetDto>): DispatchSheetDto =>
    ({
      id: ID,
      kind: 'delivery',
      state: 'ready',
      fromHubName: 'North godown',
      toHubName: null,
      place: 'Sikar',
      driverName: null,
      ewayBills: [],
      lines: [],
      cancelReason: null,
      ...over,
    }) as unknown as DispatchSheetDto;

  it('shows the first hold, how many more there are, and never Send off beside one', async () => {
    const text = html(
      await DispatchBand({
        dispatch: sheet({}),
        holds: ['eway_bill_required', 'loan_gate_pending'],
        allowed: { ...NONE, eway: true },
        billEnds: false,
        now: NOW,
      }),
    );
    expect(text).toContain('This dispatch waits for its e-way bill');
    expect(text).toContain('One more thing holds it.');
    expect(text).toContain('data-task="eway"');
    expect(text).not.toContain('data-task="depart"');
  });

  it('says that it cannot leave yet and who sees to it, never that nothing holds it', async () => {
    const text = html(
      await DispatchBand({
        dispatch: sheet({}),
        holds: ['accounts_to_clear'],
        allowed: NONE,
        billEnds: false,
        now: NOW,
      }),
    );
    expect(text).toContain('This dispatch cannot leave yet');
    expect(text).toContain('Accounts sees to it.');
    expect(text).not.toMatch(/loan|payment|in place|Nothing holds|sends it off/i);
  });

  it('says who does it to a person who may not', async () => {
    const text = html(
      await DispatchBand({
        dispatch: sheet({}),
        holds: [],
        allowed: NONE,
        billEnds: false,
        now: NOW,
      }),
    );
    expect(text).toContain('The store sends it off.');
    expect(text).not.toContain('<button');
  });

  it('is not shown once the goods have arrived', async () => {
    expect(
      await DispatchBand({
        dispatch: sheet({ state: 'delivered' }),
        holds: [],
        allowed: NONE,
        billEnds: false,
        now: NOW,
      }),
    ).toBeNull();
  });
});
