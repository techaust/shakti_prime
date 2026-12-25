import type { DispatchSheetDto, PickBinsDto } from '@shakti/contracts';
import { createTranslator, NextIntlClientProvider } from 'next-intl';
import { renderToStaticMarkup } from 'react-dom/server';
import { describe, expect, it, vi } from 'vitest';
import en from '../../../messages/en.json';
import { Carries, DispatchSteps } from './dispatch-sheet';
import { challanOf } from './dispatch-words';

vi.mock('next-intl/server', () => ({
  getTranslations: (namespace: string) =>
    Promise.resolve(
      createTranslator({ locale: 'en', messages: en, namespace: namespace as 'dispatch' }),
    ),
}));
vi.mock('./dispatch-gates', () => ({ DispatchGates: () => null }));
vi.mock('./dispatch-band', () => ({ linesLeft: () => 1 }));

const LINE = '01990000-0000-7000-8000-00000000d101';
const dispatch = {
  id: '01990000-0000-7000-8000-00000000d001',
  state: 'draft',
  lines: [
    {
      id: LINE,
      itemName: 'Pump 5 HP',
      sku: 'PUMP-5',
      kitName: null,
      hsn: null,
      serials: [],
      value: null,
      kitValue: null,
      qty: '2.000',
      qtyPicked: '0.000',
    },
  ],
} as unknown as DispatchSheetDto;

const carried = async (line: Omit<PickBinsDto['lines'][number], 'lineId'>) =>
  renderToStaticMarkup(
    <NextIntlClientProvider locale="en" messages={en} timeZone="Asia/Kolkata">
      {await Carries({
        dispatch,
        bins: { dispatchId: dispatch.id, lines: [{ lineId: LINE, ...line }] },
      })}
    </NextIntlClientProvider>,
  );

describe('what a dispatch carries', () => {
  it('says that a bin is being counted, and never then that no bin holds the item', async () => {
    const hidden = await carried({ bins: [], counted: true });
    expect(hidden).toContain('Being counted');
    expect(hidden).not.toContain('No bin holds it');
    expect(await carried({ bins: [], counted: false })).toContain('No bin holds it');
  });
});

describe('what a part of a kit is worth', () => {
  const line = { ...dispatch.lines[0], kitName: 'Rooftop kit 3 kW' };
  const drawn = async (value: string | null, kitValue: string | null) =>
    renderToStaticMarkup(
      <NextIntlClientProvider locale="en" messages={en} timeZone="Asia/Kolkata">
        {await Carries({
          dispatch: {
            ...dispatch,
            state: 'ready',
            lines: [{ ...line, value, kitValue }],
          } as unknown as DispatchSheetDto,
          bins: undefined,
        })}
      </NextIntlClientProvider>,
    );

  it('is its own value, or where it has none the worth of its kit, said to be that', async () => {
    const own = await drawn('19302.13', null);
    expect(own).toContain('₹19,302.13');
    expect(own).not.toContain('Part of a kit worth');
    expect(await drawn(null, '151200.00')).toContain('Part of a kit worth ₹1,51,200.00');
    expect(await drawn(null, null)).not.toContain('₹');
  });
});

describe('the steps of a dispatch', () => {
  it('says when it left and when it arrived, each as a time of its own', async () => {
    const left = '2026-12-24T04:30:00.000Z';
    const arrived = '2026-12-25T02:12:00.000Z';
    const steps = renderToStaticMarkup(
      await DispatchSteps({
        dispatch: { ...dispatch, state: 'delivered', departedAt: left, deliveredAt: arrived },
        held: false,
        now: new Date('2026-12-25T06:00:00.000Z'),
      }),
    );
    expect(steps).toMatch(
      new RegExp(`<time dateTime="${left}">24-12-2026, 10:00( am)?</time>`, 'i'),
    );
    expect(steps).toMatch(
      new RegExp(`<time dateTime="${arrived}">Today, 0?7:42( am)?</time>`, 'i'),
    );
  });
});

describe('the challan of a dispatch', () => {
  const challan = (pdfFileId: string | null, cancelledPdfFileId: string | null) => ({
    id: '01990000-0000-7000-8000-00000000d201',
    challanNo: 'DC/26-27/0001',
    pdfFileId,
    cancelledPdfFileId,
  });

  it.each([
    ['none before it is ready', 'draft', null, { fileId: null }],
    ['on its way', 'ready', challan(null, null), { fileId: null, note: 'challanPrinting' }],
    ['the one printed', 'in_transit', challan('first', null), { fileId: 'first' }],
    [
      'never the first of a cancelled dispatch',
      'cancelled',
      challan('first', null),
      { fileId: null, note: 'cancelledChallanPrinting' },
    ],
    [
      'the one marked cancelled, with a word on the first',
      'cancelled',
      challan('first', 'marked'),
      { fileId: 'marked', note: 'challanPrintedBefore' },
    ],
    [
      'the one marked cancelled alone, when no first was printed',
      'cancelled',
      challan(null, 'marked'),
      { fileId: 'marked' },
    ],
  ] as const)('is %s', (_, state, paper, shown) => {
    expect(challanOf({ state, challan: paper })).toEqual(shown);
  });
});
