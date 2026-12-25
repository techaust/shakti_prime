// The names, numbers and fixed ids of `e2e/goods-and-money.spec.ts`, which the seed writes
// (`e2e/setup/goods-and-money.ts`). Kept apart from the seed, which reaches the database, so the
// journey imports none of it. Every value here is a test value for this journey alone.
import { PROJECTS, type ProjectName } from './support/users';

const P = '01990000-0000-7000-8000-0000e2b1';
/** A fixed id of these fixtures. */
export const GOODS_ID = (n: number): string => `${P}${n.toString(16).padStart(4, '0')}`;
const each = <T>(make: (place: number) => T): Record<ProjectName, T> =>
  Object.fromEntries(PROJECTS.map((p, i) => [p, make(i)])) as Record<ProjectName, T>;
const id = (base: number) => each((i) => GOODS_ID(base + i));
const orderNo = (n: number) => each((i) => `SM/SO/2098-99/7${String(n)}${String(i + 1)}`);
const record = (kind: string, n: number) => each((i) => `${kind}/7${String(n)}${String(i + 1)}`);

export const GOODS_JOURNEY = {
  /** Shakti Motor Pumps, whose Tally work and returns no other journey pictures. */
  entityId: 2,
  pump: { id: GOODS_ID(1), rate: GOODS_ID(2), sku: 'JRN-GM-PMP', name: 'Journey bore pump' },
  panel: { id: GOODS_ID(3), rate: GOODS_ID(4), sku: 'JRN-GM-PNL', name: 'Journey pump panel' },
  kit: { id: GOODS_ID(5), sku: 'JRN-GM-KIT', name: 'Journey bore kit' },
  /** A dealer's two pumps, both delivered, one on each dispatch: one of them comes back. */
  dealer: {
    name: 'Journey borewell traders',
    account: id(0x10),
    order: id(0x20),
    soNo: orderNo(1),
    /** The dispatch whose pump comes back. */
    dispatch: id(0x30),
    each: '28000.00',
    invoices: [record('INV', 1), record('INV', 2)],
    creditNote: record('CN', 1),
    receipt: record('RCT', 1),
  },
  /** A farmer pays a part, and then cancels. */
  cancelled: {
    name: 'Journey well farm',
    account: id(0x40),
    order: id(0x50),
    soNo: orderNo(2),
    paid: '20000.00',
    receipt: record('RCT', 2),
  },
  /** A farmer's kit: its panel is here, its pump is still awaited, and the balance is not paid. */
  kitOrder: { name: 'Journey kit farm', account: id(0x60), order: id(0x70), soNo: orderNo(3) },
} as const;
