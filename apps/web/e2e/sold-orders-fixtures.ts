// The names, numbers and fixed ids of the orders a Lead Converter sold and answers for
// (`e2e/sold-orders.spec.ts`), which the seed writes (`e2e/setup/sold-orders.ts`). Kept apart from
// the seed, which reaches the database, so the journey imports none of it. Every value here is a
// test value for this journey alone. The converters are the converting journeys' own, one per
// project (`converterKey()`), named on no project.
import { PROJECTS, QUOTE_JOURNEY_COMPANY, type ProjectName } from './support/users';

const byProject = <T>(make: (n: string) => T): Record<ProjectName, T> =>
  Object.fromEntries(PROJECTS.map((p, i) => [p, make(String(i + 1))])) as Record<ProjectName, T>;
const id = (kind: string) => (n: string) => `01990000-0000-7000-8000-0000e2d1${kind}0${n}`;

export const SOLD_ORDER_JOURNEY = {
  entityId: QUOTE_JOURNEY_COMPANY.entityId,
  /** The farmer with a finished pump project and, on a second order, one in progress. */
  farm: { account: byProject(id('01')), customer: byProject((n) => `Journey sold farm ${n}`) },
  /** The home with a rooftop project under the subsidy. */
  home: { account: byProject(id('02')), customer: byProject((n) => `Journey sold home ${n}`) },
  orders: {
    finished: { id: byProject(id('03')), no: byProject((n) => `JRN/SO/2098-99/F00${n}`) },
    going: { id: byProject(id('04')), no: byProject((n) => `JRN/SO/2098-99/G00${n}`) },
    rooftop: { id: byProject(id('05')), no: byProject((n) => `JRN/SO/2098-99/R00${n}`) },
  },
  item: byProject((n) => ({
    id: id('06')(n),
    sku: `JRN-SLD-${n}`,
    name: `Journey sold pump ${n}`,
  })),
  /** What the project keeps to itself: the page of whoever sold the order never holds one. */
  hidden: { portalNo: 'JRN-HIDDEN-PORTAL', consumerNo: 'JRN-HIDDEN-CONSUMER' },
} as const;
