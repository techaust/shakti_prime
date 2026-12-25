import {
  newId,
  type JobCostGroupDto,
  type JobCostRowDto,
  type JobCostSheetDto,
  type PermissionGrant,
} from '@shakti/contracts';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { pageMarkup } from '../../../../screens/render-page';

// Job costs and one job, drawn from stand-in answers: a job without a budget is never called over
// it, one without a bill has no margin, and an older link still answers.

const caller = vi.hoisted((): { principal: unknown } => ({ principal: undefined }));
const costs = vi.hoisted(() => ({
  listJobCosts: vi.fn(),
  listJobsOverBudget: vi.fn(),
  readJobCostSummary: vi.fn(),
  getJobCost: vi.fn(),
}));

vi.mock('next/navigation', () => ({
  notFound: () => {
    throw new Error('not found');
  },
  redirect: (to: string) => {
    throw new Error(`to ${to}`);
  },
  usePathname: () => '/finance/job-costs',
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
vi.mock('../../../../actions/job-costs', () => costs);

const { default: ListPage } = await import('./page');
const { default: JobPage } = await import('./[orderId]/page');

const grants = (scope: 'entity' | 'all'): PermissionGrant[] => [
  { key: 'finance.cost.read', scope },
  { key: 'finance.read', scope },
  { key: 'crm.account.read', scope: 'entity' },
  { key: 'projects.read', scope: 'entity' },
];
function as(scope: 'entity' | 'all'): void {
  caller.principal = { id: newId(), kind: 'user', entityIds: [1], permissions: grants(scope) };
}
const ok = <T,>(data: T) => Promise.resolve({ ok: true, data });
const amounts = {
  material: '212000.00',
  labour: '14000.00',
  expense: '1850.00',
  warranty: '0.00',
  other: '2500.00',
};
const rollup: JobCostRowDto['rollup'] = {
  costs: amounts,
  totalCost: '230350.00',
  budget: '198000.00',
  variance: '14000.00',
  revenue: '268000.00',
  margin: '37650.00',
  marginShareBp: 1405,
  noRevenue: false,
  credited: false,
  budgetIncomplete: false,
};
const job: JobCostRowDto = {
  orderId: newId(),
  entityId: 1,
  soNo: 'SO-1148',
  state: 'dispatched',
  confirmedAt: '2026-12-02T06:00:00.000Z',
  projectId: newId(),
  projectNo: 'PRJ-1148',
  customerName: 'Rameshwar Lal',
  segment: 'farmer_pumps',
  rollup,
};
const group = (over: Partial<JobCostGroupDto>): JobCostGroupDto => ({
  key: 'farmer_pumps',
  name: null,
  jobs: 8,
  costs: amounts,
  totalCost: '1690000.00',
  budget: '1500000.00',
  budgetedMaterial: '1500000.00',
  variance: '0.00',
  revenue: '2046000.00',
  margin: '356000.00',
  marginShareBp: 1740,
  noRevenueJobs: 1,
  creditedJobs: 0,
  budgetIncompleteJobs: 0,
  ...over,
});
const page = (items: JobCostRowDto[], more: Record<string, unknown> = {}) =>
  ok({
    entityId: 1,
    from: '2026-12-01',
    to: '2026-12-31',
    items,
    nextCursor: null,
    jobsOver: items.length,
    jobs: 8,
    ...more,
  });
const summary = (groups: JobCostGroupDto[], by = 'segment') =>
  ok({
    entityId: 1,
    entityIds: [1],
    from: '2026-12-01',
    to: '2026-12-31',
    by,
    groups,
    total: group({ key: 'total' }),
  });
const list = async (query: Record<string, string> = {}) =>
  pageMarkup(await ListPage({ searchParams: Promise.resolve(query) }));

beforeEach(() => {
  vi.clearAllMocks();
  as('entity');
  costs.listJobsOverBudget.mockReturnValue(page([job]));
  costs.listJobCosts.mockReturnValue(page([job]));
  costs.readJobCostSummary.mockReturnValue(summary([group({})]));
});

describe('job costs', () => {
  it('says one billed job of many in the singular', async () => {
    const { ok: done, data } = await summary([]);
    costs.readJobCostSummary.mockResolvedValue({
      ok: done,
      data: { ...data, total: group({ key: 'total', noRevenueJobs: 7 }) },
    });
    const text = (await list()).replaceAll(/<[^>]*>/g, '');
    expect(text).toContain('1 of 8 jobs is billed: ₹20,46,000.00 without GST');
    expect(text).toContain('margin of ₹3,56,000.00 on it (17.40%)');
  });

  it('opens on the jobs over their budget, under what the whole period made', async () => {
    const text = await list();
    expect(text).toContain('7 of 8 jobs are billed: ₹20,46,000.00 without GST');
    expect(text.replaceAll(/<[^>]*>/g, '')).toContain('margin of ₹3,56,000.00 on those (17.40%)');
    expect(text).toContain('Rameshwar Lal');
    expect(text).toContain('SO-1148, PRJ-1148');
    expect(text).toContain('of ₹1,98,000.00');
    expect(text).toContain('₹14,000.00 over');
    expect(text).toContain('₹37,650.00');
    expect(text).toContain('14.05%');
    expect(costs.listJobCosts).not.toHaveBeenCalled();
  });

  it('never calls a job without a full budget over it, and shows no margin without a bill', async () => {
    costs.listJobCosts.mockReturnValue(
      page([
        {
          ...job,
          customerName: null,
          segment: null,
          rollup: {
            ...rollup,
            budget: null,
            variance: null,
            budgetIncomplete: true,
            revenue: '0.00',
            margin: '-230350.00',
            marginShareBp: null,
            noRevenue: true,
          },
        },
        { ...job, orderId: newId(), rollup: { ...rollup, budgetIncomplete: true } },
      ]),
    );
    const text = await list({ view: 'jobs' });
    expect(text).toContain('No budget');
    expect(text).toContain('The budget is incomplete');
    expect(text).not.toContain('₹14,000.00 over');
    expect(text).toContain('Not billed yet');
    expect(text).not.toContain('-₹2,30,350.00');
    expect(text).toContain('Not shown to you');
    expect(text).toContain('No business line');
  });

  it('names a cancelled job, and never says that it is still to be billed', async () => {
    const unbilled = { ...rollup, revenue: '0.00', marginShareBp: null, noRevenue: true };
    costs.listJobCosts.mockReturnValue(page([{ ...job, state: 'cancelled', rollup: unbilled }]));
    // The filter lists every status, so the row alone is read.
    const row = (await list({ view: 'jobs' })).split('Rameshwar Lal')[1] ?? '';
    expect(row).toContain('Cancelled');
    expect(row).toContain('Nothing is billed now');
    expect(row).not.toContain('Not billed yet');
    expect(row).not.toContain('Once it is billed');
  });

  it('calls a job credited in full that, never not billed yet, in its row and in the totals', async () => {
    const credited = {
      ...rollup,
      revenue: '-1000.00',
      margin: '-231350.00',
      marginShareBp: null,
      noRevenue: true,
      credited: true,
    };
    costs.listJobCosts.mockReturnValue(page([{ ...job, rollup: credited }]));
    const jobs = await list({ view: 'jobs' });
    expect(jobs).toContain('Credited in full');
    expect(jobs).toContain('Nothing is billed now');
    expect(jobs).not.toContain('Not billed yet');
    expect(jobs).not.toContain('₹1,000.00');
    // Of eight jobs in a line one is not billed yet and two were credited; in another line all were.
    costs.readJobCostSummary.mockReturnValue(
      summary([
        group({ noRevenueJobs: 3, creditedJobs: 2 }),
        group({ key: 'none', jobs: 1, noRevenueJobs: 1, creditedJobs: 1, marginShareBp: null }),
      ]),
    );
    const lines = await list({ view: 'segment' });
    expect(lines).toContain('1 not billed yet');
    expect(lines).toContain('2 credited in full');
    expect(lines).toContain('1 credited in full');
    expect(lines).toContain('Nothing is billed now');
    // A period whose every bill was credited says so, in place of "not billed yet".
    const { ok: done, data } = await summary([]);
    costs.readJobCostSummary.mockResolvedValue({
      ok: done,
      data: { ...data, total: group({ key: 'total', noRevenueJobs: 8, creditedJobs: 1 }) },
    });
    expect(await list()).toContain('8 jobs, with nothing billed on them now.');
  });

  it('applies the period and the filters, and keeps them on the tabs and in Load more', async () => {
    costs.listJobCosts.mockReturnValue(page([job], { nextCursor: 'next' }));
    const text = await list({ view: 'jobs', period: '2025-01', state: 'dispatched' });
    expect(costs.listJobsOverBudget).toHaveBeenCalledWith(
      expect.objectContaining({ state: 'dispatched', limit: 1 }),
    );
    expect(text).toContain('href="/finance/job-costs?view=jobs&state=dispatched&show=2"');
    expect(text).toContain('href="/finance/job-costs?view=segment&state=dispatched"');
  });

  it('finds jobs by customer or order number under both lists, and says when none is found', async () => {
    const found = await list({ q: ' lal ' });
    expect(costs.listJobsOverBudget).toHaveBeenLastCalledWith(
      expect.objectContaining({ q: 'lal' }),
    );
    expect(found).toContain('Customer or number');
    expect(found).toContain('href="/finance/job-costs?view=jobs&q=lal"');
    costs.listJobCosts.mockReturnValue(page([]));
    const none = await list({ view: 'jobs', q: 'zzz' });
    expect(costs.listJobCosts).toHaveBeenLastCalledWith(expect.objectContaining({ q: 'zzz' }));
    expect(none).toContain('No job found for “zzz”');
    expect(none).not.toContain('No order was confirmed');
    // The totals hold the whole period, so there is nothing to search there.
    expect(await list({ view: 'segment', q: 'lal' })).not.toContain('Customer or number');
  });

  it('takes an older link that names two days to the same days', async () => {
    await expect(
      list({ view: 'segment', from: '2025-01-01', to: '2025-03-31', company: '1' }),
    ).rejects.toThrow('to /finance/job-costs?view=segment&period=2025-01-01_2025-03-31');
  });

  it('adds jobs up by business line and by engineer, each row a way to its jobs', async () => {
    const lines = await list({ view: 'segment' });
    expect(lines).toContain('Farmer pumps');
    expect(lines).toContain('href="/finance/job-costs?view=jobs&segment=farmer_pumps"');
    expect(lines).toContain('1 not billed yet');
    expect(lines).toContain('₹15,00,000.00');
    expect(lines).toContain('As planned');
    const engineer = newId();
    costs.readJobCostSummary.mockReturnValue(
      summary([group({ key: engineer, name: 'Ravi Meena' }), group({ key: 'none' })], 'engineer'),
    );
    const engineers = await list({ view: 'engineer' });
    expect(engineers).toContain('Ravi Meena');
    expect(engineers).toContain('No engineer visited');
    expect(engineers).toContain(`href="/finance/job-costs?view=jobs&engineer=${engineer}"`);
    expect(engineers).toContain('may not add up to all jobs');
    // That engineer's jobs name the engineer among the filters.
    expect(await list({ view: 'jobs', engineer })).toContain('Ravi Meena');
  });

  it('shows the companies only to a reader of every company', async () => {
    expect(await list({ view: 'company' })).not.toContain('By company');
    as('all');
    costs.readJobCostSummary.mockReturnValue(summary([group({ key: '1' })], 'company'));
    const text = await list({ view: 'company' });
    expect(text).toContain('By company');
    expect(costs.readJobCostSummary).toHaveBeenLastCalledWith({ by: 'company' });
  });

  it('says why it is empty, and keeps its tabs when a read failed', async () => {
    costs.listJobsOverBudget.mockReturnValue(page([]));
    expect(await list()).toContain('No job is over its budget');
    costs.listJobsOverBudget.mockReturnValue(page([], { jobs: 0 }));
    const none = await list();
    expect(none).toContain('No order was confirmed in this period');
    expect(none).toContain('href="/finance/job-costs?view=jobs&period=last12"');
    expect(await list({ state: 'closed' })).toContain('No job matches');
    costs.listJobsOverBudget.mockResolvedValue({ ok: false, error: 'internal', reference: 'AB1' });
    const failed = await list();
    expect(failed).toContain('The job costs did not load');
    expect(failed).toContain('AB1');
    expect(failed).toContain('By engineer');
  });
});

describe('one job', () => {
  const entry = {
    id: newId(),
    type: 'material' as const,
    amount: '212000.00',
    incurredOn: '2026-12-04',
    source: 'stock_movement' as const,
    sourceId: newId(),
    projectId: null,
    dispatchNo: 7,
    chargeKind: null,
    chargeNote: null,
    reversal: false,
    warrantyClaimNo: null,
    expenseClaimId: null,
    expenseCategory: null,
  };
  const sheet: JobCostSheetDto = {
    orderId: job.orderId,
    entityId: 1,
    soNo: 'SO-1148',
    state: 'dispatched',
    confirmedAt: '2026-12-02T06:00:00.000Z',
    customerName: 'Rameshwar Lal',
    segment: 'farmer_pumps',
    projects: [{ id: newId(), projectNo: 'PRJ-1148', state: 'open' }],
    engineers: [{ id: newId(), name: 'Vikram Yadav' }],
    budget: { amount: '198000.00', uncostedItems: 0, takenAt: '2026-12-02T06:00:00.000Z' },
    entries: [entry],
    entriesCut: false,
    vouchers: [
      {
        id: newId(),
        kind: 'credit_note',
        voucherNo: 'CN-7',
        voucherDate: '2026-12-10',
        taxableValue: '5000.00',
      },
    ],
    rollup,
  };
  const one = async (query: Record<string, string> = {}, orderId: string = job.orderId) =>
    pageMarkup(
      await JobPage({
        params: Promise.resolve({ orderId }),
        searchParams: Promise.resolve(query),
      }),
    );
  beforeEach(() => {
    costs.getJobCost.mockReturnValue(ok(sheet));
  });

  it('says how it did, where the money went and where each cost came from', async () => {
    const text = await one();
    expect(text).toContain('Over budget');
    expect(text).toContain('14.05% of what was billed');
    expect(text).toContain('₹14,000.00 over the budget of ₹1,98,000.00');
    expect(text).toContain('Goods sent on dispatch 7');
    expect(text).toContain('Where the money went');
    // A kind of cost with nothing in it has no bar.
    expect(text).not.toContain('Warranty');
    expect(text).toContain('Credit note CN-7');
    expect(text).toContain('-₹5,000.00');
    expect(text).toContain('Vikram Yadav');
    expect(text).toContain(`href="/orders/1/${job.orderId}"`);
    expect(text).toContain('Open the project');
  });

  it('has no margin without a bill, and is not over without a budget', async () => {
    costs.getJobCost.mockReturnValue(
      ok({
        ...sheet,
        projects: [],
        engineers: [],
        budget: null,
        entries: [],
        vouchers: [],
        rollup: {
          ...rollup,
          budget: null,
          variance: null,
          budgetIncomplete: true,
          noRevenue: true,
          marginShareBp: null,
        },
      }),
    );
    const text = await one();
    expect(text).toContain('It shows once Tally has the invoice');
    expect(text).toContain('This order has no budget');
    expect(text).not.toContain('Over budget');
    expect(text).not.toContain('Open the project');
    expect(text).toContain('No engineer has visited this job yet.');
  });

  it('says that a job was credited in full, with no margin on it', async () => {
    costs.getJobCost.mockReturnValue(
      ok({
        ...sheet,
        rollup: {
          ...rollup,
          revenue: '0.00',
          marginShareBp: null,
          noRevenue: true,
          credited: true,
        },
      }),
    );
    const text = await one();
    expect(text).toContain('Credited in full');
    expect(text).toContain('Nothing is billed on it now');
    expect(text).not.toContain('It shows once Tally has the invoice');
  });

  it('shows the newest fifty costs, and all of them on a press', async () => {
    const entries = Array.from({ length: 60 }, (_, i) => ({
      ...entry,
      id: newId(),
      dispatchNo: i + 1,
    }));
    costs.getJobCost.mockReturnValue(ok({ ...sheet, entries }));
    const first = await one();
    expect(first).toContain('Show all 60 costs');
    expect(first).toContain('Goods sent on dispatch 60');
    expect(first).not.toContain('Goods sent on dispatch 10<');
    const all = await one({ show: 'all' });
    expect(all).toContain('Goods sent on dispatch 10<');
    expect(all).not.toContain('Show all');
  });

  it('is not there for an order the person does not read, or no order', async () => {
    costs.getJobCost.mockResolvedValue({ ok: false, error: 'order_missing' });
    await expect(one()).rejects.toThrow('not found');
    await expect(one({}, 'nothing')).rejects.toThrow('not found');
    costs.getJobCost.mockResolvedValue({ ok: false, error: 'internal' });
    expect(await one()).toContain('This job did not load');
  });
});
