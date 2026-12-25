import { newId, type PermissionGrant } from '@shakti/contracts';
import type { ReactNode } from 'react';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { OrderAside } from '../../../components/orders/order-aside';
import { OrderScreen } from '../../../components/orders/order-screen';
import { OrderWithoutPricesScreen } from '../../../components/orders/order-without-prices-screen';
import { OrdersList } from '../../../components/orders/orders-list';
import { ListFailed } from '../../../components/sales-lists/list-failed';
import { ViewTabs } from '../../../components/sales-lists/view-tabs';
import { EmptyState } from '@shakti/ui';

// Which read the Orders list and page make for whom, and that a page hands on nothing but that
// read. The answers are stand-ins; the reads themselves are proved on the database
// (`apps/web/tests/orders-without-prices.test.ts`).

const caller = vi.hoisted((): { principal: unknown } => ({ principal: undefined }));
const reads = vi.hoisted(() => ({
  listOrderView: vi.fn(),
  listOrderViewWithoutPrices: vi.fn(),
  listSalespeople: vi.fn(),
  getOrder: vi.fn(),
  getOrderWithoutPrices: vi.fn(),
  orderWait: vi.fn(),
  orderPaid: vi.fn(),
  orderPapers: vi.fn(),
  orderHistory: vi.fn(),
  orderHistoryWithoutPrices: vi.fn(),
  dealerOrderCredit: vi.fn(),
  orderContact: vi.fn(),
  orderViewSizes: vi.fn(),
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

/** The page's own views, which its header is handed. */
const tabsOf = (tree: ReactNode) =>
  find((tree as { props: { tabs: ReactNode } }).props.tabs, ViewTabs);

const full = {
  id: orderId,
  entityId: 1,
  state: 'confirmed',
  lines: [],
  totals: { grandTotal: '6667.68' },
};
const without = { id: orderId, entityId: 1, state: 'confirmed', lines: [], waits: ['payment'] };
const pageOf = (items: unknown[]) => ({
  ok: true,
  data: {
    items,
    nextCursor: null,
    searchCapped: false,
    counts: { attention: items.length, on_the_way: 0, delivered: 0, all: items.length },
  },
});
const list = (params: Record<string, string> = { show: 'held' }) =>
  OrdersPage({ searchParams: Promise.resolve(params) });
const page = (params: Record<string, string> = {}) =>
  OrderPage({
    params: Promise.resolve({ entityId: '1', orderId }),
    searchParams: Promise.resolve(params),
  });

beforeEach(() => {
  availability.getLineAvailability.mockReset().mockResolvedValue({ ok: false, error: 'forbidden' });
  reads.listOrderView.mockReset().mockResolvedValue(pageOf([full]));
  reads.listOrderViewWithoutPrices.mockReset().mockResolvedValue(pageOf([without]));
  reads.listSalespeople.mockReset().mockResolvedValue({ ok: true, data: [] });
  for (const read of [
    reads.orderWait,
    reads.orderPaid,
    reads.orderPapers,
    reads.orderHistory,
    reads.dealerOrderCredit,
    reads.orderContact,
    reads.orderViewSizes,
  ]) {
    read.mockReset().mockResolvedValue({ ok: false, error: 'forbidden' });
  }
  reads.getOrder.mockReset().mockResolvedValue({ ok: false, error: 'order_missing' });
  reads.getOrderWithoutPrices.mockReset().mockResolvedValue({ ok: true, data: without });
});

describe('the orders list', () => {
  it('is read without prices for whoever sends the goods and reads no lead', async () => {
    as(DISPATCH);
    const screen = find(await list(), OrdersList);
    expect(screen?.props).toMatchObject({ withoutPrices: true, first: { items: [without] } });
    expect(reads.listOrderViewWithoutPrices).toHaveBeenCalledWith({
      view: 'attention',
      limit: 50,
      heldForCredit: true,
    });
    expect(reads.listOrderView).not.toHaveBeenCalled();
    // Nor are they told whose orders there are: their list has no such choice.
    expect(reads.listSalespeople).not.toHaveBeenCalled();
  });

  it('is read in full for whoever reads every order, and for whoever sends nothing', async () => {
    for (const grants of [
      [...DISPATCH, grant('crm.lead.read')],
      [grant('crm.account.read', 'own'), grant('crm.lead.read', 'own')],
    ]) {
      as(grants);
      expect(find(await list(), OrdersList)?.props).toMatchObject({ withoutPrices: false });
    }
    expect(reads.listOrderViewWithoutPrices).not.toHaveBeenCalled();
  });

  it('takes the view, the search and the state from the address, and nothing it does not know', async () => {
    as([grant('crm.account.read'), grant('crm.lead.read')]);
    await list({ view: 'delivered', q: ' ram ', by: 'nobody' });
    expect(reads.listOrderView).toHaveBeenLastCalledWith({
      view: 'delivered',
      limit: 50,
      q: 'ram',
    });
    await list({ show: 'confirmed' });
    expect(reads.listOrderView).toHaveBeenLastCalledWith({
      view: 'all',
      limit: 50,
      state: 'confirmed',
    });
  });

  it('that could not be read says so, never that there is none, and keeps its views', async () => {
    as([grant('crm.account.read'), grant('crm.lead.read')]);
    reads.listOrderView.mockResolvedValue({ ok: false, error: 'internal', reference: 'abc' });
    const tree = await list();
    expect(find(tree, ListFailed)?.props).toMatchObject({ failure: { reference: 'abc' } });
    expect(find(tree, EmptyState)).toBeUndefined();
    const views = tabsOf(tree)?.props.views as { count?: number }[];
    expect(views.map((v) => v.count)).toEqual([undefined, undefined, undefined, undefined]);
  });
});

describe('several companies whose roles share no read of orders', () => {
  const shared = [grant('crm.account.read'), grant('finance.read')];
  const says = async () => find(await list(), EmptyState)?.props.title;

  it('says to pick one company, and in one company or with orders to read does not', async () => {
    as(shared, [1, 2]);
    expect(await says()).toBe('list.pickCompanyTitle');
    as(shared);
    expect(await says()).toBe('list.empty.all.title');
    expect(reads.listOrderView).not.toHaveBeenCalled();
    as([...shared, grant('crm.lead.read')], [1, 2]);
    expect(await says()).toBeUndefined();
    as(DISPATCH, [1, 2]);
    expect(await says()).toBeUndefined();
  });
});

describe('the order page', () => {
  /** The views the page offers, as its tabs name them. */
  const views = async (params?: Record<string, string>) =>
    (await page(params)) as { props: { tabs: { props: { views: string[]; open: string } } } };

  it('asks for no stock of a cancelled order, whose lines have no answer', async () => {
    as(DISPATCH);
    for (const [state, times] of [
      ['confirmed', 1],
      ['cancelled', 0],
    ] as const) {
      availability.getLineAvailability.mockClear();
      reads.getOrderWithoutPrices.mockResolvedValue({ ok: true, data: { ...without, state } });
      const items = (await page()) as { props: { children: { props: object; type: unknown } } };
      const { type, props } = items.props.children;
      await (type as (props: object) => Promise<unknown>)(props);
      expect(availability.getLineAvailability, state).toHaveBeenCalledTimes(times);
    }
  });

  it('offers the views the order and the reader have, and opens the one of the address', async () => {
    as(DISPATCH);
    expect((await views({ view: 'dispatch' })).props.tabs.props).toMatchObject({
      views: ['items', 'dispatch', 'history'],
      open: 'dispatch',
    });
    // A view they do not have, by its address, opens the items and reads nothing of it.
    expect((await views({ view: 'payments' })).props.tabs.props.open).toBe('items');
    reads.getOrderWithoutPrices.mockResolvedValue({
      ok: true,
      data: { ...without, state: 'draft' },
    });
    expect((await views()).props.tabs.props.views).toEqual(['items', 'history']);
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

  it('asks what is paid, and shows it, for a reader of payments alone', async () => {
    reads.getOrder.mockResolvedValue({ ok: true, data: full });
    const paid = { planned: true, paid: '1000.00', toPay: '5667.68' };
    reads.orderPaid.mockResolvedValue({ ok: true, data: paid });
    const beside = async () =>
      find(find(await page(), OrderScreen)?.props.aside as ReactNode, OrderAside)?.props;
    as([grant('crm.account.read'), grant('crm.lead.read')]);
    expect((await beside())?.paid).toBeUndefined();
    expect(reads.orderPaid).not.toHaveBeenCalled();
    as([grant('crm.account.read'), grant('crm.lead.read'), grant('finance.read')]);
    expect((await beside())?.paid).toEqual(paid);
  });

  it('says that it does not know what the order waits for when that could not be read', async () => {
    reads.getOrder.mockResolvedValue({ ok: true, data: full });
    as([grant('crm.account.read'), grant('crm.lead.read')]);
    const waits = async () => find(await page(), OrderScreen)?.props;
    expect(await waits()).toHaveProperty('wait', undefined);
    reads.orderWait.mockResolvedValue({ ok: true, data: { known: true, wait: null } });
    expect(await waits()).toHaveProperty('wait', null);
    // Who reads the order and not its customer is not told that it waits for nothing.
    reads.orderWait.mockResolvedValue({ ok: true, data: { known: false, wait: null } });
    expect(await waits()).toHaveProperty('wait', undefined);
  });

  it('counts beside its views what was counted, and names a view alone where nothing was', async () => {
    as(DISPATCH);
    expect((await views()).props.tabs.props).toMatchObject({ counts: { items: 0 } });
    reads.orderViewSizes.mockResolvedValue({
      ok: true,
      data: { dispatch: 2, payments: null, papers: 1 },
    });
    expect((await views()).props.tabs.props).toMatchObject({
      counts: { items: 0, dispatch: 2, papers: 1 },
    });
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
