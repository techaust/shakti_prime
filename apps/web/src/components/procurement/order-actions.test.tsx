import { NextIntlClientProvider } from 'next-intl';
import { renderToStaticMarkup } from 'react-dom/server';
import { describe, expect, it, vi } from 'vitest';
import en from '../../../messages/en.json';
import { approvalNotes, orderActions } from '../../screens/purchase-orders';
import { OrderActionsBar } from './order-actions';

vi.mock('next/navigation', () => ({ useRouter: () => ({}) }));
vi.mock('../../actions/files', () => ({}));
vi.mock('../../actions/purchase-orders', () => ({
  approvePurchaseOrder: vi.fn(),
  cancelPurchaseOrder: vi.fn(),
  closePurchaseOrder: vi.fn(),
  requestPurchaseOrderPdf: vi.fn(),
  sendPurchaseOrder: vi.fn(),
}));

const words = en.procurement.orderActions;
const powers = { canWrite: true, canApprove: true, canReceive: true, readsRates: true };

function render(holds: Parameters<typeof approvalNotes>[2]): string {
  return renderToStaticMarkup(
    <NextIntlClientProvider locale="en" messages={en} timeZone="Asia/Kolkata">
      <OrderActionsBar
        orderId="order"
        poNo="SS/PO/1"
        vendorName="Mewar Cables"
        updatedAt="2026-12-23T06:00:00.000Z"
        allowed={orderActions('draft', powers, null, holds)}
        notes={approvalNotes('draft', powers, holds)}
        emailContacts={[]}
      />
    </NextIntlClientProvider>,
  );
}

describe('OrderActionsBar', () => {
  it('offers no Approve to the person who drafted the order, and says who can', () => {
    const html = render(['po_self_approval']);
    expect(html).not.toContain(`>${words.approve}<`);
    expect(html).toContain(words.needsOther);
  });

  it('offers Approve to a person who may, with nothing more to say', () => {
    const html = render([]);
    expect(html).toContain(words.approve);
    expect(html).not.toContain(words.needsOther);
  });
});
