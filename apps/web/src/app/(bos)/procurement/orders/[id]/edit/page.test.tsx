import type { ReactElement } from 'react';
import { afterEach, expect, it, vi } from 'vitest';
import EditPurchaseOrderPage from './page';

// Somebody who reads supplier rates in one company and looks at two: the order is read, and saved,
// with the rights they hold in both, so its form shows rate boxes only where the order gave rates.

const { getPurchaseOrder } = vi.hoisted(() => ({ getPurchaseOrder: vi.fn() }));
vi.mock('next-intl/server', () => ({
  getTranslations: () => Promise.resolve((key: string) => key),
}));
vi.mock('next/navigation', () => ({ notFound: vi.fn(), redirect: vi.fn() }));
vi.mock('../../../../../../actions/purchase-orders', () => ({ getPurchaseOrder }));
vi.mock('../../../../../../components/procurement/order-form', () => ({ OrderForm: () => null }));
vi.mock('../../order-form-data', () => ({
  orderFormHubs: () => Promise.resolve([]),
  orderFormVendor: () => Promise.resolve(undefined),
}));
vi.mock('../../../../../../screens/access', () => ({
  screenTitle: vi.fn(),
  screenAccess: () =>
    Promise.resolve({
      access: {
        entities: [
          {
            entityId: 1,
            entityName: 'Shakti Supreme',
            grants: [
              { key: 'procurement.po.write', scope: 'entity' },
              { key: 'procurement.rate.read', scope: 'entity' },
            ],
          },
        ],
      },
    }),
}));

const id = '01990000-0000-7000-8000-000000000001';
const order = {
  id,
  entityId: 1,
  poNo: 'SS/PO/7',
  state: 'draft',
  vendorArchived: false,
  vendorId: 'v',
  vendorName: 'Rajputana Cables',
  lines: [],
};
const canRate = async (read: object) => {
  getPurchaseOrder.mockResolvedValueOnce({ ok: true, data: read });
  const page = (await EditPurchaseOrderPage({ params: Promise.resolve({ id }) })) as ReactElement<{
    canRate: boolean;
  }>;
  return page.props.canRate;
};
afterEach(() => {
  vi.clearAllMocks();
});

it('offers a rate only where the order was read with its rates', async () => {
  expect(await canRate({ ...order, totals: null })).toBe(true);
  expect(await canRate(order)).toBe(false);
});
