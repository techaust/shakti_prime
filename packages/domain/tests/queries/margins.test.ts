import {
  AGENT_ROLE_KEYS,
  newId,
  REPORT_ROWS_MAX,
  type JobCostRowDto,
  type JobCostSegmentFilter,
  type Principal,
} from '@shakti/contracts';
import { withRequestContext, type RequestContext } from '@shakti/db';
import { closeDb, principalFor, withoutIds } from '@shakti/db/testing';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { voiceSessionPrincipal } from '../../src/auth/voice-principal';
import { executeQuery } from '../../src/command/execute';
import { memoryLogger } from '../../src/ports/logger';
import { getJobCost, listJobCosts, readJobCostSummary } from '../../src/queries/finance/job-costs';
import {
  homeMargins,
  homeMarginsGroup,
  marginsPeriod,
  readsMargins,
} from '../../src/queries/home/margins';
import {
  listIncentiveMonth,
  listIncentiveMonths,
  readIncentiveStatement,
} from '../../src/queries/hr/incentives';
import {
  readIncentiveStatements,
  readJobCostsAgainstBudget,
  readJobCostVariance,
  readsEveryStatement,
} from '../../src/queries/reports/index';
import {
  chiefWithReports,
  removeMarginsData,
  seedMarginsData,
  withoutGrant,
  type MarginsData,
} from '../fixtures/margins-data';

// RP1b (docs/runs/phase6/rp1b-margins.md points 2 to 9): the job-cost variance, the incentive
// statements and the Executive home's margins. Every figure equals the list it comes from under
// the same viewer, company and period (FN6's `listJobCosts`, `getJobCost` and
// `readJobCostSummary`; HR3's `listIncentiveMonth` and `readIncentiveStatement`), on either pool;
// the totals count every job past the cap; under engineers a job counts in full under each; and
// each read is refused to everyone the grants leave out, `agent:chief` holding `reports.read`
// included. The fixture's rows sit in a year of their own (`fixtures/margins-data.ts`).

const CAP = REPORT_ROWS_MAX.job_cost_variance;
const PAYEE_CAP = REPORT_ROWS_MAX.incentive_statements;
let data: MarginsData;
/** Set once the seed has written its rows, so a failed seed leaves nothing to remove. */
let seeded = false;
let E: number;

type Ctx = Pick<RequestContext, 'tx' | 'principal' | 'entityIds'>;

/** A read as the viewer, in a read-only transaction on `app_user`'s pool or `app_reader`'s. */
function as<T>(who: Principal, read: (ctx: Ctx) => Promise<T>, reader = false): Promise<T> {
  return withRequestContext(who, {}, (ctx) => read(ctx), { readOnly: true, reader });
}

const POOLS = [false, true] as const;

/** Every job of the period as FN6's list answers it, page by page. */
async function everyJob(
  who: Principal,
  period: { from: string; to: string },
  segment?: JobCostSegmentFilter,
): Promise<JobCostRowDto[]> {
  const rows: JobCostRowDto[] = [];
  let cursor: string | null = null;
  do {
    const page = await as(who, (ctx) =>
      listJobCosts(ctx, {
        entityId: E,
        ...period,
        ...(segment === undefined ? {} : { segment }),
        ...(cursor === null ? {} : { cursor }),
      }),
    );
    rows.push(...page.items);
    cursor = page.nextCursor;
  } while (cursor !== null);
  return rows;
}

/** Everyone who must be refused a margin, a job cost or a pay figure in the company. */
function outsiders(): Principal[] {
  const voice = voiceSessionPrincipal(data.people.executive, newId(), [E]);
  if (voice === undefined) throw new Error('no voice principal');
  return [
    data.people.general_manager,
    data.people.inventory_manager,
    data.people.project_manager,
    data.people.sales_team_lead,
    principalFor('system:workers', [E]),
    ...AGENT_ROLE_KEYS.map((agent) => principalFor(agent, [E])),
    chiefWithReports(E),
    voice,
  ];
}

beforeAll(async () => {
  data = await seedMarginsData({ jobs: CAP + 1, payees: PAYEE_CAP + 1 });
  seeded = true;
  E = data.entityId;
});

afterAll(async () => {
  if (seeded) await removeMarginsData(data);
  await closeDb();
});

describe('the job-cost variance', () => {
  it('lists the jobs as FN6 lists them, each as its job sheet, with FN6’s totals, on either pool', async () => {
    for (const role of ['executive', 'accounts'] as const) {
      const who = data.people[role];
      const jobs = await everyJob(who, data.june);
      const summary = await as(who, (ctx) =>
        readJobCostSummary(ctx, { entityId: E, ...data.june, by: 'segment' }),
      );
      for (const reader of POOLS) {
        const report = await as(
          who,
          (ctx) => readJobCostVariance(ctx, { entityId: E, ...data.june }),
          reader,
        );
        expect(report, `${role} ${String(reader)}`).toMatchObject({
          report: 'job_cost_variance',
          entityId: E,
          from: data.june.from,
          to: data.june.to,
          view: 'job',
          segment: null,
          truncated: false,
          groups: [],
        });
        expect(report.rows).toEqual(jobs);
        expect(report.totals).toEqual(summary.total);
      }
      for (const row of jobs) {
        const sheet = await as(who, (ctx) =>
          getJobCost(ctx, { entityId: E, orderId: row.orderId }),
        );
        expect(row.rollup, row.soNo).toEqual(sheet.rollup);
      }
    }
    // The fixture's jobs, newest first, as the Executive reads them.
    const report = await as(data.people.executive, (ctx) =>
      readJobCostVariance(ctx, { entityId: E, ...data.june }),
    );
    const { j1, j2, j3, j4, j5, j6 } = data.jobs;
    expect(report.rows.map((r) => r.orderId)).toEqual([j6, j5, j4, j3, j2, j1]);
    const job = (id: string) => report.rows.find((r) => r.orderId === id)?.rollup;
    expect(job(j1)).toMatchObject({
      budget: '8000.00',
      variance: '1000.00',
      totalCost: '10000.00',
      revenue: '10000.00',
      margin: '0.00',
    });
    expect(job(j2)).toMatchObject({ budgetIncomplete: true, noRevenue: true });
    expect(job(j3)).toMatchObject({ budget: null, revenue: '1500.00', margin: '1000.00' });
    expect(job(j6)).toMatchObject({ revenue: '-1000.00', noRevenue: true, credited: true });
    // The revenue and the margin of J1, J3 and J5 alone: J6's credit is no part of what they were
    // billed, and the costs of J2, J4 and J6 none of what those cost.
    expect(report.totals).toMatchObject({
      jobs: 6,
      noRevenueJobs: 3,
      creditedJobs: 1,
      revenue: '14500.00',
      margin: '2500.00',
      totalCost: '16800.00',
    });
  });

  it('narrows the jobs to a business line, with that line’s totals', async () => {
    const who = data.people.executive;
    const summary = await as(who, (ctx) =>
      readJobCostSummary(ctx, { entityId: E, ...data.june, by: 'segment' }),
    );
    const pumps = await as(who, (ctx) =>
      readJobCostVariance(ctx, { entityId: E, ...data.june, segment: 'farmer_pumps' }),
    );
    expect(pumps.rows).toEqual(await everyJob(who, data.june, 'farmer_pumps'));
    expect(pumps.rows.map((r) => r.orderId)).toEqual([data.jobs.j5, data.jobs.j1]);
    expect(pumps.totals).toEqual(summary.groups.find((g) => g.key === 'farmer_pumps'));
    const none = await as(who, (ctx) =>
      readJobCostVariance(ctx, { entityId: E, ...data.june, segment: 'none' }),
    );
    expect(none.rows.map((r) => r.orderId)).toEqual([data.jobs.j4]);
    expect(none.totals).toEqual(summary.groups.find((g) => g.key === 'none'));
    // A business line with no job in the period: no rows and totals of nothing.
    const rooftop = await as(who, (ctx) =>
      readJobCostVariance(ctx, { entityId: E, ...data.june, segment: 'residential_rooftop' }),
    );
    expect(rooftop.rows).toEqual([]);
    expect(rooftop.totals).toMatchObject({ jobs: 0, revenue: '0.00', margin: '0.00' });
  });

  it('stops the rows at the cap and still counts every job in the totals', async () => {
    for (const role of ['executive', 'accounts'] as const) {
      const who = data.people[role];
      const report = await as(who, (ctx) =>
        readJobCostVariance(ctx, { entityId: E, ...data.february }),
      );
      const summary = await as(who, (ctx) =>
        readJobCostSummary(ctx, { entityId: E, ...data.february, by: 'segment' }),
      );
      expect(report.truncated).toBe(true);
      expect(report.rows).toHaveLength(CAP);
      expect(report.totals).toEqual(summary.total);
      expect(report.totals.jobs).toBe(data.capJobs);
      // The rows kept are the newest, as FN6's list pages them.
      expect(report.rows).toEqual((await everyJob(who, data.february)).slice(0, CAP));
    }
  });

  it('adds up by business line and by engineer as FN6 does; a job counts under each engineer', async () => {
    const who = data.people.executive;
    for (const view of ['segment', 'engineer'] as const) {
      const report = await as(who, (ctx) =>
        readJobCostVariance(ctx, { entityId: E, ...data.june, view }),
      );
      const summary = await as(who, (ctx) =>
        readJobCostSummary(ctx, { entityId: E, ...data.june, by: view }),
      );
      expect(report).toMatchObject({ view, rows: [], truncated: false });
      expect(report.groups).toEqual(summary.groups);
      expect(report.totals).toEqual(summary.total);
    }
    const byEngineer = await as(who, (ctx) =>
      readJobCostVariance(ctx, { entityId: E, ...data.june, view: 'engineer' }),
    );
    const [one, two] = data.engineers;
    const group = (key: string) => byEngineer.groups.find((g) => g.key === key);
    // J1 was visited by both engineers and counts in full under each.
    expect(group(one.id)?.jobs).toBe(2);
    expect(group(two.id)?.jobs).toBe(1);
    expect(group(two.id)?.revenue).toBe('10000.00');
    expect(group('none')?.jobs).toBe(4);
    const jobs = byEngineer.groups.reduce((n, g) => n + g.jobs, 0);
    expect(jobs).toBeGreaterThan(byEngineer.totals.jobs);
    expect(byEngineer.totals.jobs).toBe(6);
  });

  it('is refused outside the request’s company, without its grants, and to every outsider', async () => {
    const read = (entityId: number) => (ctx: Ctx) =>
      readJobCostVariance(ctx, { entityId, ...data.june });
    const refused: [string, Principal, number][] = [
      ['another company', principalFor('accounts', [data.otherEntityId]), E],
      ['no reports.read', withoutGrant(data.people.accounts, 'reports.read'), E],
      ['no finance.cost.read', withoutGrant(data.people.accounts, 'finance.cost.read'), E],
      ['no finance.read', withoutGrant(data.people.accounts, 'finance.read'), E],
      ['hr admin', data.people.hr_admin, E],
      ...outsiders().map((who): [string, Principal, number] => [who.roleKey, who, E]),
    ];
    for (const [label, who, entityId] of refused) {
      await expect(as(who, read(entityId)), label).rejects.toMatchObject({ code: 'forbidden' });
    }
    // The Executive acting in one company asks for another.
    const narrowed = { ...data.people.executive, entityIds: [data.otherEntityId] };
    await expect(as(narrowed, read(E))).rejects.toMatchObject({ code: 'forbidden' });
  });

  it('refuses a period longer than a year with RP1a’s reason', async () => {
    await expect(
      as(data.people.executive, (ctx) =>
        readJobCostVariance(ctx, {
          entityId: E,
          from: `${String(data.year - 2)}-01-01`,
          to: data.june.to,
        }),
      ),
    ).rejects.toMatchObject({
      code: 'validation_failed',
      details: { reason: 'report_period_too_long' },
    });
  });
});

// docs/runs/phase7/vs-insight.md point 5: the job costs page's order and its one sentence.
describe('the job costs against budget', () => {
  const page = (who: Principal, filters: Record<string, unknown>) =>
    as(who, (ctx) => readJobCostsAgainstBudget(ctx, { entityId: E, period: 'dates', filters }));

  it('lists the jobs over budget first, the furthest over first, and says what they come to', async () => {
    const { j1, j2, j3, j4, j5, j6 } = data.jobs;
    for (const role of ['executive', 'accounts'] as const) {
      const who = data.people[role];
      const { answer, budget } = await page(who, data.june);
      // J1 is 1,000 over and J5 500; the rest stand newest first, as the report lists them.
      expect(answer.rows.map((r) => r.orderId)).toEqual([j1, j5, j6, j4, j3, j2]);
      // J2's budget left an item out, and J3, J4 and J6 have none: neither over nor under.
      expect(budget).toEqual({ jobs: 6, over: 2, overBy: '1500.00', withoutFullBudget: 4 });
      // The same rows and totals as the report and its download, in another order.
      const report = await as(who, (ctx) =>
        readJobCostVariance(ctx, { entityId: E, ...data.june }),
      );
      const byId = (rows: readonly JobCostRowDto[]) =>
        [...rows].sort((a, b) => a.orderId.localeCompare(b.orderId));
      expect(byId(answer.rows)).toEqual(byId(report.rows));
      expect(answer.totals).toEqual(report.totals);
      expect(report.rows.map((r) => r.orderId)).toEqual([j6, j5, j4, j3, j2, j1]);
    }
  });

  it('counts within the business line asked for, and says nothing over the views that add up', async () => {
    const who = data.people.accounts;
    const line = await page(who, { ...data.june, segment: 'commercial_epc' });
    expect(line.budget).toEqual({ jobs: 1, over: 0, overBy: '0.00', withoutFullBudget: 1 });
    for (const view of ['segment', 'engineer'] as const) {
      const added = await page(who, { ...data.june, view });
      expect(added.budget).toBeNull();
      expect(added.answer).toEqual(
        await as(who, (ctx) => readJobCostVariance(ctx, { entityId: E, ...data.june, view })),
      );
    }
  });

  it('counts the jobs it read when there are more', async () => {
    const { answer, budget } = await page(data.people.executive, data.february);
    expect(answer.truncated).toBe(true);
    expect(answer.totals.jobs).toBe(CAP + 1);
    expect(budget).toEqual({
      jobs: CAP,
      over: CAP,
      overBy: `${String(CAP * 20)}.00`,
      withoutFullBudget: 0,
    });
  });

  it('is refused, its count and its sentence with it, to everyone the report is refused to', async () => {
    const refused: [string, Principal][] = [
      ['another company', principalFor('accounts', [data.otherEntityId])],
      ['no reports.read', withoutGrant(data.people.accounts, 'reports.read')],
      ['no finance.cost.read', withoutGrant(data.people.accounts, 'finance.cost.read')],
      ['no finance.cost.read', withoutGrant(data.people.executive, 'finance.cost.read')],
      ['no finance.read', withoutGrant(data.people.accounts, 'finance.read')],
      ['hr admin', data.people.hr_admin],
      ...outsiders().map((who): [string, Principal] => [who.roleKey, who]),
    ];
    for (const [label, who] of refused) {
      await expect(page(who, data.june), label).rejects.toMatchObject({ code: 'forbidden' });
    }
  });
});

describe('the incentive statements', () => {
  it('lists a month’s payees as HR3 lists them, each with their statement’s figures, on either pool', async () => {
    for (const role of ['executive', 'hr_admin'] as const) {
      const who = data.people[role];
      const page = await as(who, (ctx) =>
        listIncentiveMonth(ctx, { entityId: E, month: data.may }),
      );
      expect(page.nextCursor).toBeNull();
      for (const reader of POOLS) {
        const report = await as(
          who,
          (ctx) => readIncentiveStatements(ctx, { entityId: E, month: data.may }),
          reader,
        );
        expect(report).toEqual({
          report: 'incentive_statements',
          entityId: E,
          month: data.may,
          truncated: false,
          rows: page.rows,
        });
      }
      for (const row of page.rows) {
        const statement = await as(who, (ctx) =>
          readIncentiveStatement(ctx, {
            entityId: E,
            month: data.may,
            payeeKind: row.kind,
            payeeId: row.id,
          }),
        );
        expect(row.totals, `${role} ${row.id}`).toEqual(statement.totals);
        expect(row.name).toBe(statement.payee.name);
      }
    }
    const report = await as(data.people.hr_admin, (ctx) =>
      readIncentiveStatements(ctx, { entityId: E, month: data.may }),
    );
    const row = (id: string) => report.rows.find((r) => r.id === id);
    expect(row(data.payees.released)?.totals).toMatchObject({
      earned: '500.00',
      released: '500.00',
    });
    expect(row(data.payees.waiting)?.totals).toMatchObject({ earned: '300.00', waiting: '300.00' });
    expect(row(data.payees.partner)).toMatchObject({ kind: 'partner' });
  });

  it('reads the newest closed month when none is asked for', async () => {
    const who = data.people.hr_admin;
    const months = await as(who, (ctx) => listIncentiveMonths(ctx, { entityId: E }));
    const report = await as(who, (ctx) => readIncentiveStatements(ctx, { entityId: E }));
    expect(report.month).toBe(months.months[0]?.month);
  });

  it('stops at the cap and says more were left out', async () => {
    const report = await as(data.people.hr_admin, (ctx) =>
      readIncentiveStatements(ctx, { entityId: E, month: data.march }),
    );
    expect(report.truncated).toBe(true);
    expect(report.rows).toHaveLength(PAYEE_CAP);
  });

  it('never carries a phone number, though the statement shows the Executive the partner’s', async () => {
    const statement = await as(data.people.executive, (ctx) =>
      readIncentiveStatement(ctx, {
        entityId: E,
        month: data.may,
        payeeKind: 'partner',
        payeeId: data.payees.partner,
      }),
    );
    expect(statement.payee.phone).toContain(data.partnerPhone);
    for (const who of [data.people.executive, data.people.hr_admin]) {
      const report = await as(who, (ctx) =>
        readIncentiveStatements(ctx, { entityId: E, month: data.may }),
      );
      const keys = new Set<string>();
      JSON.stringify(report, (key, value: unknown) => {
        keys.add(key);
        return value;
      });
      expect([...keys].filter((k) => /phone/i.test(k))).toEqual([]);
      expect(JSON.stringify(report)).not.toContain(data.partnerPhone);
      expect(withoutIds(report)).not.toContain(data.partnerPhone.slice(-4));
    }
  });

  it('is refused outside the request’s company, without its grants, and to everyone who reads only their own', async () => {
    const read = (entityId: number) => (ctx: Ctx) =>
      readIncentiveStatements(ctx, { entityId, month: data.may });
    const hrElsewhere = principalFor('hr_admin', [data.otherEntityId]);
    const refused: [string, Principal, number][] = [
      ['another company', hrElsewhere, E],
      ['no reports.read', withoutGrant(data.people.hr_admin, 'reports.read'), E],
      [
        'no incentive grant at all',
        withoutGrant(
          withoutGrant(data.people.executive, 'hr.incentive.read'),
          'hr.incentive.manage',
        ),
        E,
      ],
      // Accounts reads only their own statement on HR › Incentives.
      ['accounts', data.people.accounts, E],
      ['a caller', data.people.tele_caller_lc, E],
      ...outsiders().map((who): [string, Principal, number] => [who.roleKey, who, E]),
    ];
    for (const [label, who, entityId] of refused) {
      await expect(as(who, read(entityId)), label).rejects.toMatchObject({ code: 'forbidden' });
    }
    // `hr.incentive.manage` for every company alone opens it.
    const manager = withoutGrant(data.people.hr_admin, 'hr.incentive.read');
    expect(readsEveryStatement(manager.permissions)).toBe(true);
    await expect(as(manager, read(E))).resolves.toMatchObject({ month: data.may });
  });
});

describe('the Executive home’s margins', () => {
  const now = () => new Date(`${String(data.year)}-09-15T06:00:00Z`);

  it('are FN6’s summary by business line for each company, and by company for the group', async () => {
    const period = marginsPeriod(now());
    expect(period).toEqual({
      from: `${String(data.year)}-04-01`,
      to: `${String(data.year)}-09-15`,
    });
    for (const role of ['executive', 'accounts'] as const) {
      const who = { ...data.people[role], entityIds: [E] };
      for (const reader of POOLS) {
        const home = await as(who, (ctx) => homeMargins(ctx, now()), reader);
        const summary = await as(who, (ctx) =>
          readJobCostSummary(ctx, { entityId: E, ...period, by: 'segment' }),
        );
        expect(home, `${role} ${String(reader)}`).toEqual(summary);
        // The project margins are the summary's total: the budget, the material and the variance
        // of J1 and J5 alone. J2's budget lacks an item's cost; J3, J4 and J6 have none.
        expect(home.total).toMatchObject({
          jobs: 6,
          creditedJobs: 1,
          revenue: '14500.00',
          margin: '2500.00',
          budget: '9000.00',
          budgetedMaterial: '10500.00',
          budgetIncompleteJobs: 4,
        });
        expect(home.total.costs.material).toBe('14500.00');
        expect(home.total.variance).toBe(summary.total.variance);
      }
    }
    const exec = data.people.executive;
    const group = await as(exec, (ctx) => homeMarginsGroup(ctx, now()));
    const summary = await as(exec, (ctx) => readJobCostSummary(ctx, { ...period, by: 'company' }));
    expect(group).toEqual(summary);
    expect(group.groups.map((g) => g.key)).toEqual(
      expect.arrayContaining([String(E), String(data.otherEntityId)]),
    );
    expect(group.total).toMatchObject({ jobs: 7, creditedJobs: 1, revenue: '18500.00' });
  });

  it('are shown only to a holder of both of FN6’s grants, and refused to everyone else', async () => {
    expect(readsMargins(data.people.executive, 'all')).toBe(true);
    expect(readsMargins(data.people.accounts, 'entity')).toBe(true);
    expect(readsMargins(data.people.accounts, 'all')).toBe(false);
    for (const role of [
      'general_manager',
      'inventory_manager',
      'project_manager',
      'sales_team_lead',
      'hr_admin',
    ] as const) {
      expect(readsMargins(data.people[role], 'entity'), role).toBe(false);
    }
    expect(readsMargins(withoutGrant(data.people.executive, 'finance.cost.read'), 'entity')).toBe(
      false,
    );
    const refused: [string, Principal][] = [
      ['no finance.cost.read', withoutGrant(data.people.accounts, 'finance.cost.read')],
      ['no finance.read', withoutGrant(data.people.accounts, 'finance.read')],
      ...outsiders().map((who): [string, Principal] => [who.roleKey, who]),
    ];
    for (const [label, who] of refused) {
      await expect(
        as({ ...who, entityIds: who.entityIds.includes(E) ? [E] : who.entityIds }, (ctx) =>
          homeMargins(ctx, now()),
        ),
        label,
      ).rejects.toMatchObject({ code: 'forbidden' });
    }
    // The group's figures are for a reader of every company at `all` scope.
    await expect(
      as(data.people.accounts, (ctx) => homeMarginsGroup(ctx, now())),
    ).rejects.toMatchObject({ code: 'forbidden' });
  });
});

describe('no RP1b figure in a log line', () => {
  it('writes only the timing line of each read, with no amount or name', async () => {
    const logger = memoryLogger();
    const exec = data.people.executive;
    const scope = { entityIds: [E] };
    await executeQuery(
      exec,
      scope,
      (ctx) => readJobCostVariance(ctx, { entityId: E, ...data.june }),
      { name: 'readReport', logger },
    );
    await executeQuery(
      exec,
      scope,
      (ctx) => readIncentiveStatements(ctx, { entityId: E, month: data.may }),
      { name: 'readReport', logger },
    );
    await executeQuery(exec, scope, (ctx) => homeMargins(ctx, new Date(data.june.to)), {
      name: 'homeMargins',
      logger,
    });
    const text = withoutIds(logger.entries);
    expect(logger.entries).toHaveLength(3);
    for (const figure of ['10000', '8000', '14500', '500.00', '300.00', data.tag]) {
      expect(text).not.toContain(figure);
    }
  });
});
