import type {
  JobCostGroupDto,
  JobCostRowDto,
  JobCostsAgainstBudgetDto,
  ConfirmedOrdersDto,
  LeadsAndOrdersBeforeDto,
  LeadsAndOrdersDto,
  ProjectCycleDto,
  QuoteToOrderDto,
} from '@shakti/contracts';
import type { Route } from 'next';
import { createTranslator, NextIntlClientProvider } from 'next-intl';
import type { ReactElement } from 'react';
import { renderToReadableStream } from 'react-dom/server';
import { describe, expect, it, vi } from 'vitest';
import en from '../../../messages/en.json';
import type { ActionResult } from '../../actions/result';

// The report pages as a person reads them: the figures beside the days before in each of their
// states, and what is not there. The sentences are tested in `screens/report-answers.test.ts`.

vi.mock('next/navigation', () => ({ useRouter: () => ({ refresh: vi.fn() }) }));
vi.mock('next-intl/server', () => ({
  getTranslations: (namespace: 'reportPages') =>
    Promise.resolve(createTranslator({ locale: 'en', messages: en, namespace })),
}));
vi.mock('../../actions/reports', () => ({}));

const { LeadsReport } = await import('./leads-report');
const { QuotesReport } = await import('./quotes-report');
const { JobsReport } = await import('./jobs-report');
const { CountedJobTabs } = await import('./job-tabs');
const { ReportOf } = await import('./report-parts');
const { StepsReport } = await import('./steps-report');
const { DeliveryReport } = await import('./delivery-report');
const { LoansReport, SubsidiesReport } = await import('./standing-report');

/** The page as the browser gets it, once everything in it has come. */
async function sent(page: ReactElement): Promise<string> {
  const stream = await renderToReadableStream(
    <NextIntlClientProvider locale="en" messages={en} timeZone="Asia/Kolkata">
      {page}
    </NextIntlClientProvider>,
  );
  await stream.allReady;
  return new Response(stream).text();
}

/** The page's words, with a gap between one part and the next. */
async function text(page: ReactElement): Promise<string> {
  return (await sent(page))
    .replaceAll(/<script.*?<\/script>/gs, ' ')
    .replaceAll(/<[^>]+>/g, ' ')
    .replaceAll(/&#x27;/g, "'")
    .replaceAll(/\s+/g, ' ');
}

const HREF = '/reports/funnel?rows=all' as Route;
const totals = {
  leads: 290,
  qualified: 134,
  quoted: 79,
  won: 26,
  lost: 99,
  orders: 27,
  ordersValue: '2140000.00',
};
const leads = (over: Partial<LeadsAndOrdersDto> = {}): LeadsAndOrdersDto => ({
  entityId: 1,
  from: '2026-12-01',
  to: '2026-12-23',
  groupBy: 'source',
  segment: null,
  truncated: false,
  rows: [
    { key: 'a', name: 'Facebook adverts', ...totals, leads: 252, orders: 19 },
    { key: 'b', name: 'Walk-in', ...totals, leads: 38, orders: 8 },
  ],
  totals,
  ...over,
});
const before = (over: Partial<typeof totals> = {}): ActionResult<LeadsAndOrdersBeforeDto> => ({
  ok: true,
  data: { from: '2026-11-01', to: '2026-11-23', totals: { ...totals, ...over } },
});
const leadsPage = (
  report: LeadsAndOrdersDto,
  earlier: ActionResult<LeadsAndOrdersBeforeDto> = before(),
) =>
  text(
    <LeadsReport
      report={report}
      earlier={Promise.resolve(earlier)}
      confirmed={Promise.resolve({ ok: true, data: null })}
      period="this_month"
      allRows={false}
      allRowsHref={HREF}
    />,
  );

describe('where leads and orders come from', () => {
  it('sets each figure beside the same days of last month, by name', async () => {
    const page = await leadsPage(
      leads(),
      before({ leads: 262, orders: 27, ordersValue: '2390000.00' }),
    );
    expect(page).toContain('Leads 290 28 more than by this day last month');
    expect(page).toContain('Orders from these leads 27 The same');
    expect(page).toContain('Value of orders from these leads ₹21,40,000.00 ₹2,50,000.00 less');
    expect(page).toContain('Set beside 01-11-2026 to 23-11-2026.');
    expect(page).toContain('Those leads have had longer to become orders.');
    expect(page).toContain('262 before');
    // More or fewer, never a share.
    expect(page).not.toContain('%');
  });

  it('says that the days before hold nothing, and compares nothing', async () => {
    const page = await leadsPage(
      leads(),
      before({ leads: 0, qualified: 0, quoted: 0, won: 0, orders: 0, ordersValue: '0.00' }),
    );
    expect(page).toContain('Leads 290 Nothing in the days before');
    expect(page).not.toMatch(/290 more|\b0 before|had longer/);
  });

  it('keeps its own figures when the days before could not be read', async () => {
    const page = await leadsPage(leads(), { ok: false, error: 'internal', reference: '8F3K2Q' });
    expect(page).toContain('Leads 290 The days before did not open');
    expect(page).toContain('Facebook adverts 252');
  });

  it('has no column of orders where a group has none of its own', async () => {
    const rows = [{ key: 'n', name: 'Neha', ...totals, orders: null, ordersValue: null }];
    const byCaller = await leadsPage(leads({ groupBy: 'caller', rows }));
    const table = byCaller.slice(byCaller.indexOf('The same, in figures'));
    expect(table).toContain('Leads that ordered');
    expect(table).not.toMatch(/Value of orders|Orders from 100 leads/);
    expect((await leadsPage(leads())).split('The same, in figures')[1]).toContain(
      'Value of orders',
    );
  });

  it('sets the orders confirmed in the days beside those of the leads, in words true for each reader (F3, N2)', async () => {
    const page = (
      answer: ActionResult<ConfirmedOrdersDto | null>,
      href?: Route,
      report: LeadsAndOrdersDto = leads(),
    ) => (
      <LeadsReport
        report={report}
        earlier={Promise.resolve(before())}
        confirmed={Promise.resolve(answer)}
        period="this_month"
        allRows={false}
        allRowsHref={HREF}
        confirmedHref={href}
      />
    );
    const confirmed = { ok: true, data: { orders: 105, ordersValue: '9876543.00' } } as const;
    const href = '/reports/fulfilment?company=1' as Route;
    const said = await text(page(confirmed, href));
    expect(said).toContain(
      'These are the orders of the leads that came in during these days, whenever the order was confirmed. 105 orders worth ₹98,76,543.00 were confirmed in these days. See the orders confirmed in these days',
    );
    expect(await sent(page(confirmed, href))).toContain(`href="${href}"`);
    // Whoever may not open them reads the count without the way there.
    expect(await text(page(confirmed))).not.toContain('See the orders');
    expect(await text(page(confirmed, href, leads({ segment: 'farmer_pumps' })))).toContain(
      'For Farmer pumps, 105 orders worth ₹98,76,543.00 were confirmed in these days',
    );
    const none = { ok: true, data: { orders: 0, ordersValue: '0.00' } } as const;
    expect(await text(page(none, href))).toContain('No order was confirmed in these days. ');
    // A team lead is told of no company's count, only which orders these are; so is anybody when
    // the count could not be read, and the report beside it stands.
    for (const untold of [
      { ok: true, data: null },
      { ok: false, error: 'internal' },
    ] as const) {
      const lead = await text(page(untold, href));
      expect(lead).toContain('These are the orders of the leads that came in during these days');
      expect(lead).toContain('Facebook adverts 252');
      expect(lead).not.toMatch(/confirmed in these days|See the orders/);
    }
  });

  it('says there are no leads yet in place of a rate, and draws no empty table', async () => {
    const none = { ...totals, leads: 0, orders: 0, won: 0, qualified: 0, quoted: 0, lost: 0 };
    const page = await leadsPage(leads({ rows: [], totals: none }));
    expect(page).toContain('No leads came in during these days.');
    expect(page).toContain('Orders from 100 leads No leads yet');
    expect(page).not.toContain('The same, in figures');
  });

  it('draws the first fifty rows and offers the rest', async () => {
    const rows = Array.from({ length: 60 }, (_, i) => ({
      key: String(i),
      name: `Campaign ${String(i)}`,
      ...totals,
    }));
    const page = await leadsPage(leads({ groupBy: 'campaign', rows }));
    expect(page).toContain('Campaign 49');
    expect(page).not.toContain('Campaign 50');
    expect(page).toContain('Show all 60');
  });
});

describe('quotes to orders', () => {
  const LAPSED =
    'Quotes from that time that have since expired or been withdrawn may have been sent too, and are not in this number.';
  const quotes = (withoutSentTime: number) => {
    const figures = { quotes: 4, accepted: 2, orders: 1, ratePercent: 25 };
    const report: QuoteToOrderDto = {
      report: 'quote_to_order',
      entityId: 1,
      from: '2026-11-01',
      to: '2026-11-30',
      groupBy: 'segment',
      segment: null,
      rows: [{ key: 'farmer_pumps', name: null, ...figures }],
      totals: figures,
      withoutSentTime,
      truncated: false,
    };
    return text(
      <QuotesReport
        report={report}
        earlier={Promise.resolve({ ok: false, error: 'internal' })}
        period="last_month"
        allRows={false}
        allRowsHref={HREF}
      />,
    );
  };

  // The count holds the quotes that still show they were sent (`readQuoteToOrder`), so the
  // sentence calls it the least there were and names the ones it cannot tell.
  it('says how many quotes with no sending date are left out', async () => {
    expect(await quotes(1)).toContain(
      `At least 1 quote made in the period was sent before sending dates were kept, so it is not counted here. ${LAPSED}`,
    );
    expect(await quotes(1234)).toContain('At least 1,234 quotes made in the period were sent');
    const page = await quotes(0);
    expect(page).toContain('Farmer pumps 4 2 1 25');
    expect(page).not.toContain('sending dates');
  });
});

const job = (name: string, over: Partial<JobCostRowDto['rollup']>): JobCostRowDto =>
  ({
    orderId: name,
    soNo: `SO-${name}`,
    projectNo: null,
    customerName: name,
    rollup: {
      costs: { material: '338000.00' },
      totalCost: '384000.00',
      budget: '310000.00',
      variance: '28000.00',
      revenue: '495000.00',
      margin: '111000.00',
      marginShareBp: 2242,
      noRevenue: false,
      credited: false,
      budgetIncomplete: false,
      ...over,
    },
  }) as JobCostRowDto;
const within = { budget: '400000.00', variance: '-62000.00' };
const jobs = (truncated = false): JobCostsAgainstBudgetDto =>
  ({
    answer: {
      view: 'job',
      truncated,
      rows: [
        job('Jobner', {}),
        job('Dudu', { ...within, noRevenue: true }),
        job('Sikar', { budgetIncomplete: true }),
      ],
    },
    budget: { jobs: 3, over: 1, overBy: '28000.00', withoutFullBudget: 1 },
  }) as unknown as JobCostsAgainstBudgetDto;
const jobsPage = (report: JobCostsAgainstBudgetDto, onlyOver: boolean) =>
  text(
    <JobsReport
      report={report}
      onlyOver={onlyOver}
      allRows={false}
      allRowsHref={HREF}
      allJobsHref={HREF}
    />,
  );

describe('job costs against budget', () => {
  it('opens on the jobs over budget alone, with their six figures', async () => {
    const page = await jobsPage(jobs(), true);
    expect(page).toContain('1 of 2 jobs used more material than their budget, ₹28,000.00 together');
    expect(page).toContain(
      'Jobner order SO-Jobner ₹3,10,000.00 ₹3,38,000.00 ₹28,000.00 ₹46,000.00 ₹4,95,000.00 ₹1,11,000.00 22.42%',
    );
    expect(page).toContain('Jobner, SO-Jobner ₹109');
    expect(page).not.toContain('Dudu');
    expect(page).toContain(
      '1 more job has no full budget, so it is not counted here. See all jobs',
    );
  });

  it('lists every job, saying which is within its budget and which has no full one', async () => {
    const page = await jobsPage(jobs(), false);
    expect(page).toMatch(
      /Dudu order SO-Dudu ₹4,00,000\.00 ₹3,38,000\.00 Within budget .*Not yet After the invoice/,
    );
    expect(page).toMatch(/Sikar order SO-Sikar ₹3,10,000\.00 ₹3,38,000\.00 No full budget/);
  });

  it('tells a job credited in full from one not invoiced yet', async () => {
    const report = jobs();
    report.answer.rows = [job('Phulera', { noRevenue: true, credited: true })];
    const page = await jobsPage(report, false);
    expect(page).toMatch(/Phulera .*₹46,000\.00 Credited in full –/);
    expect(page).not.toMatch(/Not yet|After the invoice/);
  });

  const lineOf = (over: Partial<JobCostGroupDto> = {}) =>
    ({
      key: 'farmer_pumps',
      name: null,
      jobs: 12,
      costs: {
        material: '338000.00',
        labour: '46000.00',
        expense: '0.00',
        warranty: '0.00',
        other: '0.00',
      },
      totalCost: '384000.00',
      budget: '300000.00',
      budgetedMaterial: '290000.00',
      variance: '-10000.00',
      revenue: '495000.00',
      margin: '111000.00',
      marginShareBp: 2242,
      noRevenueJobs: 0,
      creditedJobs: 0,
      budgetIncompleteJobs: 0,
      ...over,
    }) as JobCostGroupDto;
  const added = (group: JobCostGroupDto) => (
    <JobsReport
      report={
        {
          answer: { groupBy: 'segment', truncated: false, groups: [group], totals: group },
          budget: null,
        } as unknown as JobCostsAgainstBudgetDto
      }
      onlyOver={false}
      allRows={false}
      allRowsHref={HREF}
      allJobsHref={HREF}
    />
  );

  it('added up by business line opens each line to all its figures where the table does not fit (F11)', async () => {
    const page = await sent(added(lineOf()));
    const rows = [...page.matchAll(/<details.*?<\/details>/gs)].map(([row]) =>
      row.replaceAll(/<[^>]+>/g, ' ').replaceAll(/\s+/g, ' '),
    );
    expect(rows).toHaveLength(2);
    expect(rows[0]).toMatch(/Farmer pumps .*12 jobs .*margin .*22\.42%/);
    for (const figure of ['Other costs', '₹46,000.00', 'Invoiced', '₹4,95,000.00', 'Margin']) {
      expect(rows[0]).toContain(figure);
    }
  });

  it('added up sets the budget beside the material of the same jobs, and says when there are none', async () => {
    // Two of the twelve jobs have no full budget: their material is in no sum beside a budget.
    const some = await text(added(lineOf({ budgetIncompleteJobs: 2 })));
    expect(some).toContain(
      'Farmer pumps 12 ₹3,00,000.00 ₹2,90,000.00 -₹10,000.00 ₹46,000.00 ₹4,95,000.00 ₹1,11,000.00 (22.42%)',
    );
    expect(some).toContain('The budget and the material count only jobs with a full budget.');
    const none = { budgetIncompleteJobs: 12, noRevenueJobs: 12, marginShareBp: null };
    expect(await text(added(lineOf(none)))).toContain(
      'Farmer pumps 12 No full budget – – ₹46,000.00 Not yet –',
    );
    expect(await text(added(lineOf({ ...none, creditedJobs: 12 })))).toContain(
      'Farmer pumps 12 No full budget – – ₹46,000.00 Credited in full –',
    );
  });

  it('says of how many jobs a count is, once the report stopped at its limit', async () => {
    expect(await jobsPage(jobs(true), true)).toContain('Of the first 3 jobs, 1 used more');
    const tabs = (truncated: boolean) =>
      text(
        <CountedJobTabs
          tab=""
          chosen={{}}
          reading={Promise.resolve({ ok: true, data: jobs(truncated) })}
        />,
      );
    expect(await tabs(false)).toContain('Over budget 1 job over its budget All jobs 3');
    expect(await tabs(true)).toContain('Over budget 1 of the first 3');
  });

  it('keeps its tabs without counts when it could not be read', async () => {
    const page = await text(
      <CountedJobTabs
        tab=""
        chosen={{}}
        reading={Promise.resolve({ ok: false, error: 'internal' })}
      />,
    );
    expect(page.trim()).toBe('Over budget All jobs By business line By engineer');
  });
});

describe('days', () => {
  const step = (
    position: number,
    key: string,
    medianDays: number | null,
    waitingNow = 0,
  ): ProjectCycleDto['rows'][number] => ({
    key,
    title: key,
    position,
    done: 1,
    skipped: 0,
    open: 0,
    medianDays,
    p90Days: medianDays,
    waitingNow,
  });
  const steps = (over: Partial<ProjectCycleDto>) =>
    text(
      <StepsReport
        report={{
          report: 'project_cycle',
          entityId: 1,
          from: '2026-12-01',
          to: '2026-12-24',
          kind: 'farmer_pumps',
          projects: 3,
          rows: [step(1, 'Survey', 0), step(2, 'Load sanction', 14, 2)],
          gates: [],
          truncated: false,
          ...over,
        }}
        earlier={Promise.resolve({
          ok: true,
          data: {
            report: 'project_cycle',
            from: '2026-11-01',
            to: '2026-11-24',
            projects: 1,
            steps: [
              { key: 'Survey', medianDays: 0 },
              { key: 'Load sanction', medianDays: 9 },
            ],
          },
        })}
        period="this_month"
      />,
    );

  it('are under one in the words of the chart, never nought, in the table too', async () => {
    const page = await steps({});
    expect(page).toContain('1. Survey Under a day Under a day Under a day None');
    expect(page).toContain('2. Load sanction 14 9 14 2 projects');
    const figures = {
      orders: 4,
      delivered: 4,
      open: 1,
      medianDays: 0,
      p90Days: 2,
      oldestOpenDays: 0,
    };
    const delivery = await text(
      <DeliveryReport
        report={{
          report: 'fulfilment',
          entityId: 1,
          from: '2026-12-01',
          to: '2026-12-24',
          rows: [{ segment: 'farmer_pumps', ...figures }],
          totals: figures,
          truncated: false,
        }}
        earlier={Promise.resolve({ ok: false, error: 'internal' })}
        period="this_month"
      />,
    );
    expect(delivery).toContain('Farmer pumps 4 4 Under a day 2 1 Under a day');
    // Where the table does not fit, a line says what it is opened for and opens to the rest (N1).
    expect(delivery).toContain('Farmer pumps 4 orders confirmed usually under a day');
  });

  it('say where projects wait though none started in the days chosen (F4)', async () => {
    const page = await steps({
      projects: 0,
      rows: [step(1, 'Survey', null, 27), step(2, 'Installation', null, 1)],
    });
    expect(page).toContain(
      'No projects of this kind started in these days. 28 projects that started on other days wait at a step now.',
    );
    expect(page).toContain('1. Survey None yet – – 27 projects');
  });
});

describe('how long the oldest has waited', () => {
  it('is said where somebody waits, and not where it is over (F7)', async () => {
    const loans = await text(
      <LoansReport
        report={{
          report: 'loan_status',
          entityId: 1,
          from: '2026-12-01',
          to: '2026-12-24',
          rows: [
            { state: 'applied', loans: 3, oldestDays: 12 },
            { state: 'disbursed', loans: 2, oldestDays: 337 },
            { state: 'rejected', loans: 1, oldestDays: 40 },
          ],
          loans: 6,
          truncated: false,
        }}
      />,
    );
    expect(loans).toContain('Applied 3 12 days');
    expect(loans).toContain('Paid out 2 –');
    expect(loans).toContain('Waiting now 3 3 of 6');
    expect(loans).not.toMatch(/337|40 days/);
    const applications = await text(
      <SubsidiesReport
        report={{
          report: 'subsidy_status',
          entityId: 1,
          from: '2026-12-01',
          to: '2026-12-24',
          rows: [
            { stage: 'feasibility', applications: 3, oldestDays: 12 },
            { stage: 'completed', applications: 2, oldestDays: 337 },
            { stage: 'cancelled', applications: 1, oldestDays: 40 },
          ],
          applications: 6,
          truncated: false,
        }}
      />,
    );
    expect(applications).toContain('3 12 days');
    expect(applications).not.toMatch(/337|40 days/);
  });
});

describe('a figure that is the whole', () => {
  it('says so in words, never as "3 of 3" under a 3', async () => {
    const waiting = (loans: number) =>
      text(
        <LoansReport
          report={{
            report: 'loan_status',
            entityId: 1,
            from: '2026-12-01',
            to: '2026-12-24',
            rows: [{ state: 'applied', loans, oldestDays: 12 }],
            loans,
            truncated: false,
          }}
        />,
      );
    expect(await waiting(3)).toContain(
      'Waiting now 3 All of them Paid out or turned down 0 0 of 3',
    );
    expect(await waiting(1)).toContain('Waiting now 1 The only one');
  });
});

describe('a report that could not be read', () => {
  const failed = (answer: ActionResult<string>) =>
    text(<ReportOf answer={answer}>{(words) => <p>{words}</p>}</ReportOf>);

  it('says so with the reference to give, and offers Try again', async () => {
    const page = await failed({ ok: false, error: 'internal', reference: '8F3K2Q' });
    expect(page).toContain('This report did not open');
    expect(page).toContain('Your choices are kept.');
    expect(page).toContain('tell your manager this reference: 8F3K2Q');
    expect(page).toContain('Try again');
  });

  it('says what the person can mend in its own words', async () => {
    expect(await failed({ ok: false, error: 'forbidden' })).toContain(en.errors.forbidden);
    expect(await failed({ ok: true, data: 'figures' })).toContain('figures');
  });
});
