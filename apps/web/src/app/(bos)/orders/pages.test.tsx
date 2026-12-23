import { newId, type PermissionGrant } from '@shakti/contracts';
import type { ReactNode } from 'react';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { OrderScreen } from '../../../components/orders/order-screen';
import { OrderWithoutPricesScreen } from '../../../components/orders/order-without-prices-screen';
import { OrdersScreen } from '../../../components/orders/orders-screen';

// Which read the Orders list and page make for whom, and that a page hands on nothing but that
// read. The answers are stand-ins; the reads themselves are proved on the database
// (`apps/web/tests/orders-without-prices.test.ts`).

const caller = vi.hoisted((): { principal: unknown } => ({ principal: undefined }));
const reads = vi.hoisted(() => ({
  listOrders: vi.fn(),
  listOrdersWithoutPrices: vi.fn(),
  getOrder: vi.fn(),
  getOrderWithoutPrices: vi.fn(),
}));
const availability = vi.hoisted(() => ({ getLineAvailability: vi.fn() }));
const forbidden = vi.hoisted(() => () => Promise.resolve({ ok: false, error: 'forbidden' }));

vi.mock('next/navigation', () => ({
  notFound: () => {
    throw new Error('not found');
  },
  redirect: vi.fn(),
  useRouter: () => ({}),
}));
vi.mock('next-intl/server', () => ({
  getTranslations: () => Promise.resolve((key: string) => key),
}));
vi.mock('../../../auth/current-principal', () => ({
  currentSession: () =>
    Promise.resolve({
      principal: caller.principal,
      access: { entities: [{ entityId: 1, entityName: 'Shakti Supreme' }] },
    }),
}));
vi.mock('../../../actions/orders', () => reads);
vi.mock('../../../actions/collections', () => ({ getOrderReminders: forbidden }));
vi.mock('../../../actions/finance', () => ({ getOrderPayments: forbidden }));
vi.mock('../../../actions/loans', () => ({ getOrderLoans: forbidden }));
vi.mock('../../../actions/dispatch-gates', () => ({ readOrderDispatchGates: forbidden }));
vi.mock('../../../actions/projects', () => ({ orderProject: forbidden }));
vi.mock('../../../actions/dispatch', () => ({
  listOrderDispatches: () => Promise.resolve({ ok: true, data: { dispatches: [], hubs: [] } }),
}));
vi.mock('../../../actions/inventory', () => ({
  listHubs: () => Promise.resolve({ ok: true, data: { hubs: [] } }),
}));
vi.mock('../../../actions/reservations', () => ({
  getLineAvailability: availability.getLineAvailability,
  listReservations: () => Promise.resolve({ ok: true, data: { items: [], more: false } }),
}));
vi.mock('../../../actions/returns', () => ({ listSurplusSuggestions: forbidden }));

const { default: OrdersPage } = await import('./page');
const { default: OrderPage } = await import('./[entityId]/[orderId]/page');

const orderId = newId();
const grant = (key: PermissionGrant['key'], scope: PermissionGrant['scope'] = 'entity') => ({
  key,
  scope,
});
const DISPATCH = [
  grant('crm.account.read'),
  grant('inventory.dispatch.write'),
  grant('inventory.stock.read'),
];

function as(permissions: PermissionGrant[], entityIds = [1]): void {
  caller.principal = {
    id: newId(),
    kind: 'user',
    entityIds,
    permissions,
  };
}

/** The first element of the type given, wherever it stands in a page's tree. */
function find(node: ReactNode, type: unknown): { props: Record<string, unknown> } | undefined {
  if (Array.isArray(node)) {
    for (const one of node as ReactNode[]) {
      const found = find(one, type);
      if (found) return found;
    }
    return undefined;
  }
  if (node === null || typeof node !== 'object' || !('props' in node)) return undefined;
  const element = node as { type: unknown; props: { children?: ReactNode } };
  return element.type === type ? element : find(element.props.children, type);
}

const full = {
  id: orderId,
  entityId: 1,
  state: 'confirmed',
  lines: [],
  totals: { grandTotal: '6667.68' },
};
const without = { id: orderId, entityId: 1, state: 'confirmed', lines: [], waits: ['payment'] };
const list = () => OrdersPage({ searchParams: Promise.resolve({ show: 'held' }) });
const page = () => OrderPage({ params: Promise.resolve({ entityId: '1', orderId }) });

beforeEach(() => {
  availability.getLineAvailability.mockReset().mockResolvedValue({ ok: false, error: 'forbidden' });
  reads.listOrders.mockReset().mockResolvedValue({ ok: true, data: { items: [full] } });
  reads.listOrdersWithoutPrices.mockReset().mockResolvedValue({ ok: true, data: { items: [] } });
  reads.getOrder.mockReset().mockResolvedValue({ ok: false, error: 'order_missing' });
  reads.getOrderWithoutPrices.mockReset().mockResolvedValue({ ok: true, data: without });
});

describe('the orders list', () => {
  it('is read without prices for whoever sends the goods and reads no lead', async () => {
    as(DISPATCH);
    const screen = find(await list(), OrdersScreen);
    expect(screen?.props).toMatchObject({ withoutPrices: true, initial: { items: [] } });
    expect(reads.listOrdersWithoutPrices).toHaveBeenCalledWith({ limit: 50, heldForCredit: true });
    expect(reads.listOrders).not.toHaveBeenCalled();
  });

  it('is read in full for whoever reads every order, and for whoever sends nothing', async () => {
    for (const grants of [
      [...DISPATCH, grant('crm.lead.read')],
      [grant('crm.account.read', 'own'), grant('crm.lead.read', 'own')],
    ]) {
      as(grants);
      expect(find(await list(), OrdersScreen)?.props).toMatchObject({ withoutPrices: false });
    }
    expect(reads.listOrdersWithoutPrices).not.toHaveBeenCalled();
  });
});

describe('several companies whose roles share no read of orders', () => {
  const shared = [grant('crm.account.read'), grant('finance.read')];
  const picks = async () => find(await list(), OrdersScreen)?.props.pickCompany;

  it('says to pick one company, and in one company or with orders to read does not', async () => {
    as(shared, [1, 2]);
    expect(await picks()).toBe(true);
    as(shared);
    expect(await picks()).toBe(false);
    as([...shared, grant('crm.lead.read')], [1, 2]);
    expect(await picks()).toBe(false);
    as(DISPATCH, [1, 2]);
    expect(await picks()).toBe(false);
  });
});

describe('the order page', () => {
  it('shows no stock for a cancelled order, whose lines have no answer', async () => {
    const answer = { lines: [] };
    availability.getLineAvailability.mockResolvedValue({ ok: true, data: answer });
    as(DISPATCH);
    expect(find(await page(), OrderWithoutPricesScreen)?.props.availability).toEqual(answer);
    reads.getOrderWithoutPrices.mockResolvedValue({
      ok: true,
      data: { ...without, state: 'cancelled' },
    });
    expect(find(await page(), OrderWithoutPricesScreen)?.props.availability).toBeUndefined();
    reads.getOrder.mockResolvedValue({ ok: true, data: { ...full, state: 'cancelled' } });
    expect(find(await page(), OrderScreen)?.props.availability).toBeUndefined();
  });

  it('opens without prices when the full read gives none, and hands on that read alone', async () => {
    as(DISPATCH);
    const tree = await page();
    expect(find(tree, OrderWithoutPricesScreen)?.props).toMatchObject({ order: without });
    expect(find(tree, OrderScreen)).toBeUndefined();
  });

  it('opens in full wherever the full read gives the order', async () => {
    reads.getOrder.mockResolvedValue({ ok: true, data: full });
    as(DISPATCH);
    const tree = await page();
    expect(find(tree, OrderScreen)?.props).toMatchObject({ initial: full });
    expect(find(tree, OrderWithoutPricesScreen)).toBeUndefined();
  });

  it('is not found for a caller who sends nothing, or when neither read gives the order', async () => {
    as([grant('crm.account.read', 'own')]);
    await expect(page()).rejects.toThrow('not found');
    expect(reads.getOrderWithoutPrices).not.toHaveBeenCalled();
    as(DISPATCH);
    reads.getOrderWithoutPrices.mockResolvedValue({ ok: false, error: 'order_missing' });
    await expect(page()).rejects.toThrow('not found');
  });
});
