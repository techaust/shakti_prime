import type { DispatchSheetDto, PickBinsDto } from '@shakti/contracts';
import { createTranslator, NextIntlClientProvider } from 'next-intl';
import { renderToStaticMarkup } from 'react-dom/server';
import { describe, expect, it, vi } from 'vitest';
import en from '../../../messages/en.json';
import { Carries } from './dispatch-sheet';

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
