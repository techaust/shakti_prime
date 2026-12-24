// FN5's journeys (`e2e/expense-approval.spec.ts`) and their seed (`e2e/setup/expense-approval.ts`):
// the claims of company 1's journey people, per project, each found by its total, which no other
// journey uses. The test limit of the job line is the seed's own, never `WORKSHOP_DEFAULTS`; every
// figure is a test value for these journeys alone, never a client's.
import type { ProjectName } from './users';

/** Per project, a rupee more on each claim, so the three projects' claims never meet. */
const OFFSET: Record<ProjectName, number> = { 'desktop-light': 0, 'desktop-dark': 1, phone: 2 };

const rupees = (value: number) => value.toFixed(2);

export const EXPENSE_APPROVAL_JOURNEY = {
  entityId: 1,
  /** The person who claims (the HR journeys' asker) and her manager (the team lead). */
  claimant: 'Neha Saini',
  manager: 'Rakesh Choudhary',
  /** The job the job line is for, the seed's own. */
  job: {
    customer: 'Journey expense customer',
    village: 'Journey expense village',
    orderNo: 'JRN/SO/2098-99/0091',
    projectNo: 'JRN/PRJ/2098-99/0091',
  },
  /** The job line's test limit and amount: 250 over it. */
  testLimit: '1000.00',
  jobLine: '1250.00',
  /** The claim the manager and then Accounts approve: the job line and an office line. */
  approve: (p: ProjectName) => ({
    office: rupees(180 + OFFSET[p]),
    total: rupees(1430 + OFFSET[p]),
  }),
  /** The claim Accounts reject, and the reason the person then reads. */
  reject: (p: ProjectName) => ({ total: rupees(640 + OFFSET[p]) }),
  rejectReason: 'The bill is for a personal trip',
  /** A claim turned down whose second receipt of three the file checks refused since. */
  unread: (p: ProjectName) => ({
    lines: [rupees(300), rupees(310 + OFFSET[p]), rupees(320)],
    total: rupees(930 + OFFSET[p]),
  }),
  /** The manager's own claim, which he cannot approve. */
  own: (p: ProjectName) => ({ total: rupees(320 + OFFSET[p]) }),
  /** The approved claim of last month that desktop-light pays, and the month paid before it. */
  lastMonth: { total: '2222.00' },
  /** A claim left over from the month before those two: it is paid with last month, or on its own. */
  leftOver: { total: '1333.50' },
  paidMonth: { total: '1111.00' },
} as const;

/** `1430.00` as the screens show it: `₹1,430.00`. */
export function shownRupees(amount: string): string {
  const [whole = '0', paise = '00'] = amount.split('.');
  return `₹${Number(whole).toLocaleString('en-IN')}.${paise}`;
}
