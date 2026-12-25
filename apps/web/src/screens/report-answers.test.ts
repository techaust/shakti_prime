import type {
  JobCostsAgainstBudgetDto,
  LeadsAndOrdersDto,
  LeadsAndOrdersRowDto,
  ProjectCycleDto,
} from '@shakti/contracts';
import { createTranslator } from 'next-intl';
import { describe, expect, it } from 'vitest';
import en from '../../messages/en.json';
import {
  deliveryAnswer,
  jobGroupsAnswer,
  jobsAnswer,
  leadsAnswer,
  loansStanding,
  ordersPer100,
  quotesAnswer,
  standingAnswer,
  stepsAnswer,
  subsidiesStanding,
  type Said,
} from './report-answers';

const t = createTranslator({ locale: 'en', messages: en, namespace: 'reportPages.say' });
/** The sentences as a person reads them, with what stands out between stars. */
const read = (answer: readonly Said[]) =>
  answer
    .map(({ say, values }) => t.markup(say, { ...values, b: (words) => `*${words}*` }))
    .join(' ');

const lead = (
  key: string | null,
  leads: number,
  won: number,
  orders: number | null = won,
): LeadsAndOrdersRowDto => ({
  key,
  name: key,
  leads,
  qualified: leads,
  quoted: won,
  won,
  lost: 0,
  orders,
  ordersValue: orders === null ? null : '0.00',
});

function leads(
  rows: LeadsAndOrdersRowDto[],
  { groupBy = 'source', truncated = false }: Partial<LeadsAndOrdersDto> = {},
): string {
  const sum = (figure: (r: LeadsAndOrdersRowDto) => number) =>
    rows.reduce((n, r) => n + figure(r), 0);
  return read(
    leadsAnswer(
      {
        entityId: 1,
        from: '2026-12-01',
        to: '2026-12-23',
        groupBy,
        segment: null,
        truncated,
        rows,
        totals: {
          leads: sum((r) => r.leads),
          qualified: 0,
          quoted: 0,
          won: sum((r) => r.won),
          lost: 0,
          orders: sum((r) => r.orders ?? 0),
          ordersValue: '0.00',
        },
      },
      (row) => row.name ?? 'No source',
    ),
  );
}

describe('where leads and orders come from', () => {
  it('names who brought the most orders and who the most leads', () => {
    expect(leads([lead('Facebook adverts', 1148, 6), lead('Walk-in', 38, 8)])).toBe(
      'Walk-in brought the most orders, *8 from 38 leads*. Facebook adverts brought the most leads, 1,148.',
    );
    expect(leads([lead('Walk-in', 38, 8), lead('Website', 30, 2)])).toBe(
      'Walk-in brought the most orders, *8 from 38 leads*. It also brought the most leads.',
    );
  });

  it('never says “the most” of a tie', () => {
    expect(leads([lead('Walk-in', 38, 8), lead('Website', 38, 8)])).toBe(
      '*16 orders* came from 76 leads.',
    );
    expect(leads([lead('Walk-in', 38, 8), lead('Website', 40, 8)])).toBe(
      '*16 orders* came from 78 leads. Website brought the most leads, 40.',
    );
  });

  it('compares a single source with nothing', () => {
    expect(leads([lead('Walk-in', 1, 1)])).toBe('*1 order* came from 1 lead.');
  });

  it('says how many leads have no source, and gives them no name', () => {
    expect(leads([lead(null, 60, 9), lead('Walk-in', 38, 8)])).toBe(
      '*17 orders* came from 98 leads. 60 of 98 leads have no source.',
    );
  });

  it('counts the leads that ordered for a caller or a business line, which have no orders', () => {
    expect(
      leads([lead('Neha', 40, 3, null), lead('Rakesh', 30, 5, null)], { groupBy: 'caller' }),
    ).toBe('Rakesh had the most leads that ordered, *5 of 30*. Neha had the most leads, 40.');
    expect(
      leads([lead('Neha', 40, 7, null), lead('Rakesh', 30, 5, null)], { groupBy: 'caller' }),
    ).toBe('Neha had the most leads that ordered, *7 of 40*. Neha also had the most leads.');
    expect(leads([lead('Neha', 40, 0, null)], { groupBy: 'caller' })).toBe(
      '40 leads came in, and none has ordered yet.',
    );
  });

  it('names nobody first where rows are left out', () => {
    expect(leads([lead('A', 9, 3), lead('B', 5, 4)], { truncated: true })).toBe(
      '*7 orders* came from 14 leads. A brought the most leads, 9.',
    );
  });

  it('says plainly that there are no leads, or no orders yet', () => {
    expect(leads([])).toBe('No leads came in during these days.');
    expect(leads([lead('Walk-in', 1, 0)])).toBe(
      '1 lead came in, and it has not brought an order yet.',
    );
  });

  it('works out orders from 100 leads, and none from no leads', () => {
    expect(ordersPer100({ orders: 27, leads: 290 })).toBe(9);
    expect(ordersPer100({ orders: 0, leads: 0 })).toBeNull();
  });
});

describe('the other answers', () => {
  it('quotes to orders', () => {
    const answer = (quotes: number, orders: number) =>
      read(quotesAnswer({ quotes, orders, accepted: orders, ratePercent: null }));
    expect(answer(0, 0)).toBe('No quotes were sent in these days.');
    expect(answer(1, 0)).toBe('1 quote was sent, and it is not an order yet.');
    expect(answer(12, 5)).toBe('*5 of 12 quotes* became orders.');
  });

  it('time to deliver orders, with what is still open', () => {
    const none = { delivered: 0, open: 0, medianDays: null, p90Days: null, oldestOpenDays: null };
    expect(read(deliveryAnswer({ orders: 0, ...none }))).toBe(
      'No orders were confirmed in these days.',
    );
    expect(read(deliveryAnswer({ ...none, orders: 1, open: 1, oldestOpenDays: 1 }))).toBe(
      '1 order was confirmed, and it is not delivered in full yet. 1 order is still open, for 1 day.',
    );
    expect(
      read(
        deliveryAnswer({
          orders: 9,
          delivered: 7,
          open: 2,
          medianDays: 3.5,
          p90Days: 11,
          oldestOpenDays: 20,
        }),
      ),
    ).toBe(
      'Orders usually took *3.5 days*, and 9 in 10 took no longer than 11 days. 2 orders are still open, the oldest for 20 days.',
    );
    // Deliveries on the day itself round to nought days.
    expect(
      read(
        deliveryAnswer({
          orders: 2,
          delivered: 1,
          open: 1,
          medianDays: 0,
          p90Days: 0,
          oldestOpenDays: 0,
        }),
      ),
    ).toBe(
      'Orders usually took *less than a day*, and 9 in 10 took no longer than a day. 1 order is still open, for less than a day.',
    );
  });

  const step = (key: string, medianDays: number | null, waitingNow = 0) => ({
    key,
    title: key,
    position: 1,
    done: 1,
    skipped: 0,
    open: 0,
    medianDays,
    p90Days: medianDays === null ? null : medianDays * 2,
    waitingNow,
  });
  const cycle = (of: Partial<ProjectCycleDto>) =>
    read(
      stepsAnswer(
        {
          report: 'project_cycle',
          entityId: 1,
          from: '2026-10-01',
          to: '2026-12-23',
          truncated: false,
          kind: 'farmer_pumps',
          projects: 26,
          rows: [],
          gates: [],
          ...of,
        },
        (row) => row.title ?? row.key,
        (gate) => gate.gate,
      ),
    );

  it('days for each project step, and who waits there now', () => {
    expect(cycle({ rows: [step('Survey', 3), step('Load sanction', 14, 5)] })).toBe(
      'Projects wait longest for *Load sanction*: usually 14 days, and 28 for the slow ones. 5 projects wait there now.',
    );
    expect(cycle({ rows: [step('Survey', 1)] })).toBe(
      'Projects wait longest for *Survey*: usually 1 day, and 2 for the slow ones. No project waits there now.',
    );
    expect(cycle({ rows: [step('Survey', 3), step('Load', 3)] })).toBe(
      '26 projects started in these days.',
    );
    expect(cycle({ projects: 2, rows: [step('Survey', 0), step('Load', 0)] })).toBe(
      '2 projects started in these days. Every step done so far usually took less than a day.',
    );
    expect(cycle({ projects: 1, rows: [step('Survey', null)] })).toBe(
      '1 project started, and no step of it is done yet.',
    );
    expect(cycle({ projects: 0 })).toBe('No projects of this kind started in these days.');
    // Who waits now is told whichever days are chosen.
    expect(cycle({ projects: 0, rows: [step('Survey', null, 27)] })).toBe(
      'No projects of this kind started in these days. 27 projects that started on other days wait at a step now.',
    );
  });

  it('the approvals of PM Surya Ghar, which has no steps', () => {
    const gate = (medianDays: number | null) => ({
      gate: 'feasibility' as const,
      approved: 1,
      returned: 0,
      waiting: 0,
      notSent: 0,
      medianDays,
    });
    expect(cycle({ kind: 'surya_ghar', gates: [gate(12)] })).toBe(
      '*feasibility* takes the longest to be answered: usually 12 days.',
    );
    expect(cycle({ kind: 'surya_ghar', projects: 2, gates: [gate(null)] })).toBe(
      '2 projects started in these days.',
    );
  });

  it('customer loans and subsidy applications, by what still waits', () => {
    const loans = loansStanding([
      { state: 'applied', loans: 3, oldestDays: 40 },
      { state: 'sanctioned', loans: 1, oldestDays: 9 },
      { state: 'disbursed', loans: 5, oldestDays: 80 },
    ]);
    expect(loans).toEqual({ all: 9, waiting: 4, oldestDays: 40, ended: 5 });
    expect(read(standingAnswer('loans', loans))).toBe(
      '*4 of 9 loans* wait for the lender, the oldest for 40 days.',
    );
    expect(
      read(
        standingAnswer('loans', loansStanding([{ state: 'rejected', loans: 1, oldestDays: 2 }])),
      ),
    ).toBe('1 loan was applied for, and it no longer waits for the lender.');
    expect(read(standingAnswer('applications', subsidiesStanding([])))).toBe(
      'No applications were opened in these days.',
    );
    expect(
      read(
        standingAnswer(
          'applications',
          subsidiesStanding([
            { stage: 'feasibility', applications: 1, oldestDays: 1 },
            { stage: 'completed', applications: 1, oldestDays: 90 },
          ]),
        ),
      ),
    ).toBe('*1 of 2 applications* is not completed, the oldest at its stage for 1 day.');
  });

  const jobs = (
    budget: Partial<NonNullable<JobCostsAgainstBudgetDto['budget']>>,
    truncated = false,
  ) =>
    read(
      jobsAnswer({
        answer: { truncated } as JobCostsAgainstBudgetDto['answer'],
        budget: { jobs: 31, over: 4, overBy: '61000.00', withoutFullBudget: 3, ...budget },
      }),
    );

  it('job costs against budget, a job without a full budget in neither number', () => {
    expect(jobs({})).toBe(
      '4 of 28 jobs used more material than their budget, *₹61,000.00 together*.',
    );
    expect(jobs({ over: 0 })).toBe('All 28 jobs with a full budget kept to it.');
    expect(jobs({ jobs: 3, over: 0 })).toBe(
      'None of the 3 jobs has a full budget, so they cannot be compared.',
    );
    expect(jobs({ jobs: 0, over: 0, withoutFullBudget: 0 })).toBe(
      'No orders were confirmed in these days.',
    );
  });

  it('says of how many jobs it is where the report stopped at its limit', () => {
    expect(jobs({ jobs: 500 }, true)).toBe(
      'Of the first 500 jobs, 4 used more material than their budget, *₹61,000.00 together*.',
    );
  });

  it('the jobs added up, and how many the margin leaves out, and why', () => {
    const groups = (jobs: number, noRevenueJobs: number, creditedJobs = 0) =>
      read(
        jobGroupsAnswer({
          totals: { jobs, noRevenueJobs, creditedJobs },
        } as JobCostsAgainstBudgetDto['answer']),
      );
    expect(groups(98, 97)).toBe(
      '*98 jobs* were confirmed in these days. 97 are not invoiced yet, so their costs are left out of the margin.',
    );
    expect(groups(1, 1)).toBe(
      '*1 job* was confirmed in these days. 1 is not invoiced yet, so its costs are left out of the margin.',
    );
    expect(groups(8, 3, 2)).toBe(
      '*8 jobs* were confirmed in these days. 1 is not invoiced yet, so its costs are left out of the margin. 2 were credited in full, so they are left out of the margin.',
    );
    expect(groups(2, 1, 1)).toBe(
      '*2 jobs* were confirmed in these days. 1 was credited in full, so it is left out of the margin.',
    );
    expect(groups(4, 0)).toBe('*4 jobs* were confirmed in these days.');
    expect(groups(0, 0)).toBe('No orders were confirmed in these days.');
  });
});
