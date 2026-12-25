import {
  AdRoiDto,
  AgentHomeDto,
  CashHomeDto,
  FulfilmentDto,
  FunnelDto,
  hasGrant,
  LoanStatusDto,
  ManagerSlaDto,
  ProjectCycleDto,
  QuoteToOrderDto,
  type QuoteToOrderInput,
  SalesBySegmentHomeDto,
  SUBSIDY_GATE_KEYS,
  SUBSIDY_STAGES,
  SubsidyStatusDto,
  type Principal,
} from '@shakti/contracts';
import { asPrincipal, closeDb, principalFor } from '@shakti/db/testing';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import type { z } from 'zod';
import { getOrderLoans } from '../../src/queries/crm/loans';
import { listOrderDispatches } from '../../src/queries/inventory/dispatch';
import { listLeads } from '../../src/queries/crm/list-leads';
import { getProject } from '../../src/queries/projects/list-projects';
import { listFinishedProjects, readProjectBoard } from '../../src/queries/projects/project-board';
import { getSubsidyFlow } from '../../src/queries/projects/subsidy';
import {
  readAdRoi,
  readFulfilment,
  readFunnel,
  readLoanStatus,
  readProjectCycle,
  readQuoteToOrder,
  readStockValuationReport,
  readSubsidyStatus,
} from '../../src/queries/reports/index';
import { listQuotes } from '../../src/queries/sales/list-quotes';
import { listSalesOrders } from '../../src/queries/sales/list-orders';
import { readSalesOrder } from '../../src/queries/sales/order-dto';
import { REPORT_GRANT } from '../../src/queries/reports/shared';
import {
  dayOf,
  removeReportData,
  REPORT_ROLES,
  seedReportData,
  stepsOfTheDays,
  type ReportData,
} from '../fixtures/report-data';

// RP1a the report library (docs/03-roadmap-appendix/phase6.md §5 and §7, docs/runs/phase6/
// rp1a-reports.md points 3, 4 and 8): every report is read under the viewer's own grants, its
// figures equal the rows the matching list answers the same viewer, a team lead's are their
// team's, and each is refused without `reports.read`, without its own data grant, and for a
// company outside the request. The fixture is one month of company 3 in a year no other run
// uses (`fixtures/report-data.ts`).

const E = 3;
let data: ReportData;
let period: { from: string; to: string };

type Ctx = Parameters<typeof readFunnel>[0];
const as = <T>(who: Principal, read: (ctx: Ctx) => Promise<T>) =>
  asPrincipal(who, (context) => read(context));

/** Every page of a list, as the viewer reads it. */
async function everyPage<T>(
  read: (cursor: string | undefined) => Promise<{ items: T[]; nextCursor: string | null }>,
): Promise<T[]> {
  const out: T[] = [];
  let cursor: string | undefined;
  for (let i = 0; i < 500; i += 1) {
    const page = await read(cursor);
    out.push(...page.items);
    if (page.nextCursor === null) return out;
    cursor = page.nextCursor;
  }
  throw new Error('the list did not end');
}

/** Every project the lists of `/projects` answer: going on, on hold and finished. */
async function everyProject(who: Principal) {
  const running = await Promise.all(
    (['going', 'held'] as const).map((view) =>
      everyPage((cursor) =>
        as(who, (c) =>
          readProjectBoard(c, { entityId: E, view, limit: 100, cursor }).then((p) => ({
            items: p.rows,
            nextCursor: p.nextCursor,
          })),
        ),
      ),
    ),
  );
  const finished = await everyPage((cursor) =>
    as(who, (c) => listFinishedProjects(c, { entityId: E, cursor })),
  );
  return [...running.flat(), ...finished];
}

beforeAll(async () => {
  data = await seedReportData(E);
  period = { from: data.from, to: data.to };
});

afterAll(async () => {
  await removeReportData(data);
  await closeDb();
});

/** The grant each report reads with besides `reports.read`. */
const GRANT = {
  funnel: REPORT_GRANT.funnel,
  ad_roi: REPORT_GRANT.ad_roi,
  quote_to_order: REPORT_GRANT.quote_to_order,
  fulfilment: REPORT_GRANT.fulfilment,
  project_cycle: REPORT_GRANT.project_cycle,
  loan_status: REPORT_GRANT.loan_status,
  subsidy_status: REPORT_GRANT.subsidy_status,
};

const mayRead = (who: Principal, grants: (typeof GRANT)[keyof typeof GRANT]) =>
  hasGrant(who.permissions, 'reports.read', 'team') &&
  grants.every((g) => hasGrant(who.permissions, g.permission, g.minScope));

const DAY_MS = 86_400_000;

/** A percentile as Postgres's `percentile_cont` takes it, to one decimal. */
function percentile(values: readonly number[], p: number): number | null {
  if (values.length === 0) return null;
  const sorted = [...values].sort((a, b) => a - b);
  const at = (sorted.length - 1) * p;
  const low = Math.floor(at);
  const lower = sorted[low] ?? 0;
  const upper = sorted[Math.ceil(at)] ?? lower;
  return Math.round((lower + (upper - lower) * (at - low)) * 10) / 10;
}

/** The clock fulfilment's open orders are aged to: the fixture month's 28th at noon in India. */
const fulfilmentNow = () => new Date(dayOf(data, 28));

describe('every figure equals its list, for each role (point 8)', () => {
  for (const role of REPORT_ROLES) {
    it(`${role}: the funnel, ad ROI, quote to order, project cycle, loan and subsidy status`, async () => {
      const who = data.people[role];
      const fixtureLeads = new Set(data.leads.map((l) => l.id));

      // Funnel and ad ROI against the leads list.
      if (!mayRead(who, GRANT.funnel)) {
        await expect(
          as(who, (c) => readFunnel(c, { entityId: E, ...period })),
        ).rejects.toMatchObject({
          code: 'forbidden',
        });
        await expect(
          as(who, (c) => readAdRoi(c, { entityId: E, ...period })),
        ).rejects.toMatchObject({
          code: 'forbidden',
        });
        await expect(
          as(who, (c) => readQuoteToOrder(c, { entityId: E, ...period })),
        ).rejects.toMatchObject({ code: 'forbidden' });
      } else {
        const listed = (
          await everyPage((cursor) => as(who, (c) => listLeads(c, { limit: 200, cursor })))
        ).filter((l) => fixtureLeads.has(l.id));
        const byCaller = await as(who, (c) =>
          readFunnel(c, { entityId: E, ...period, groupBy: 'caller' }),
        );
        expect(byCaller.totals.leads).toBe(listed.length);
        expect(byCaller.totals.won).toBe(listed.filter((l) => l.state === 'won').length);
        expect(byCaller.totals.lost).toBe(listed.filter((l) => l.state === 'lost').length);
        for (const row of byCaller.rows) {
          expect(row.leads, row.key ?? 'none').toBe(
            listed.filter((l) => l.ownerId === row.key).length,
          );
        }
        for (const groupBy of ['source', 'campaign'] as const) {
          const grouped = await as(who, (c) => readFunnel(c, { entityId: E, ...period, groupBy }));
          expect(grouped.totals).toEqual(byCaller.totals);
          expect(grouped.rows.reduce((n, r) => n + r.leads, 0)).toBe(listed.length);
        }
        // Every quote and order of the fixture the viewer's lists answer.
        const allQuotes = (
          await everyPage((cursor) =>
            as(who, (c) => listQuotes(c, { entityId: E, limit: 100, cursor })),
          )
        ).filter((q) => data.quotes.includes(q.id));
        const allOrders = (
          await everyPage((cursor) =>
            as(who, (c) =>
              listSalesOrders(c, { entityId: E, limit: 100, cursor }).then((p) => ({
                items: p.items,
                nextCursor: p.nextCursor,
              })),
            ),
          )
        ).filter((o) => data.orders.includes(o.id));
        const confirmed = allOrders.filter((o) => !['draft', 'cancelled'].includes(o.state));
        const paise = (amounts: readonly string[]) =>
          amounts.reduce((n, a) => n + BigInt(a.replace('.', '')), 0n);

        // The funnel's quoted leads: those with any quote in the quotes list.
        const quotedLeads = new Set(allQuotes.map((q) => q.opportunityId));
        expect(byCaller.totals.quoted).toBe(listed.filter((l) => quotedLeads.has(l.id)).length);
        for (const row of byCaller.rows) {
          expect(row.quoted, row.key ?? 'none').toBe(
            listed.filter((l) => l.ownerId === row.key && quotedLeads.has(l.id)).length,
          );
        }

        // Ad ROI's orders and their value: the orders list's confirmed orders of the leads.
        const roi = await as(who, (c) => readAdRoi(c, { entityId: E, ...period }));
        expect(roi.totals.leads).toBe(listed.length);
        expect(roi.totals.won).toBe(byCaller.totals.won);
        const leadOrders = confirmed.filter(
          (o) => o.opportunityId !== null && listed.some((l) => l.id === o.opportunityId),
        );
        expect(roi.totals.orders).toBe(leadOrders.length);
        expect(paise([roi.totals.ordersValue])).toBe(paise(leadOrders.map((o) => o.grandTotal)));

        // Quote to order against the quotes and orders lists, in total and per group.
        const quotes = allQuotes.filter((q) => data.sentInMonth.includes(q.id));
        const ordered = (ids: readonly string[]) =>
          confirmed.filter((o) => o.quoteId !== null && ids.includes(o.quoteId)).length;
        const toOrder = await as(who, (c) => readQuoteToOrder(c, { entityId: E, ...period }));
        expect(toOrder.totals.quotes).toBe(quotes.length);
        expect(toOrder.totals.orders).toBe(ordered(quotes.map((q) => q.id)));
        expect(toOrder.totals.accepted).toBe(
          quotes.filter((q) => q.state === 'accepted' || q.state === 'withdrawn').length,
        );
        const untimed: string[] = Object.values(data.sentUntimed);
        expect(toOrder.withoutSentTime).toBe(
          allQuotes.filter((q) => untimed.includes(q.id)).length,
        );
        // Every fixture lead is on the farmer pumps pipeline.
        expect(toOrder.rows.map((r) => [r.key, r.quotes, r.orders])).toEqual(
          quotes.length === 0 ? [] : [['farmer_pumps', quotes.length, toOrder.totals.orders]],
        );
        const ownerOf = new Map(listed.map((l) => [l.id, l.ownerId]));
        const perCaller = await as(who, (c) =>
          readQuoteToOrder(c, { entityId: E, ...period, groupBy: 'caller' }),
        );
        expect(perCaller.rows.reduce((n, r) => n + r.quotes, 0)).toBe(quotes.length);
        for (const row of perCaller.rows) {
          const mine = quotes.filter((q) => ownerOf.get(q.opportunityId) === row.key);
          expect([row.quotes, row.orders], row.key ?? 'none').toEqual([
            mine.length,
            ordered(mine.map((q) => q.id)),
          ]);
        }
      }

      // Project cycle against the projects list.
      if (!mayRead(who, GRANT.project_cycle)) {
        await expect(
          as(who, (c) => readProjectCycle(c, { entityId: E, ...period })),
        ).rejects.toMatchObject({ code: 'forbidden' });
      } else {
        const projects = (await everyProject(who)).filter(
          (p) => data.projects.includes(p.id) && p.state !== 'cancelled',
        );
        const cycle = await as(who, (c) => readProjectCycle(c, { entityId: E, ...period }));
        expect(cycle.projects).toBe(projects.length);
        // Each step's counts against the projects' own steps on their pages.
        const steps = (
          await Promise.all(
            projects.map((p) =>
              as(who, (c) => getProject(c, { entityId: E, projectId: p.id })).then(
                (view) => view.project.milestones,
              ),
            ),
          )
        ).flat();
        for (const row of cycle.rows) {
          const of = steps.filter((m) => m.key === row.key);
          expect([row.done, row.skipped, row.open], row.key).toEqual([
            of.filter((m) => m.state === 'done').length,
            of.filter((m) => m.state === 'skipped').length,
            of.filter((m) => m.state === 'open').length,
          ]);
        }
        expect(cycle.rows.reduce((n, r) => n + r.done + r.skipped + r.open, 0)).toBe(steps.length);

        // Each subsidy gate's counts and median against the projects' Subsidy tabs (J4).
        const gates = (
          await Promise.all(
            projects
              .filter((p) => p.flow === 'surya_ghar')
              .map((p) =>
                as(who, (c) => getSubsidyFlow(c, { entityId: E, projectId: p.id })).then(
                  (view) => view.flow?.gates ?? [],
                ),
              ),
          )
        ).flat();
        expect(cycle.gates).toEqual(
          SUBSIDY_GATE_KEYS.flatMap((gate) => {
            const of = gates.filter((g) => g.gate === gate);
            const answered = of.filter((g) => g.state === 'approved' || g.state === 'rejected');
            return of.length === 0
              ? []
              : [
                  {
                    gate,
                    approved: of.filter((g) => g.state === 'approved').length,
                    returned: of.filter((g) => g.state === 'rejected').length,
                    waiting: of.filter((g) => g.state === 'submitted').length,
                    notSent: of.filter((g) => g.state === 'pending').length,
                    medianDays: percentile(
                      answered.map(
                        (g) =>
                          (Date.parse(g.decidedAt ?? '') - Date.parse(g.submittedAt ?? '')) /
                          DAY_MS,
                      ),
                      0.5,
                    ),
                  },
                ];
          }),
        );
      }

      // Subsidy status against each project's Subsidy tab and the subsidy queue (J4).
      if (!mayRead(who, GRANT.subsidy_status)) {
        await expect(
          as(who, (c) => readSubsidyStatus(c, { entityId: E, ...period })),
        ).rejects.toMatchObject({ code: 'forbidden' });
      } else {
        const suryaGhar = (await everyProject(who)).filter(
          (p) => data.projects.includes(p.id) && p.flow === 'surya_ghar',
        );
        const stages = (
          await Promise.all(
            suryaGhar.map((p) =>
              as(who, (c) => getSubsidyFlow(c, { entityId: E, projectId: p.id })),
            ),
          )
        ).flatMap((view) => (view.flow === null ? [] : [view.flow.stage]));
        const status = await as(who, (c) => readSubsidyStatus(c, { entityId: E, ...period }));
        expect(status.applications).toBe(stages.length);
        expect(status.rows.map((r) => [r.stage, r.applications])).toEqual(
          SUBSIDY_STAGES.flatMap((stage) => {
            const n = stages.filter((x) => x === stage).length;
            return n === 0 ? [] : [[stage, n]];
          }),
        );
        // Projects has each flow that goes on at its stage, those on hold apart, as the status
        // counts them there.
        const board = async (view: 'going' | 'held') =>
          everyPage((cursor) =>
            as(who, (c) =>
              readProjectBoard(c, { view, entityId: E, flow: 'surya_ghar', limit: 100, cursor }),
            ).then((page) => ({ items: page.rows, nextCursor: page.nextCursor })),
          );
        const going = [...(await board('going')), ...(await board('held'))].filter((p) =>
          data.projects.includes(p.id),
        );
        for (const { stage, applications } of status.rows) {
          if (stage === 'completed' || stage === 'cancelled') continue;
          expect(going.filter((p) => p.step.key === stage).length, stage).toBe(applications);
        }
      }

      // Order fulfilment time against the orders list, each order's page and its Dispatch tab.
      if (!mayRead(who, GRANT.fulfilment)) {
        await expect(
          as(who, (c) => readFulfilment(c, { entityId: E, ...period }, fulfilmentNow())),
        ).rejects.toMatchObject({ code: 'forbidden' });
      } else {
        const orders = (
          await everyPage((cursor) =>
            as(who, (c) =>
              listSalesOrders(c, { entityId: E, limit: 100, cursor }).then((p) => ({
                items: p.items,
                nextCursor: p.nextCursor,
              })),
            ),
          )
        ).filter((o) => data.orders.includes(o.id) && !['draft', 'cancelled'].includes(o.state));
        const timed = await Promise.all(
          orders.map(async (o) => {
            const page = await as(who, (c) =>
              readSalesOrder({ ...c, now: fulfilmentNow() }, E, o.id),
            );
            const tab = await as(who, (c) =>
              listOrderDispatches(c, { entityId: E, salesOrderId: o.id }),
            );
            const delivered = tab.dispatches.flatMap((d) =>
              d.state === 'delivered' && d.deliveredAt !== null ? [Date.parse(d.deliveredAt)] : [],
            );
            const confirmedAt = Date.parse(page.confirmedAt ?? '');
            const done = ['dispatched', 'invoiced', 'closed'].includes(o.state);
            return {
              segment: o.opportunityId === null ? 'dealer_wholesale' : 'farmer_pumps',
              done,
              open: ['confirmed', 'partially_dispatched'].includes(o.state),
              days:
                done && delivered.length > 0
                  ? (Math.max(...delivered) - confirmedAt) / DAY_MS
                  : null,
              confirmedAt,
            };
          }),
        );
        const figures = (of: typeof timed) => {
          const days = of.flatMap((o) => (o.days === null ? [] : [o.days]));
          const open = of.filter((o) => o.open);
          return {
            orders: of.length,
            delivered: of.filter((o) => o.done).length,
            open: open.length,
            medianDays: percentile(days, 0.5),
            p90Days: percentile(days, 0.9),
            oldestOpenDays:
              open.length === 0
                ? null
                : Math.floor(
                    (fulfilmentNow().getTime() - Math.min(...open.map((o) => o.confirmedAt))) /
                      DAY_MS,
                  ),
          };
        };
        const fulfilment = await as(who, (c) =>
          readFulfilment(c, { entityId: E, ...period }, fulfilmentNow()),
        );
        expect(fulfilment.totals).toEqual(figures(timed));
        expect(fulfilment.rows).toEqual(
          (['farmer_pumps', 'dealer_wholesale'] as const).flatMap((segment) => {
            const of = timed.filter((o) => o.segment === segment);
            return of.length === 0 ? [] : [{ segment, ...figures(of) }];
          }),
        );
      }

      // Loan status against each order's loans.
      if (!mayRead(who, GRANT.loan_status)) {
        await expect(
          as(who, (c) => readLoanStatus(c, { entityId: E, ...period })),
        ).rejects.toMatchObject({ code: 'forbidden' });
      } else {
        const loans = (
          await Promise.all(
            data.orders.map((orderId) =>
              as(who, (c) => getOrderLoans(c, { entityId: E, orderId })).then(
                (o) => o.loans,
                () => [],
              ),
            ),
          )
        ).flat();
        const status = await as(who, (c) => readLoanStatus(c, { entityId: E, ...period }));
        expect(status.loans).toBe(loans.length);
        for (const row of status.rows) {
          expect(row.loans, row.state).toBe(loans.filter((l) => l.state === row.state).length);
        }
      }
    });
  }
});

describe('the figures themselves', () => {
  it('counts the funnel by caller, source and campaign for the Executive', async () => {
    const exec = data.people.executive;
    const byCaller = await as(exec, (c) =>
      readFunnel(c, { entityId: E, ...period, groupBy: 'caller' }),
    );
    expect(byCaller.totals).toEqual({ leads: 5, qualified: 3, quoted: 4, won: 2, lost: 1 });
    const a = byCaller.rows.find((r) => r.key === data.people.tele_caller_cc.id);
    expect(a).toMatchObject({
      name: 'Report Caller A',
      leads: 3,
      qualified: 2,
      quoted: 3,
      won: 1,
      lost: 1,
    });
    const b = byCaller.rows.find((r) => r.key === data.otherCaller.id);
    expect(b).toMatchObject({ leads: 2, qualified: 1, quoted: 1, won: 1, lost: 0 });

    const byCampaign = await as(exec, (c) =>
      readFunnel(c, { entityId: E, ...period, groupBy: 'campaign' }),
    );
    expect(byCampaign.rows).toEqual([
      {
        key: 'rp1a-spring',
        name: 'rp1a-spring',
        leads: 2,
        qualified: 2,
        quoted: 2,
        won: 2,
        lost: 0,
      },
      { key: null, name: null, leads: 2, qualified: 0, quoted: 1, won: 0, lost: 1 },
      { key: 'c-77', name: 'c-77', leads: 1, qualified: 1, quoted: 1, won: 0, lost: 0 },
    ]);

    const bySource = await as(exec, (c) => readFunnel(c, { entityId: E, ...period }));
    expect(bySource.groupBy).toBe('source');
    const [s1, s2] = data.sources;
    expect(bySource.rows.find((r) => r.key === s1)?.leads).toBe(2);
    expect(bySource.rows.find((r) => r.key === s2)?.leads).toBe(2);
    expect(bySource.rows.find((r) => r.key === null)).toMatchObject({ name: null, leads: 1 });

    // Another segment's leads are not this pipeline's.
    const rooftop = await as(exec, (c) =>
      readFunnel(c, { entityId: E, ...period, segment: 'residential_rooftop' }),
    );
    expect(rooftop.totals.leads).toBe(0);
  });

  it('gives a Sales Team Lead their team’s leads only', async () => {
    const lead = data.people.sales_team_lead;
    const funnel = await as(lead, (c) =>
      readFunnel(c, { entityId: E, ...period, groupBy: 'caller' }),
    );
    expect(funnel.totals).toEqual({ leads: 3, qualified: 2, quoted: 3, won: 1, lost: 1 });
    expect(funnel.rows.map((r) => r.key)).toEqual([data.people.tele_caller_cc.id]);
    const toOrder = await as(lead, (c) => readQuoteToOrder(c, { entityId: E, ...period }));
    expect(toOrder.totals).toEqual({ quotes: 2, accepted: 1, orders: 1, ratePercent: 50 });
    const roi = await as(lead, (c) => readAdRoi(c, { entityId: E, ...period }));
    expect(roi.totals).toEqual({ leads: 3, won: 1, orders: 1, ordersValue: '1000.00' });
  });

  it('counts ad ROI as attribution: leads, won, and the orders confirmed from them', async () => {
    const roi = await as(data.people.executive, (c) => readAdRoi(c, { entityId: E, ...period }));
    expect(roi.totals).toEqual({ leads: 5, won: 2, orders: 2, ordersValue: '3500.50' });
    const spring = roi.rows.filter((r) => r.campaign === 'rp1a-spring');
    expect(spring.reduce((n, r) => n + r.orders, 0)).toBe(2);
  });

  it('counts quotes that went out, those accepted and the orders from them', async () => {
    const exec = data.people.executive;
    const bySegment = await as(exec, (c) => readQuoteToOrder(c, { entityId: E, ...period }));
    // Q1 accepted with its order, Q2 sent, Q4 accepted then withdrawn with its order cancelled,
    // Q5 accepted with its order, made before the month and sent in it. Left out: the draft, the
    // replaced quote, the one sent after the month and the two sent before sent times were kept.
    expect(bySegment.totals).toEqual({ quotes: 4, accepted: 3, orders: 2, ratePercent: 50 });
    expect(bySegment.rows).toEqual([
      { key: 'farmer_pumps', name: null, quotes: 4, accepted: 3, orders: 2, ratePercent: 50 },
    ]);
    const byCaller = await as(exec, (c) =>
      readQuoteToOrder(c, { entityId: E, ...period, groupBy: 'caller' }),
    );
    expect(byCaller.rows.find((r) => r.key === data.otherCaller.id)).toMatchObject({
      quotes: 2,
      accepted: 2,
      orders: 1,
      ratePercent: 50,
    });
  });

  it('says how many sent quotes it left out for want of a sent time, and dates none of them', async () => {
    const exec = data.people.executive;
    const read = (filters: Partial<QuoteToOrderInput> = {}) =>
      as(exec, (c) => readQuoteToOrder(c, { entityId: E, ...period, ...filters }));
    expect((await read()).withoutSentTime).toBe(2);
    expect((await read({ groupBy: 'caller' })).withoutSentTime).toBe(2);
    expect((await read({ segment: 'farmer_pumps' })).withoutSentTime).toBe(2);
    expect((await read({ segment: 'residential_rooftop' })).withoutSentTime).toBe(0);
    // A team lead is told of their own team's only.
    const mine = await as(data.people.sales_team_lead, (c) =>
      readQuoteToOrder(c, { entityId: E, ...period }),
    );
    expect(mine.withoutSentTime).toBe(1);
    // The month after: the quote sent in it, though made before; none of the untimed ones.
    const after = (days: number) =>
      new Date(Date.parse(data.to) + days * 86_400_000).toISOString().slice(0, 10);
    const next = await as(exec, (c) =>
      readQuoteToOrder(c, { entityId: E, from: after(1), to: after(20) }),
    );
    expect(next.totals).toEqual({ quotes: 1, accepted: 0, orders: 0, ratePercent: 0 });
    expect(next.withoutSentTime).toBe(0);
  });

  it('times each project step from the one before, skipped steps counted apart', async () => {
    const cycle = await as(data.people.project_manager, (c) =>
      readProjectCycle(c, { entityId: E, ...period }),
    );
    expect(cycle.projects).toBe(3);
    // Who waits at a step now is counted over the whole company, beside its list
    // (`report-pages.test.ts`).
    const waitingNow = expect.any(Number) as number;
    expect(stepsOfTheDays(cycle.rows)).toEqual([
      {
        key: 'site_survey',
        title: null,
        position: 1,
        done: 2,
        skipped: 0,
        open: 0,
        medianDays: 1.5,
        p90Days: 1.9,
        waitingNow,
      },
      {
        key: 'installation',
        title: null,
        position: 2,
        done: 1,
        skipped: 1,
        open: 0,
        medianDays: 4,
        p90Days: 4,
        waitingNow,
      },
      {
        key: 'handover',
        title: null,
        position: 3,
        done: 1,
        skipped: 0,
        open: 1,
        medianDays: 9,
        p90Days: 9,
        waitingNow,
      },
    ]);
    // J4's gates of P2 and P4 (P3's project is cancelled): registration answered in 3 and 1 days,
    // feasibility returned after 2 and approved after 5, the net meter sent once and not yet sent.
    expect(cycle.gates).toEqual([
      {
        gate: 'portal_registration',
        approved: 2,
        returned: 0,
        waiting: 0,
        notSent: 0,
        medianDays: 2,
      },
      { gate: 'feasibility', approved: 1, returned: 1, waiting: 0, notSent: 0, medianDays: 3.5 },
      { gate: 'net_metering', approved: 0, returned: 0, waiting: 1, notSent: 1, medianDays: null },
    ]);
  });

  it('counts the subsidy applications opened in the period by stage, with the oldest’s days at it (J4)', async () => {
    const status = await as(data.people.project_manager, (c) =>
      readSubsidyStatus(c, { entityId: E, ...period }),
    );
    expect(status.rows).toEqual([
      { stage: 'feasibility', applications: 1, oldestDays: 6 },
      { stage: 'net_metering', applications: 1, oldestDays: 4 },
      { stage: 'cancelled', applications: 1, oldestDays: 2 },
    ]);
    expect(status.applications).toBe(3);
    expect(status.truncated).toBe(false);
    // A period before the fixture's opened none.
    const before = await as(data.people.project_manager, (c) =>
      readSubsidyStatus(c, { entityId: E, from: '2100-01-01', to: '2100-01-31' }),
    );
    expect([before.rows, before.applications]).toEqual([[], 0]);
  });

  it('times the orders from confirmed to their last delivered dispatch, by business line', async () => {
    const fulfilment = await as(data.people.executive, (c) =>
      readFulfilment(c, { entityId: E, ...period }, fulfilmentNow()),
    );
    // O1 partly delivered and open since day 13; O3 delivered in two parts, the last 7 days after
    // it was confirmed; O4, a dealer's order with no lead, delivered in 2 days; O2 cancelled.
    expect(fulfilment.rows).toEqual([
      {
        segment: 'farmer_pumps',
        orders: 2,
        delivered: 1,
        open: 1,
        medianDays: 7,
        p90Days: 7,
        oldestOpenDays: 15,
      },
      {
        segment: 'dealer_wholesale',
        orders: 1,
        delivered: 1,
        open: 0,
        medianDays: 2,
        p90Days: 2,
        oldestOpenDays: null,
      },
    ]);
    expect(fulfilment.totals).toEqual({
      orders: 3,
      delivered: 2,
      open: 1,
      medianDays: 4.5,
      p90Days: 6.5,
      oldestOpenDays: 15,
    });
    expect(fulfilment.truncated).toBe(false);
  });

  it('counts the loans applied for in the period by state, with the oldest’s days in it', async () => {
    const status = await as(data.people.accounts, (c) =>
      readLoanStatus(c, { entityId: E, ...period }),
    );
    expect(status.rows).toEqual([
      { state: 'applied', loans: 1, oldestDays: 5 },
      { state: 'sanctioned', loans: 1, oldestDays: 5 },
      { state: 'rejected', loans: 1, oldestDays: 5 },
    ]);
  });

  it('reads this month by default, and refuses a period backwards or over 366 days', async () => {
    const exec = data.people.executive;
    const now = new Date('2026-12-15T06:00:00Z');
    const month = await as(exec, (c) => readFunnel(c, { entityId: E }, now));
    expect([month.from, month.to]).toEqual(['2026-12-01', '2026-12-15']);
    await expect(
      as(exec, (c) => readFunnel(c, { entityId: E, from: '2026-12-10', to: '2026-12-01' })),
    ).rejects.toMatchObject({
      code: 'validation_failed',
      details: { reason: 'report_period_backwards' },
    });
    await expect(
      as(exec, (c) => readFunnel(c, { entityId: E, from: '2025-01-01', to: '2026-01-02' })),
    ).rejects.toMatchObject({
      code: 'validation_failed',
      details: { reason: 'report_period_too_long' },
    });
    const leap = await as(exec, (c) =>
      readFunnel(c, { entityId: E, from: '2028-01-01', to: '2028-12-31' }),
    );
    expect(leap.to).toBe('2028-12-31');
  });
});

describe('the gates (point 3)', () => {
  const reads: Record<keyof typeof GRANT, (c: Ctx, entityId: number) => Promise<unknown>> = {
    funnel: (c: Ctx, entityId: number) => readFunnel(c, { entityId, ...period }),
    ad_roi: (c: Ctx, entityId: number) => readAdRoi(c, { entityId, ...period }),
    quote_to_order: (c: Ctx, entityId: number) => readQuoteToOrder(c, { entityId, ...period }),
    fulfilment: (c: Ctx, entityId: number) => readFulfilment(c, { entityId, ...period }),
    project_cycle: (c: Ctx, entityId: number) => readProjectCycle(c, { entityId, ...period }),
    loan_status: (c: Ctx, entityId: number) => readLoanStatus(c, { entityId, ...period }),
    subsidy_status: (c: Ctx, entityId: number) => readSubsidyStatus(c, { entityId, ...period }),
  };

  it('refuses each report without reports.read, even to a holder of its own grant', async () => {
    const executive = data.people.executive;
    const without: Principal = {
      ...executive,
      permissions: executive.permissions.filter((g) => g.key !== 'reports.read'),
    };
    for (const [key, read] of Object.entries(reads)) {
      await expect(
        as(without, (c) => read(c, E)),
        key,
      ).rejects.toMatchObject({
        code: 'forbidden',
        details: { permission: 'reports.read' },
      });
    }
  });

  it('refuses each report without each of its own grants', async () => {
    for (const [key, read] of Object.entries(reads)) {
      for (const { permission: grant } of GRANT[key as keyof typeof GRANT]) {
        const executive = data.people.executive;
        const without: Principal = {
          ...executive,
          permissions: executive.permissions.filter((g) => g.key !== grant),
        };
        await expect(
          as(without, (c) => read(c, E)),
          `${key} without ${grant}`,
        ).rejects.toMatchObject({
          code: 'forbidden',
          details: { permission: grant },
        });
      }
    }
  });

  it('refuses loan status to the Inventory Manager, who reads customers but no customer orders', async () => {
    // `sales_orders_read` opens a customer's order with its lead: the Inventory Manager holds
    // `crm.account.read` but no `crm.lead.read`, so the report would always be empty.
    const inventory = data.people.inventory_manager;
    expect(hasGrant(inventory.permissions, 'crm.account.read', 'own')).toBe(true);
    await expect(
      as(inventory, (c) => readLoanStatus(c, { entityId: E, ...period })),
    ).rejects.toMatchObject({ code: 'forbidden', details: { permission: 'crm.lead.read' } });
    // The roles that read customer orders still read it.
    for (const role of ['executive', 'general_manager', 'project_manager', 'accounts'] as const) {
      const status = await as(data.people[role], (c) =>
        readLoanStatus(c, { entityId: E, ...period }),
      );
      expect(status.loans, role).toBe(3);
    }
  });

  it('refuses each report for a company outside the request', async () => {
    for (const [key, read] of Object.entries(reads)) {
      await expect(
        as(data.people.executive, (c) => read(c, 2)),
        key,
      ).rejects.toMatchObject({
        code: 'forbidden',
      });
    }
  });

  it('refuses the stock valuation without finance.cost.read, and without reports.read', async () => {
    const asOf = data.to;
    // The General Manager reads reports but no cost.
    await expect(
      as(data.people.general_manager, (c) => readStockValuationReport(c, { entityId: E, asOf })),
    ).rejects.toMatchObject({ code: 'forbidden', details: { permission: 'finance.cost.read' } });
    const accounts = data.people.accounts;
    const report = await as(accounts, (c) => readStockValuationReport(c, { entityId: E, asOf }));
    expect(report.report).toBe('stock_valuation');
    const without: Principal = {
      ...accounts,
      permissions: accounts.permissions.filter((g) => g.key !== 'reports.read'),
    };
    await expect(
      as(without, (c) => readStockValuationReport(c, { entityId: E, asOf })),
    ).rejects.toMatchObject({ code: 'forbidden', details: { permission: 'reports.read' } });
  });

  it('refuses no principal by kind: an agent holding reports.read and the lead grant reads counts', async () => {
    const chief = principalFor('agent:chief', [E]);
    const granted: Principal = {
      ...chief,
      permissions: [
        ...chief.permissions.filter((g) => g.key !== 'reports.read'),
        { key: 'reports.read', scope: 'entity' },
      ],
    };
    const funnel = await as(granted, (c) => readFunnel(c, { entityId: E, ...period }));
    expect(funnel.totals.leads).toBe(5);
  });
});

describe('no RP1a figure carries a cost, margin or rate (point 3)', () => {
  /** Every key a schema can answer, nested objects and arrays included. */
  function keysOf(schema: z.ZodType): string[] {
    const def = (schema as unknown as { def: Record<string, unknown> }).def;
    const type = def.type as string;
    if (type === 'object') {
      const shape = def.shape as Record<string, z.ZodType>;
      return Object.entries(shape).flatMap(([k, v]) => [k, ...keysOf(v)]);
    }
    if (type === 'array') return keysOf(def.element as z.ZodType);
    if (type === 'nullable' || type === 'optional' || type === 'default') {
      return keysOf(def.innerType as z.ZodType);
    }
    if (type === 'union') return (def.options as z.ZodType[]).flatMap((o) => keysOf(o));
    return [];
  }
  // A cost, a margin or profit, a stock value, or a price or rate (a purchase rate, a unit price).
  // `ratePercent` (orders per quote) and `purchaseOrdersOverdue` (a count) are neither.
  const RESTRICTED = /cost|margin|profit|valuation|price|rate$/i;

  it('finds no cost, margin or rate key in a report or home answer', () => {
    for (const dto of [
      FunnelDto,
      AdRoiDto,
      QuoteToOrderDto,
      FulfilmentDto,
      ProjectCycleDto,
      LoanStatusDto,
      SubsidyStatusDto,
      SalesBySegmentHomeDto,
      CashHomeDto,
      AgentHomeDto,
      ManagerSlaDto,
    ]) {
      const keys = keysOf(dto);
      expect(keys.length).toBeGreaterThan(0);
      for (const key of keys) {
        expect(key, key).not.toMatch(RESTRICTED);
      }
    }
  });
});
