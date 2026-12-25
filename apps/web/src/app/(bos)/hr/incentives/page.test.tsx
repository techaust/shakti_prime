import {
  newId,
  type IncentiveMonthSummaryDto,
  type IncentivePayeeWaitDto,
  type IncentiveStatementDto,
  type IncentiveStatementLineDto,
  type PermissionGrant,
} from '@shakti/contracts';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { afterAll, beforeEach, describe, expect, it, vi } from 'vitest';
import en from '../../../../../messages/en.json';
import { pageMarkup } from '../../../../screens/render-page';

// Incentives for HR and the Executive, drawn from stand-in answers: the month that waits and one
// that is confirmed, the staff and the partners by name, one statement, and each of them with
// nothing and with a read that failed. The reads are proved on the database (`incentive-reads`).

const caller = vi.hoisted((): { principal: unknown } => ({ principal: undefined }));
const actions = vi.hoisted(() => ({
  listIncentiveMonths: vi.fn(),
  listIncentivePayees: vi.fn(),
  readIncentiveMonthSummary: vi.fn(),
  readIncentiveStatement: vi.fn(),
  confirmIncentiveMonth: vi.fn(),
  cancelIncentive: vi.fn(),
}));

vi.mock('next/navigation', () => ({
  notFound: () => {
    throw new Error('not found');
  },
  redirect: (to: string) => {
    throw new Error(`to ${to}`);
  },
  usePathname: () => '/hr/incentives',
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
      access: {
        entities: [
          { entityId: 1, entityName: 'Shakti Supreme' },
          { entityId: 3, entityName: 'Agro Solar Hub' },
        ],
      },
    }),
}));
vi.mock('../../../../actions/incentives', () => actions);
vi.mock('../../../../actions/reports', () => ({ exportReport: vi.fn() }));

const { default: IncentivesPage } = await import('./page');

vi.useFakeTimers({ toFake: ['Date'], now: new Date('2026-12-23T06:00:00.000Z') });
afterAll(() => {
  vi.useRealTimers();
});

const HR: PermissionGrant[] = [
  { key: 'hr.incentive.read', scope: 'all' },
  { key: 'hr.incentive.manage', scope: 'all' },
  { key: 'reports.read', scope: 'team' },
  { key: 'reports.export', scope: 'team' },
];
const as = (permissions: PermissionGrant[], entityIds = [1, 3]) => {
  caller.principal = { id: newId(), kind: 'user', entityIds, permissions };
};
const ok = <T,>(data: T) => Promise.resolve({ ok: true, data });
const refused = () => Promise.resolve({ ok: false, error: 'internal' });
const page = async (query: Record<string, string> = {}) =>
  pageMarkup(await IncentivesPage({ searchParams: Promise.resolve(query) }));

const totals = (earned: string, released: string, waiting: string, withdrawn = '0.00') => ({
  earned,
  released,
  waiting,
  withdrawn,
});
const summary = (over: Partial<IncentiveMonthSummaryDto> = {}): IncentiveMonthSummaryDto => ({
  month: '2026-11',
  closed: true,
  confirmed: false,
  totals: totals('22744.00', '13050.00', '9694.00'),
  before: { month: '2026-10', totals: totals('20910.00', '20910.00', '0.00') },
  payees: { person: 2, partner: 1 },
  onConfirm: { people: 2, amount: '5074.00' },
  ...over,
});
const payee = (over: Partial<IncentivePayeeWaitDto>): IncentivePayeeWaitDto => ({
  id: newId(),
  name: 'Pooja Sharma',
  leftOn: null,
  totals: totals('2764.00', '0.00', '2764.00'),
  waitsFor: { month: true, orders: 0, settled: 0 },
  ...over,
});
const listed = (rows: IncentivePayeeWaitDto[], nextCursor: string | null = null) =>
  ok({ count: rows.length, rows, nextCursor });

beforeEach(() => {
  vi.clearAllMocks();
  as(HR);
  actions.listIncentiveMonths.mockReturnValue(
    ok({
      entityId: 1,
      months: [
        { month: '2026-11', confirmed: false },
        { month: '2026-10', confirmed: true },
      ],
    }),
  );
  actions.readIncentiveMonthSummary.mockReturnValue(ok(summary()));
  actions.listIncentivePayees.mockReturnValue(
    listed([
      payee({}),
      payee({
        name: 'Farhan Ali',
        totals: totals('5650.00', '4180.00', '1470.00'),
        waitsFor: { month: false, orders: 3, settled: 0 },
      }),
    ]),
  );
});

describe('a month of incentives', () => {
  it('waits for whoever confirms it, and says what that pays out', async () => {
    const html = await page();
    expect(html).toContain('November 2026 waits for you to confirm it');
    expect(html).toContain('₹5,074.00 for 2 people is released when you do.');
    expect(html).toContain('>Confirm the month<');
    expect(html).toContain('₹1,834.00 more than in October 2026');
    expect(html).toContain('₹5,074.00 for the month to be confirmed, the rest for customers');
    expect(html).toContain('December 2026 is worked out on 01-01-2027');
    expect(html).toContain('More about incentives');
  });

  it('says that nothing is worked out for the month the address asks for', async () => {
    const html = await page({ month: '2026-12' });
    expect(html).toContain('Nothing is worked out for December 2026');
    expect(html).toContain('This is November 2026.');
    expect(await page({ month: '2026-10' })).not.toContain('Nothing is worked out');
    actions.readIncentiveStatement.mockReturnValue(statement([line({})]));
    expect(await page({ month: '2026-12', payee: `person:${PAYEE}` })).toContain(
      'Nothing is worked out for December 2026',
    );
  });

  it('gives Confirm the month the whole bar of a phone, with the file under More', async () => {
    expect(await page()).toMatch(
      /<div class="mr-2 max-md:hidden"><button[^>]*><span[^>]*>Download file<\/span><\/button><\/div><button[^>]*><span[^>]*>Confirm the month</,
    );
    actions.readIncentiveMonthSummary.mockReturnValue(ok(summary({ confirmed: true })));
    const confirmed = await page();
    expect(confirmed).toContain('Download file');
    expect(confirmed).not.toContain('max-md:hidden"><button');
  });

  it('says of each person what their money waits for, and adds the list up', async () => {
    const html = await page();
    expect(actions.listIncentivePayees).toHaveBeenCalledWith({
      entityId: 1,
      month: '2026-11',
      kind: 'person',
      limit: 50,
    });
    expect(html).toContain('Your confirmation');
    expect(html).toContain('3 orders to be paid');
    expect(html).toContain('₹8,414.00');
    expect(html).toMatch(/href="\/hr\/incentives\?payee=person%3A/);
  });

  // A last day can be still to come, so nothing here says that somebody has left.
  it('says "Last day" of who is leaving, as their own page does, in the file and the help too', async () => {
    const word = en.staff.lastDay;
    expect(word).toBe('Last day');
    actions.listIncentivePayees.mockReturnValue(listed([payee({ leftOn: '2027-01-31' })]));
    expect(await page()).toContain(`>${word} 31-01-2027<`);
    actions.readIncentiveStatement.mockReturnValue(statement([line({})], { leftOn: '2027-01-31' }));
    // Its line keeps a date whole, in an element of its own.
    const words = (await page({ payee: `person:${PAYEE}` })).replaceAll(/<[^>]+>/g, '');
    expect(words).toContain(`${word} 31-01-2027.`);
    expect(en.reports.incentiveStatements.columns.leftOn).toBe(word);
    // The salary sheet's month says it on the page as well, and its file goes to the CA.
    expect(en.salarySheet.leftOn).toBe(`${word} {date}`);
    expect(en.salarySheet.file.columns.leftOn).toBe(word);
    expect(
      readFileSync(join(import.meta.dirname, '../../../../../help/hr-incentives.md'), 'utf8'),
    ).toContain(`**${word}**`);
  });

  it('finds a partner by name, without a sum of what the search left out', async () => {
    actions.listIncentivePayees.mockReturnValue(
      listed([
        payee({ name: 'Ravi Agro', waitsFor: { month: false, orders: 1, settled: 1 } }),
        payee({ name: 'Ravi Traders' }),
      ]),
    );
    const html = await page({ kind: 'partner', q: 'ravi', month: '2026-10', company: '3' });
    expect(actions.listIncentivePayees).toHaveBeenCalledWith({
      entityId: 3,
      month: '2026-10',
      kind: 'partner',
      q: 'ravi',
      limit: 50,
    });
    expect(html).toContain('1 order to be paid');
    expect(html).toContain('1 order to look at');
    expect(html).not.toContain('Together');
    expect(html).toMatch(/href="\/hr\/incentives\?company=3&month=2026-10&payee=partner%3A/);
    actions.listIncentivePayees.mockReturnValue(listed([]));
    expect(await page({ q: 'zz' })).toContain('Nobody by that name in this month');
  });

  it('has nothing to confirm once it is confirmed, nor for a reader who may not', async () => {
    as([{ key: 'hr.incentive.read', scope: 'all' }]);
    const reader = await page();
    expect(reader).toContain('November 2026 is not confirmed yet');
    expect(reader).toContain('HR or the Executive confirms it.');
    expect(reader).toContain("HR's confirmation");
    for (const word of ['Confirm the month', 'More about incentives', 'Download'])
      expect(reader, word).not.toContain(word);
    as(HR);
    actions.readIncentiveMonthSummary.mockReturnValue(ok(summary({ confirmed: true })));
    const html = await page();
    expect(html).not.toContain('Confirm the month');
    expect(html).not.toContain('waits for you to confirm it');
  });

  it('says so with no month, with nobody in it, and of each read that failed', async () => {
    actions.listIncentivePayees.mockReturnValue(refused());
    const half = await page();
    expect(half).toContain('The names did not load');
    expect(half).toContain('₹22,744.00');
    actions.readIncentiveMonthSummary.mockReturnValue(refused());
    actions.listIncentivePayees.mockReturnValue(listed([]));
    const none = await page();
    expect(none).toContain('The incentives did not load');
    expect(none).toContain('Nobody on the staff earned an incentive');
    actions.listIncentiveMonths.mockReturnValue(ok({ entityId: 1, months: [] }));
    expect(await page()).toContain('No month has been worked out yet');
    actions.listIncentiveMonths.mockReturnValue(refused());
    expect(await page()).toContain('The incentives did not load');
  });
});

const PAYEE = newId();
const line = (over: Partial<IncentiveStatementLineDto>): IncentiveStatementLineDto => ({
  accrualId: newId(),
  metric: 'orders',
  outcome: 'earned',
  releaseOn: 'order_paid',
  target: '12',
  actual: '14',
  slabPct: '100',
  rate: '250.00',
  measure: '1',
  orderId: newId(),
  orderNo: 'SO-1131',
  amount: '250.00',
  state: 'accrued',
  settledByCreditNote: false,
  ...over,
});
const statement = (
  lines: IncentiveStatementLineDto[],
  over: Partial<IncentiveStatementDto['payee']> = {},
) =>
  ok<IncentiveStatementDto>({
    entityId: 1,
    month: '2026-11',
    confirmed: true,
    payee: {
      kind: 'person',
      id: PAYEE,
      name: 'Arjun Singh',
      leftOn: null,
      phone: null,
      phoneLast4: null,
      ...over,
    },
    lines,
    totals: totals('500.00', '250.00', '250.00'),
  });

describe('one statement', () => {
  it('says how it was worked out against the target, and which order still waits', async () => {
    actions.readIncentiveStatement.mockReturnValue(
      statement([line({ state: 'released', orderNo: 'SO-1129' }), line({})]),
    );
    const html = await page({ payee: `person:${PAYEE}` });
    expect(html).toContain('Arjun Singh');
    expect(html).toContain('Staff, Shakti Supreme. November 2026.');
    expect(html).toContain('14 of 12');
    expect(html).toContain('Target reached');
    expect(html).toContain('at ₹250.00 for each order. Earned ₹500.00.');
    expect(html).toContain('₹250.00 is released.');
    expect(html).toContain('for 1 order to be paid in full');
    expect(html).toContain('Orders that are not paid in full');
    expect(html).toContain('SO-1131');
    expect(html).toContain('href="/hr/incentives"');
    expect(html).not.toContain('More about');
  });

  it('puts a commission no payment will pay out first, cancelled under More', async () => {
    const stuck = line({
      metric: null,
      settledByCreditNote: true,
      orderNo: 'SO-1119',
      amount: '1000.00',
      target: null,
      actual: null,
      slabPct: null,
      rate: null,
    });
    const partner = { kind: 'partner', name: 'Ravi Agro', phoneLast4: '4471' } as const;
    actions.readIncentiveStatement.mockReturnValue(
      statement([line({ metric: null }), stuck], partner),
    );
    const html = await page({ payee: `partner:${PAYEE}` });
    expect(html).toContain('₹1,000.00 will never be released by itself');
    expect(html).toContain('A credit note settled order SO-1119');
    expect(html).toContain('Cancel it under More, and say why.');
    expect(html).toContain('More about Ravi Agro');
    expect(html).toContain('Phone ends in 4471.');
    expect(html).toContain('href="/hr/incentives?kind=partner"');
    as([{ key: 'hr.incentive.read', scope: 'all' }]);
    const reader = await page({ payee: `partner:${PAYEE}` });
    expect(reader).toContain('HR cancels it.');
    expect(reader).not.toContain('More about');
  });

  it('says that nothing was earned, and that it did not load', async () => {
    actions.readIncentiveStatement.mockReturnValue(statement([]));
    expect(await page({ payee: `person:${PAYEE}` })).toContain('Nothing was earned in this month.');
    actions.readIncentiveStatement.mockReturnValue(refused());
    expect(await page({ payee: `person:${PAYEE}` })).toContain('The incentives did not load');
  });
});
