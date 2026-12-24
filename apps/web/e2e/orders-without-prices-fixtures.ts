// The names, numbers and fixed ids of the orders the Inventory Manager opens without their prices
// (`e2e/orders-without-prices.spec.ts`), which the seed writes (`e2e/setup/orders-without-prices.ts`).
// Kept apart from the seed, which reaches the database, so the journey imports none of it. Every
// value here is a test value for this journey alone.
import { PROJECTS, STOCK_JOURNEY, type ProjectName } from './support/users';

const byProject = <T>(make: (n: string) => T): Record<ProjectName, T> =>
  Object.fromEntries(PROJECTS.map((p, i) => [p, make(String(i + 1))])) as Record<ProjectName, T>;
const id = (kind: string) => (n: string) => `01990000-0000-7000-8000-0000e2c7${kind}0${n}`;

export const PLAIN_ORDER_JOURNEY = {
  entityId: STOCK_JOURNEY.entityId,
  customer: byProject((n) => `Journey canal farm ${n}`),
  site: { address: 'Plot 7, canal road', village: 'Journey canal village', pin: '303703' },
  item: byProject((n) => ({
    id: `01990000-0000-7000-8000-0000e2c7010${n}`,
    sku: `JRN-CNL-${n}`,
    name: `Journey canal pump ${n}`,
  })),
  orders: byProject(id('02')),
  orderNo: byProject((n) => `JRN/SO/2098-99/C00${n}`),
  quotes: byProject(id('03')),
  quoteNo: byProject((n) => `JRN/Q/2098-99/C00${n}`),
  leads: byProject(id('04')),
  /** Two of the item: one held in the godown, one still to come. */
  qty: 2,
  /** Figures no other record holds: the order's total, one unit's price, and the payment due. */
  total: '7531.29',
  unitPrice: '3765.65',
  due: '2719.53',
  /** A dealer's own order, of no quote and no lead: one of an item of its own, held for it. */
  dealer: {
    accounts: byProject(id('05')),
    customer: byProject((n) => `Journey canal traders ${n}`),
    item: byProject((n) => ({
      id: `01990000-0000-7000-8000-0000e2c7060${n}`,
      sku: `JRN-CND-${n}`,
      name: `Journey dealer pump ${n}`,
    })),
    orders: byProject(id('07')),
    orderNo: byProject((n) => `JRN/SO/2098-99/T00${n}`),
    total: '6284.37',
  },
} as const;
