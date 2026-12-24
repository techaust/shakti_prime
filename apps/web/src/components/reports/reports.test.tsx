import type {
  JobCostRowDto,
  JobCostsAgainstBudgetDto,
  LeadsAndOrdersBeforeDto,
  LeadsAndOrdersDto,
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
  getTranslations: (namespace?: 'reportPages') =>
    Promise.resolve(createTranslator({ locale: 'en', messages: en, namespace })),
}));
vi.mock('../../actions/reports', () => ({}));

const { LeadsReport } = await import('./leads-report');
const { QuotesReport } = await import('./quotes-report');
const { JobsReport } = await import('./jobs-report');
const { CountedJobTabs } = await import('./job-tabs');
const { ReportOf } = await import('./report-parts');

/** The page's words once everything in it has come, with a gap between one part and the next. */
async function text(page: ReactElement): Promise<string> {
  const stream = await renderToReadableStream(
    <NextIntlClientProvider locale="en" messages={en} timeZone="Asia/Kolkata">
      {page}
    </NextIntlClientProvider>,
  );
  await stream.allReady;
  const html = await new Response(stream).text();
  return html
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
    expect(page).toContain('Orders 27 The same');
    expect(page).toContain('Value of orders ₹21,40,000.00 ₹2,50,000.00 less');
    expect(page).toContain('Set beside 01-11-2026 to 23-11-2026.');
    expect(page).toContain('Those leads have had longer to become orders.');
    expect(page).toContain('262 in the days before');
    // More or fewer, never a share.
    expect(page).not.toContain('%');
  });

  it('says that the days before hold nothing, and compares nothing', async () => {
    const page = await leadsPage(
      leads(),
      before({ leads: 0, qualified: 0, quoted: 0, won: 0, orders: 0, ordersValue: '0.00' }),
    );
    expect(page).toContain('Leads 290 Nothing in the days before');
    expect(page).not.toMatch(/290 more|0 in the days before|had longer/);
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
