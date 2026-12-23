// J8's journey names, numbers and fixed ids (`e2e/dispatch-gates.spec.ts`), which the seed writes
// (`e2e/setup/dispatch-gates.ts`). Kept apart from the seed, which reaches the database, so the
// journey imports none of it. Every value here is a test value for these journeys alone.
import { PROJECTS, STOCK_JOURNEY, type ProjectName } from './support/users';

const P = '01990000-0000-7000-8000-0000e2e8';
/** A fixed id of these fixtures. */
export const GATES_ID = (n: number): string => `${P}${n.toString(16).padStart(4, '0')}`;
const per = (base: number, project: ProjectName): string =>
  GATES_ID(base + PROJECTS.indexOf(project));
const byProject = <T>(make: (project: ProjectName) => T): Record<ProjectName, T> =>
  Object.fromEntries(PROJECTS.map((p) => [p, make(p)])) as Record<ProjectName, T>;
const suffix = (project: ProjectName): string => String(PROJECTS.indexOf(project) + 1);

/** The names, numbers and fixed ids the journeys look for. */
export const GATES_JOURNEY = {
  entityId: STOCK_JOURNEY.entityId,
  loanCustomer: 'Journey loan farm',
  panelCustomer: 'Journey panel rooftop',
  village: 'Journey gate village',
  lender: 'Journey gramin bank',
  pump: {
    id: GATES_ID(0x0001),
    rate: GATES_ID(0x0002),
    sku: 'JRN-GATE-PMP',
    name: 'Journey gated pump',
  },
  panel: {
    id: GATES_ID(0x0003),
    rate: GATES_ID(0x0004),
    sku: 'JRN-GATE-PNL',
    name: 'Journey DCR panel',
    almmRef: 'ALMM-JRN-0001',
  },
  loanOrders: byProject((p) => per(0x0010, p)),
  loanOrderNo: byProject((p) => `JRN/SO/2098-99/G00${suffix(p)}`),
  panelOrders: byProject((p) => per(0x0020, p)),
  panelOrderNo: byProject((p) => `JRN/SO/2098-99/G01${suffix(p)}`),
  /** An order whose balance is due before its dispatch. */
  paymentCustomer: 'Journey balance farm',
  paymentOrders: byProject((p) => per(0x0050, p)),
  paymentOrderNo: byProject((p) => `JRN/SO/2098-99/G02${suffix(p)}`),
  projects: byProject((p) => per(0x0030, p)),
  projectNo: byProject((p) => `JRN/PRJ/2098-99/018${suffix(p)}`),
  /** The panel serial each project sends, and the certificate number recorded on it. */
  serial: byProject((p) => `JDG-S-010${suffix(p)}`),
  certificate: byProject((p) => `DCR/JRN/2026/00${suffix(p)}`),
  purchaseOrders: byProject((p) => per(0x0040, p)),
  purchaseOrderNo: byProject((p) => `JRN/PO/2026-27/018${suffix(p)}`),
  /** The panel serial each project receives, and its certificate number. */
  receivedSerial: byProject((p) => `JDG-R-010${suffix(p)}`),
  receivedCertificate: byProject((p) => `DCR/JRN/2026/01${suffix(p)}`),
} as const;
