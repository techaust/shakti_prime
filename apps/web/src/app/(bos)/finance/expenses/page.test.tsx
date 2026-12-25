import {
  newId,
  type ExpenseApprovalClaimDto,
  type ExpenseApprovalRowDto,
  type PermissionGrant,
} from '@shakti/contracts';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { pageMarkup } from '../../../../screens/render-page';

// Expense claims, one claim and Pay a month, drawn from stand-in answers: what each says with
// much, little and nothing on it and with a read that failed, and to whom a button is offered.
// The reads and the commands are proved on the database (`expense-approval.test.ts`).

const caller = vi.hoisted((): { principal: unknown } => ({ principal: undefined }));
const actions = vi.hoisted(() => ({
  listExpenseClaims: vi.fn(),
  countExpenseClaims: vi.fn(),
  readExpenseClaim: vi.fn(),
  listExpenseReimbursements: vi.fn(),
  previewExpenseReimbursement: vi.fn(),
  managerApproveExpenseClaim: vi.fn(),
  accountsApproveExpenseClaim: vi.fn(),
  rejectExpenseClaim: vi.fn(),
  reimburseExpenses: vi.fn(),
  exportExpenseReimbursement: vi.fn(),
  exportExpensesToPay: vi.fn(),
}));

vi.mock('next/navigation', () => ({
  notFound: () => {
    throw new Error('not found');
  },
  redirect: (to: string) => {
    throw new Error(`to ${to}`);
  },
  usePathname: () => '/finance/expenses',
  useRouter: () => ({}),
  useSearchParams: () => new URLSearchParams(),
}));
vi.mock(
  'next-intl/server',
  async () => (await import('../../../../screens/render-page')).serverWords,
);
vi.mock('../../../../auth/current-principal', () => ({
  currentSession: () =>
    Promise.resolve({
      principal: caller.principal,
      access: { entities: [{ entityId: 1, entityName: 'Shakti Supreme' }] },
    }),
}));
vi.mock('../../../../actions/expense-approval', () => actions);
vi.mock('../../../../actions/files', () => ({ openFile: vi.fn() }));

const { default: ClaimsPage } = await import('./page');
const { default: ClaimPage } = await import('./[id]/page');
const { default: PayPage } = await import('./reimbursements/page');

function as(...permissions: PermissionGrant[]): void {
  caller.principal = { id: newId(), kind: 'user', entityIds: [1], permissions };
}
const APPROVES: PermissionGrant = { key: 'finance.expense.approve', scope: 'team' };
const PAYS: PermissionGrant = { key: 'finance.payment.write', scope: 'entity' };

const ok = <T,>(data: T) => Promise.resolve({ ok: true, data });
const id = newId();
const ROW: ExpenseApprovalRowDto = {
  id,
  entityId: 1,
  person: 'Vikram Yadav',
  state: 'submitted',
  submittedAt: '2026-12-22T05:00:00.000Z',
  total: '2640.00',
  categories: ['food', 'fuel'],
  overLimitLines: 0,
  withinLimits: false,
  mine: false,
};
const claims = async (query: Record<string, string> = {}) =>
  pageMarkup(await ClaimsPage({ searchParams: Promise.resolve(query) }));

beforeEach(() => {
  vi.clearAllMocks();
  as(APPROVES);
  actions.countExpenseClaims.mockReturnValue(
    ok({
      entityId: 1,
      waiting: { claims: 1, total: '2640.00' },
      others: { claims: 0, total: '0.00' },
      toPay: { claims: 3, total: '3780.00' },
    }),
  );
  actions.listExpenseClaims.mockReturnValue(ok({ items: [ROW], nextCursor: null }));
});

describe('Expense claims', () => {
  it('opens on what waits for the reader, with whose turn it is and the sum', async () => {
    const page = await claims();
    expect(actions.listExpenseClaims).toHaveBeenCalledWith(
      expect.objectContaining({ view: 'waiting' }),
    );
    expect(page).toContain('Vikram Yadav');
    expect(page).toContain('Food, Fuel');
    expect(page).toContain('Your turn, as the manager');
    expect(page).toContain('Total, 1 claim');
  });

  it('approves on the row only a claim whose every spend is within a limit', async () => {
    const unset = await claims();
    expect(unset).toContain('No limit set');
    expect(unset).toContain('Open the claim of Vikram Yadav');
    expect(unset).not.toContain('Approve the claim of');
    actions.listExpenseClaims.mockReturnValue(
      ok({ items: [{ ...ROW, withinLimits: true }], nextCursor: null }),
    );
    expect(await claims()).toContain('Approve the claim of Vikram Yadav');
    actions.listExpenseClaims.mockReturnValue(
      ok({ items: [{ ...ROW, overLimitLines: 1 }], nextCursor: null }),
    );
    const over = await claims();
    expect(over).toContain('1 spend over the limit');
    expect(over).not.toContain('Approve the claim of');
  });

  it('opens on the claims to be paid for whoever only pays, with Pay a month', async () => {
    expect(await claims()).not.toContain('Pay a month');
    as(PAYS);
    const page = await claims();
    expect(actions.listExpenseClaims).toHaveBeenLastCalledWith(
      expect.objectContaining({ view: 'approved' }),
    );
    expect(page).toContain('Pay a month');
    expect(page).not.toContain('Waits for you');
  });

  it('shows a state in place of a tab, from the filter or an address of before', async () => {
    actions.listExpenseClaims.mockReturnValue(ok({ items: [], nextCursor: null }));
    const page = await claims({ state: 'rejected' });
    expect(actions.listExpenseClaims).toHaveBeenLastCalledWith(
      expect.objectContaining({ view: 'rejected' }),
    );
    expect(page).toContain('No claim here: Turned down');
    await expect(claims({ view: 'rejected' })).rejects.toThrow(
      'to /finance/expenses?state=rejected',
    );
  });

  it('finds claims by a name, with counts of what is found, and says when none is', async () => {
    const page = await claims({ q: 'vikram', state: 'rejected' });
    expect(actions.listExpenseClaims).toHaveBeenLastCalledWith(
      expect.objectContaining({ view: 'rejected', q: 'vikram' }),
    );
    expect(actions.countExpenseClaims).toHaveBeenLastCalledWith({ entityId: 1, q: 'vikram' });
    expect(page).toContain('Name of a person');
    // The tabs keep the search, and so does the way into a claim.
    expect(page).toContain('/finance/expenses?view=others&q=vikram');
    expect(page).toContain(`/finance/expenses/${id}?state=rejected&q=vikram`);
    actions.listExpenseClaims.mockReturnValue(ok({ items: [], nextCursor: null }));
    const none = await claims({ q: 'zzz' });
    expect(none).toContain('No claim found for “zzz”');
    expect(none).toContain('Clear the search');
  });

  it('keeps the page when the list or the counts did not load', async () => {
    actions.listExpenseClaims.mockResolvedValue({ ok: false, error: 'internal' });
    actions.countExpenseClaims.mockResolvedValue({ ok: false, error: 'internal' });
    const page = await claims();
    expect(page).toContain('The claims did not load');
    expect(page).toContain('Try again');
    expect(page).toContain('With others');
  });

  it('is not there without a part in claims', async () => {
    as({ key: 'finance.read', scope: 'entity' });
    await expect(claims()).rejects.toThrow('not found');
  });
});

const LINE: ExpenseApprovalClaimDto['lines'][number] = {
  id: newId(),
  category: 'food',
  spentOn: '2026-12-19',
  amount: '310.00',
  description: 'Lunch on the site',
  receiptFileId: newId(),
  project: null,
  overLimit: true,
  policyLimit: '250.00',
  overBy: '60.00',
};
const CLAIM: ExpenseApprovalClaimDto = {
  id,
  entityId: 1,
  person: 'Vikram Yadav',
  goesTo: ['Meena Joshi'],
  state: 'submitted',
  total: '310.00',
  submittedAt: '2026-12-22T05:00:00.000Z',
  managerApproval: null,
  accountsApproval: null,
  rejection: null,
  reimbursedAt: null,
  mine: false,
  can: { managerApprove: true, accountsApprove: false, reject: true },
  lines: [LINE],
};
const claim = async (change: Partial<ExpenseApprovalClaimDto> = {}, query = {}) => {
  actions.readExpenseClaim.mockReturnValue(ok({ ...CLAIM, ...change }));
  return pageMarkup(
    await ClaimPage({ params: Promise.resolve({ id }), searchParams: Promise.resolve(query) }),
  );
};
const none = { managerApprove: false, accountsApprove: false, reject: false };

describe('one expense claim', () => {
  it('says whose turn it is, and has Approve with the sum and Turn down', async () => {
    const page = await claim();
    expect(page).toContain('This claim waits for you');
    expect(page).toContain('Once you approve it, it goes to Accounts for payment.');
    expect(page).toContain('Approve ₹310.00');
    expect(page).toContain('Turn down');
    expect(page).toContain('₹60.00 over the limit of ₹250.00');
    expect(page).toContain('Food on 19-12-2026, ₹310.00');
  });

  it('offers no step to a reader who may take none, and says whom it waits for', async () => {
    const own = await claim({ mine: true, can: none });
    expect(own).toContain('This is your own claim, so someone else decides it.');
    expect(own).not.toContain('Approve ₹');
    expect(own).not.toContain('Turn down');
    expect(await claim({ can: none })).toContain('This claim waits for Meena Joshi');
    expect(await claim({ goesTo: [], can: none })).not.toContain('Meena Joshi');
    expect(await claim({ state: 'manager_approved', can: none })).toContain(
      'This claim waits for Accounts',
    );
  });

  it('says how a decided claim ended', async () => {
    const down = await claim({
      state: 'rejected',
      can: none,
      rejection: { by: 'Pooja', at: '2026-12-23T05:00:00.000Z', reason: 'The bill is not clear' },
    });
    expect(down).toMatch(/Turned down by Pooja on <time[^>]*>23-12-2026<\/time>/);
    expect(down).toContain('The bill is not clear');
    expect(await claim({ state: 'approved', can: none })).toContain('Approved, to be paid');
  });

  it('leads back to the list as it was', async () => {
    expect(await claim({}, { state: 'rejected' })).toContain(
      'href="/finance/expenses?state=rejected"',
    );
  });

  it('is not there when it is not to be read, and says so when it did not load', async () => {
    const page = () =>
      ClaimPage({ params: Promise.resolve({ id }), searchParams: Promise.resolve({}) });
    actions.readExpenseClaim.mockResolvedValue({ ok: false, error: 'expense_claim_missing' });
    await expect(page()).rejects.toThrow('not found');
    actions.readExpenseClaim.mockResolvedValue({ ok: false, error: 'internal' });
    expect(await pageMarkup(await page())).toContain('This claim did not load');
  });
});

describe('Pay a month', () => {
  const preview = (change: object) =>
    ok({
      entityId: 1,
      month: '2026-11',
      monthEnd: '2026-11-30',
      open: false,
      paid: false,
      claimCount: 0,
      total: '0.00',
      fingerprint: 'abcdefghijkl',
      claims: [],
      ...change,
    });
  const TO_PAY = {
    claimCount: 3,
    total: '4380.00',
    claims: [{ id, person: 'Harish', approvedAt: '2026-11-12T05:00:00.000Z', total: '1640.00' }],
  };
  const pay = async (query = {}) =>
    pageMarkup(await PayPage({ searchParams: Promise.resolve(query) }));
  /** The month asked first is the one shown; the second is the month still running. */
  const months = (shown: object, running: object) => {
    actions.previewExpenseReimbursement
      .mockReturnValueOnce(preview(shown))
      .mockReturnValueOnce(preview(running));
  };

  beforeEach(() => {
    vi.useFakeTimers({ now: new Date('2026-12-23T06:00:00.000Z'), toFake: ['Date'] });
    as(APPROVES, PAYS);
    actions.listExpenseReimbursements.mockReturnValue(ok({ runs: [] }));
    return () => {
      vi.useRealTimers();
    };
  });

  it('opens on the last month that is over, with who is paid what', async () => {
    months(TO_PAY, { claimCount: 5, total: '8160.00' });
    const page = await pay();
    expect(actions.previewExpenseReimbursement).toHaveBeenNthCalledWith(1, {
      entityId: 1,
      month: '2026-11',
    });
    expect(page).toContain('Claims of November 2026');
    expect(page).toContain('Shakti Supreme. 3 approved claims, ₹4,380.00 in all.');
    expect(page).toContain('Pay ₹4,380.00');
    expect(page).toContain('Harish');
    expect(page).toContain('And 2 more claims, counted in the total.');
    // The month still running counts the ones above again, and says so.
    expect(page).toContain(
      '5 approved claims, ₹8,160.00, counting those above that are not paid yet.',
    );
    expect(page.replaceAll(/<[^>]*>/g, '')).toContain('The month can be paid from 01-01-2027.');
    expect(page).toContain('No month has been paid yet.');
    // The list to pay from is for whoever may take files.
    expect(page).not.toContain('Download');
    as(APPROVES, PAYS, { key: 'reports.export', scope: 'team' });
    months(TO_PAY, {});
    expect(await pay()).toContain('Download the list');
  });

  it('has nothing to press for a month with nothing to pay, and the file of a paid one', async () => {
    months({}, {});
    const nothing = await pay();
    expect(nothing).toContain('Nothing to pay for this month');
    expect(nothing).not.toContain('Pay ₹');
    expect(nothing).not.toContain('so far');
    months({ paid: true }, {});
    actions.listExpenseReimbursements.mockReturnValue(
      ok({
        runs: [
          {
            id,
            entityId: 1,
            monthEnd: '2026-11-30',
            claimCount: 6,
            total: '11240.00',
            createdAt: '2026-12-02T05:00:00.000Z',
          },
        ],
      }),
    );
    const paid = await pay();
    expect(paid).toContain('This month is paid');
    expect(paid).toMatch(
      /Shakti Supreme\. 6 claims, ₹11,240\.00 in all, paid on <time[^>]*>02-12-2026<\/time>\./,
    );
    expect(paid).toContain('Download the list');
    expect(paid).not.toContain('Pay ₹');
  });

  it('is only for whoever pays', async () => {
    as(APPROVES);
    await expect(pay()).rejects.toThrow('not found');
  });
});
