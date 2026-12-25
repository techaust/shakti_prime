import { describe, expect, it, vi } from 'vitest';
import { challanOf } from './dispatch-words';

vi.mock('next-intl/server', () => ({}));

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
