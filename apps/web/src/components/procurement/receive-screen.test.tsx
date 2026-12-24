import type { ReceiveGoodsDto } from '@shakti/contracts';
import { NextIntlClientProvider } from 'next-intl';
import { renderToStaticMarkup } from 'react-dom/server';
import { describe, expect, it, vi } from 'vitest';
import en from '../../../messages/en.json';
import { ReceiveScreen } from './receive-screen';

vi.mock('next/navigation', () => ({ useRouter: () => ({}) }));
vi.mock('../../actions/purchase-orders', () => ({ postGoodsReceipt: vi.fn() }));

const data = {
  order: {
    id: 'order',
    poNo: 'PO-1',
    vendorName: 'Vikas Electricals',
    hubName: 'North godown',
    lines: [
      {
        id: 'cable',
        sku: 'CBL-4',
        itemName: 'Solar cable',
        purchaseUnit: 'metre',
        unitFactor: '1.000',
        qty: '100.000',
        qtyReceived: '40.000',
        isSerialTracked: false,
        serialPattern: null,
        isDcr: false,
      },
    ],
  },
  bins: [{ id: 'bin', code: 'RCV-1', kind: 'receiving' }],
} as unknown as ReceiveGoodsDto;

describe('ReceiveScreen', () => {
  it('starts with an empty count, and says beside the box what is still to come', () => {
    const html = renderToStaticMarkup(
      <NextIntlClientProvider locale="en" messages={en} timeZone="Asia/Kolkata">
        <ReceiveScreen data={data} />
      </NextIntlClientProvider>,
    );
    const box = /<input[^>]*id="receive-qty-cable"[^>]*>/.exec(html)?.[0] ?? '';
    expect(box).toContain('value=""');
    expect(html).toContain(en.procurement.receive.nothingYet);
    expect(html).toContain('60 metres still to come, of 100 ordered');
  });
});
