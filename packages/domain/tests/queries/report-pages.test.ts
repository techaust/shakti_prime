import {
  FunnelRowDto,
  LeadsAndOrdersDto,
  newId,
  PROJECT_CYCLE_KINDS,
  ReportPageDto,
  STAFF_ROLE_KEYS,
  type FunnelGroup,
  type LibraryReport,
  type Principal,
  type ProjectCycleKind,
  type ReportBeforeDto,
  type StaffRoleKey,
} from '@shakti/contracts';
import { loadUserGrants } from '@shakti/db/grants';
import {
  asMigrator,
  asPrincipal,
  closeDb,
  createTestTeam,
  createTestUser,
} from '@shakti/db/testing';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { principalForEntity, resolvePrincipalFromGrants } from '../../src/auth/resolve-principal';
import { readAgeing } from '../../src/queries/finance/ageing';
import {
  readBackorders,
  readMovements,
  readPurchaseOrderReport,
  readStockAgeing,
  readStockOnHand,
} from '../../src/queries/inventory/reports';
import { readStockValuation } from '../../src/queries/inventory/stock';
import { homeSales, homeSalesBySegment } from '../../src/queries/home/home';
import { readProjectBoard } from '../../src/queries/projects/project-board';
import {
  readAdRoi,
  readFulfilment,
  readFunnel,
  readIncentiveStatements,
  readJobCostsAgainstBudget,
  readLeadsAndOrders,
  readLeadsAndOrdersBefore,
  readOrdersConfirmed,
  readProjectCycle,
  readQuoteToOrder,
  readReportBefore,
  readReportPage,
  reportLibrary,
} from '../../src/queries/reports/index';
import {
  dayOf,
  removeReportData,
  seedReportData,
  stepsOfTheDays,
  type ReportData,
} from '../fixtures/report-data';

// The pages of the report library (docs/runs/phase7/vs-insight.md, points 1, 3, 4 and 6): a report
// and the totals of the matching earlier days, each under the viewer's own rights; leads by business
// line; the steps of one kind of project in the order of the work; and the library each of the
// eleven roles is offered, against the grants seeded for it. The rows are the report library's
// fixture, one month of company 3 in a year no other run uses, and a few more made here.

const E = 3;
const OTHER = 2;
let data: ReportData;

type Ctx = Parameters<typeof readFunnel>[0];
const as = <T>(who: Principal, read: (ctx: Ctx) => Promise<T>) =>
  asPrincipal(who, (context) => read(context));

/** Noon in India on a day of the month after the fixture's (`1`), or two after it (`2`). */
function monthsAfter(months: number, day: number): Date {
  const [year, month] = data.from.split('-').map(Number);
  const first = new Date(Date.UTC(year ?? 0, (month ?? 1) - 1 + months, day));
  return new Date(`${first.toISOString().slice(0, 10)}T12:00:00+05:30`);
}

const forbidden = { code: 'forbidden' };

/** The projects made here, beside the fixture's three. */
const extra = { newer: newId(), commercial: newId() };

beforeAll(async () => {
  data = await seedReportData(E);
  const lead = data.leads[4];
  const by = data.people.executive.id;
  await asMigrator((m) =>
    m.begin(async (tx) => {
      await tx`set local session_replication_role = replica`;
      // The fifth lead is a rooftop one, so the period has leads of two business lines.
      await tx`update opportunities set pipeline_id =
                 (select id from pipelines where segment = 'residential_rooftop' order by id limit 1)
                where id = ${lead?.id ?? ''}`;
      const project = (id: string, segment: string, day: number) => tx`
        insert into projects (id, entity_id, project_no, fy, sales_order_id, account_id, segment,
                              scheme, flow, state, created_at, created_by, updated_by)
        values (${id}, ${E}, ${`RPT/${newId()}`}, ${data.fy}, ${newId()}, ${lead?.accountId ?? ''},
                ${segment}, 'none', 'standard', 'active', ${dayOf(data, day)}, ${by}, ${by})`;
      const steps = async (id: string, of: readonly [key: string, doneDay: number | null][]) => {
        for (const [i, [key, doneDay]] of of.entries()) {
          await tx`
            insert into project_milestones (id, entity_id, project_id, position, key, state, done_at, done_by)
            values (${newId()}, ${E}, ${id}, ${i + 1}, ${key}, ${doneDay === null ? 'open' : 'done'},
                    ${doneDay === null ? null : dayOf(data, doneDay)}, ${doneDay === null ? null : by})`;
        }
      };
      // A farmer pump project made after the fixture's, with a newer checklist: a step between
      // the survey and the installation.
      await project(extra.newer, 'farmer_pumps', 16);
      await steps(extra.newer, [
        ['site_survey', 17],
        ['load_sanction', 19],
        ['installation', 25],
        ['handover', null],
      ]);
      // A commercial project whose flow has the same keys in another order.
      await project(extra.commercial, 'commercial_epc', 16);
      await steps(extra.commercial, [
        ['installation', 26],
        ['design', 27],
        ['site_survey', null],
      ]);
    }),
  );
});

afterAll(async () => {
  await asMigrator((m) =>
    m.begin(async (tx) => {
      await tx`set local session_replication_role = replica`;
      const made = Object.values(extra);
      await tx`delete from project_milestones where project_id = any(${made}::uuid[])`;
      await tx`delete from projects where id = any(${made}::uuid[])`;
    }),
  );
  await removeReportData(data);
  await closeDb();
});

const EMPTY_PAGE = { period: 'this_month', filters: {} } as const;

describe('last month beside this month (point 4)', () => {
  const VIEWERS = ['executive', 'sales_team_lead', 'accounts'] as const;

  for (const role of VIEWERS) {
    it(`${role}: the leads and orders of the days compared are the reports' own for those days`, async () => {
      const who = data.people[role];
      const now = monthsAfter(1, 27);
      const input = { entityId: E, ...EMPTY_PAGE };
      const page = await as(who, (c) => readLeadsAndOrders(c, input, now));
      const before = await as(who, (c) => readLeadsAndOrdersBefore(c, input, now));
      expect(before.from).toBe(data.from);
      expect(before.to).toBe(`${data.from.slice(0, 8)}27`);
      const { from, to } = before;
      const funnel = await as(who, (c) => readFunnel(c, { entityId: E, from, to }, now));
      const roi = await as(who, (c) => readAdRoi(c, { entityId: E, from, to }, now));
      expect(before.totals).toEqual({
        ...funnel.totals,
        orders: roi.totals.orders,
        ordersValue: roi.totals.ordersValue,
      });
      // A team lead's comparison is their team's: three of the five leads.
      expect(before.totals.leads).toBe(role === 'sales_team_lead' ? 3 : 5);
      // Nothing was made in this month, and the page says so with noughts.
      expect(page.totals.leads).toBe(0);
    });

    it(`${role}: a business line narrows the days compared too`, async () => {
      const before = await as(data.people[role], (c) =>
        readLeadsAndOrdersBefore(
          c,
          { entityId: E, period: 'this_month', filters: { segment: 'residential_rooftop' } },
          monthsAfter(1, 27),
        ),
      );
      expect(before.totals.leads).toBe(role === 'sales_team_lead' ? 0 : 1);
    });
  }

  it('gives each report the totals the same report gives for last month', async () => {
    const now = monthsAfter(2, 9);
    const dates = { from: data.from, to: data.to };
    for (const role of VIEWERS) {
      const who = data.people[role];
      const before = <R extends ReportBeforeDto['report']>(report: R) =>
        as(who, (c) =>
          readReportBefore(c, { report, entityId: E, period: 'last_month', filters: {} }, now),
        ) as Promise<Extract<ReportBeforeDto, { report: R }>>;
      const quotes = await before('quote_to_order');
      expect(quotes).toEqual({
        report: 'quote_to_order',
        ...dates,
        totals: (await as(who, (c) => readQuoteToOrder(c, { entityId: E, ...dates }, now))).totals,
      });
      expect(quotes.totals.quotes).toBe(role === 'sales_team_lead' ? 2 : 4);

      // A team lead reads no stock and no projects, so neither of the other two.
      if (role === 'sales_team_lead') {
        await expect(before('fulfilment')).rejects.toMatchObject(forbidden);
        await expect(before('project_cycle')).rejects.toMatchObject(forbidden);
        continue;
      }
      expect(await before('fulfilment')).toEqual({
        report: 'fulfilment',
        ...dates,
        totals: (await as(who, (c) => readFulfilment(c, { entityId: E, ...dates }, now))).totals,
      });
      const same = await as(who, (c) => readProjectCycle(c, { entityId: E, ...dates }, now));
      expect(await before('project_cycle')).toEqual({
        report: 'project_cycle',
        ...dates,
        projects: same.projects,
        steps: stepsOfTheDays(same.rows).map((r) => ({ key: r.key, medianDays: r.medianDays })),
      });
      expect(same.projects).toBe(5);
    }
  });

  it('holds the report its download gives, with the filters the page sent', async () => {
    const who = data.people.executive;
    const now = monthsAfter(1, 9);
    const dates = { from: data.from, to: data.to };
    const filters = { groupBy: 'caller', segment: 'farmer_pumps' } as const;
    const page = await as(who, (c) =>
      readReportPage(
        c,
        { report: 'quote_to_order', entityId: E, period: 'last_month', filters },
        now,
      ),
    );
    expect(page).toEqual(
      await as(who, (c) => readQuoteToOrder(c, { entityId: E, ...dates, ...filters }, now)),
    );
    expect(ReportPageDto.safeParse(page).success).toBe(true);
  });

  it('compares chosen dates with as many days just before, and nothing with no earlier day', async () => {
    const who = data.people.executive;
    const now = monthsAfter(3, 9);
    // Days 13 to 18 hold the four quotes sent; the six days before hold none.
    const input = {
      report: 'quote_to_order',
      entityId: E,
      period: 'dates',
      filters: { from: dayOf(data, 13).slice(0, 10), to: dayOf(data, 18).slice(0, 10) },
    } as const;
    const page = await as(who, (c) => readReportPage(c, input, now));
    if (page.report !== 'quote_to_order') throw new Error('another report');
    expect(page.totals.quotes).toBe(4);
    expect(await as(who, (c) => readReportBefore(c, input, now))).toEqual({
      report: 'quote_to_order',
      from: dayOf(data, 7).slice(0, 10),
      to: dayOf(data, 12).slice(0, 10),
      totals: { quotes: 0, accepted: 0, orders: 0, ratePercent: null },
    });
  });

  it('has none for the reports of how things stand now', async () => {
    const now = monthsAfter(1, 9);
    for (const report of ['loan_status', 'subsidy_status'] as const) {
      const input = { report, entityId: E, period: 'last_month', filters: {} } as const;
      const page = await as(data.people.executive, (c) => readReportPage(c, input, now));
      expect(page, report).toMatchObject({ from: data.from, to: data.to });
      await expect(
        as(data.people.executive, (c) => readReportBefore(c, input, now)),
      ).rejects.toMatchObject({ code: 'validation_failed' });
    }
  });

  it('refuses dates beside a choice that sets its own, and chosen dates with no first day', async () => {
    const who = data.people.executive;
    for (const input of [
      { period: 'last_month', filters: { from: data.from } },
      { period: 'dates', filters: {} },
      { period: 'dates', filters: { to: data.to } },
    ] as const) {
      await expect(
        as(who, (c) => readLeadsAndOrders(c, { entityId: E, ...input })),
      ).rejects.toMatchObject({ code: 'validation_failed' });
    }
  });
});

describe('where leads and orders come from (point 3)', () => {
  const read = (who: Principal, groupBy: FunnelGroup) =>
    as(who, (c) =>
      readLeadsAndOrders(
        c,
        { entityId: E, period: 'last_month', filters: { groupBy } },
        monthsAfter(1, 9),
      ),
    );

  it('adds the business lines up to the total, for each viewer', async () => {
    for (const [role, lines] of [
      ['executive', { farmer_pumps: 4, residential_rooftop: 1 }],
      ['accounts', { farmer_pumps: 4, residential_rooftop: 1 }],
      ['sales_team_lead', { farmer_pumps: 3 }],
    ] as const) {
      const page = await read(data.people[role], 'segment');
      expect(Object.fromEntries(page.rows.map((r) => [r.key, r.leads])), role).toEqual(lines);
      for (const figure of ['leads', 'qualified', 'quoted', 'won', 'lost'] as const) {
        expect(
          page.rows.reduce((n, r) => n + r[figure], 0),
          `${role} ${figure}`,
        ).toBe(page.totals[figure]);
      }
    }
  });

  it('gives each tab the rows of its download, with the orders of ad ROI', async () => {
    const dates = { from: data.from, to: data.to };
    const paise = (v: string) => BigInt(v.replace('.', ''));
    for (const role of ['executive', 'sales_team_lead'] as const) {
      const who = data.people[role];
      const roi = await as(who, (c) => readAdRoi(c, { entityId: E, ...dates }));
      for (const groupBy of ['source', 'campaign', 'caller', 'segment'] as const) {
        const page = await read(who, groupBy);
        const funnel = await as(who, (c) => readFunnel(c, { entityId: E, ...dates, groupBy }));
        expect(LeadsAndOrdersDto.safeParse(page).success).toBe(true);
        expect(
          page.rows.map((row) => FunnelRowDto.strip().parse(row)),
          `${role} ${groupBy}`,
        ).toEqual(funnel.rows);
        expect(page.totals).toEqual({
          ...funnel.totals,
          orders: roi.totals.orders,
          ordersValue: roi.totals.ordersValue,
        });
        for (const row of page.rows) {
          if (groupBy === 'caller' || groupBy === 'segment') {
            expect([row.orders, row.ordersValue]).toEqual([null, null]);
            continue;
          }
          const same = roi.rows.filter(
            (r) => (groupBy === 'source' ? r.sourceId : r.campaign) === row.key,
          );
          expect(row.orders, `${groupBy} ${String(row.key)}`).toBe(
            same.reduce((n, r) => n + r.orders, 0),
          );
          expect(paise(row.ordersValue ?? '')).toBe(
            same.reduce((n, r) => n + paise(r.ordersValue), 0n),
          );
        }
      }
    }
  });
});

describe('the orders confirmed in the days, beside the orders of these leads (review F3)', () => {
  // The fixture's month as it ends: the days so far are the whole month Home counts.
  const inMonth = () => new Date(`${data.to}T18:00:00+05:30`);
  const input = (segment?: 'farmer_pumps' | 'dealer_wholesale') => ({
    entityId: E,
    period: 'this_month',
    filters: segment === undefined ? {} : { segment },
  });
  const read = (who: Principal, segment?: 'farmer_pumps' | 'dealer_wholesale') =>
    as(who, (c) => readOrdersConfirmed(c, input(segment), inMonth()));
  const ofLeads = async (who: Principal) =>
    (await as(who, (c) => readLeadsAndOrders(c, input(), inMonth()))).totals;

  it('are the ones Home counts this month, for whoever Home answers', async () => {
    for (const role of ['executive', 'general_manager', 'accounts'] as const) {
      const who = data.people[role];
      const confirmed = await read(who);
      const [home] = (await as(who, (c) => homeSales(c, inMonth()))).filter(
        (company) => company.entityId === E,
      );
      expect(confirmed, role).toEqual({
        orders: home?.ordersConfirmed,
        ordersValue: home?.ordersValue,
      });
      expect(confirmed?.orders, role).toBeGreaterThan(0);
      // They are another count than the orders of the leads of these days.
      expect(confirmed?.orders, role).not.toBe((await ofLeads(who)).orders);
    }
  });

  it('are those of the business line on the page', async () => {
    const who = data.people.executive;
    const lines = (await as(who, (c) => homeSalesBySegment(c, inMonth()))).find(
      (company) => company.entityId === E,
    );
    for (const segment of ['farmer_pumps', 'dealer_wholesale'] as const) {
      const line = lines?.segments.find((l) => l.segment === segment);
      expect(await read(who, segment), segment).toEqual({
        orders: line?.orders ?? 0,
        ordersValue: line?.ordersValue ?? '0.00',
      });
    }
  });

  it('are not told to a team lead, whom Home shows no such count', async () => {
    const who = data.people.sales_team_lead;
    await expect(as(who, (c) => homeSales(c, inMonth()))).rejects.toMatchObject(forbidden);
    expect(await read(who)).toBeNull();
    expect((await ofLeads(who)).leads).toBe(3);
  });
});

describe('a page opened as the day ends (review F10)', () => {
  it('means the days it was opened on in each of its reads, though midnight has passed', async () => {
    const who = data.people.executive;
    const after = new Date(monthsAfter(1, 1).getTime() - 12 * 3_600_000 + 1_000);
    const input = { entityId: E, period: 'this_month', filters: {} } as const;
    const days = { from: data.from, to: data.to };
    expect(await as(who, (c) => readLeadsAndOrders(c, input, after))).not.toMatchObject(days);
    const opened = { ...input, today: data.to };
    expect(await as(who, (c) => readLeadsAndOrders(c, opened, after))).toMatchObject(days);
    expect(
      await as(who, (c) => readReportPage(c, { report: 'fulfilment', ...opened }, after)),
    ).toMatchObject(days);
    expect(
      (await as(who, (c) => readJobCostsAgainstBudget(c, opened, after))).answer,
    ).toMatchObject(days);
    // The orders confirmed are those of that month too, not of the one that has begun.
    expect(await as(who, (c) => readOrdersConfirmed(c, opened, after))).toEqual(
      await as(who, (c) => readOrdersConfirmed(c, input, new Date(`${data.to}T18:00:00+05:30`))),
    );
    const before = await as(who, (c) => readLeadsAndOrdersBefore(c, opened, after));
    expect(before.from).toBe(monthsAfter(-1, 1).toISOString().slice(0, 10));
    expect(
      await as(who, (c) => readReportBefore(c, { report: 'fulfilment', ...opened }, after)),
    ).toMatchObject({ from: before.from, to: before.to });
  });
});

describe('days for each project step (point 6)', () => {
  const cycle = (kind?: ProjectCycleKind) =>
    as(data.people.project_manager, (c) =>
      readProjectCycle(c, { entityId: E, from: data.from, to: data.to, kind }),
    );

  it('gives one kind its own steps, once each, in the order of the work', async () => {
    const farmer = await cycle('farmer_pumps');
    // The newer checklist's step stands where it is done, between the survey and the installation.
    expect(stepsOfTheDays(farmer.rows).map((r) => r.key)).toEqual([
      'site_survey',
      'load_sanction',
      'installation',
      'handover',
    ]);
    expect(farmer.rows.map((r) => r.position)).toEqual(farmer.rows.map((_, i) => i + 1));
    expect(farmer).toMatchObject({ kind: 'farmer_pumps', projects: 2, gates: [] });
    // The commercial flow shares two of the keys, in an order of its own.
    const commercial = await cycle('commercial_epc');
    expect(stepsOfTheDays(commercial.rows).map((r) => r.key)).toEqual([
      'installation',
      'design',
      'site_survey',
    ]);
    expect(commercial.rows.map((r) => r.position)).toEqual(commercial.rows.map((_, i) => i + 1));
    expect(commercial.projects).toBe(1);
  });

  it('times the usual days and the days nine in ten take, of that kind alone', async () => {
    const farmer = await cycle('farmer_pumps');
    // Surveys of 2 days and 1; one sanction of 2; installations of 4 days and 6; no handover yet.
    expect(
      stepsOfTheDays(farmer.rows).map((r) => [r.key, r.done, r.open, r.medianDays, r.p90Days]),
    ).toEqual([
      ['site_survey', 2, 0, 1.5, 1.9],
      ['load_sanction', 1, 0, 2, 2],
      ['installation', 2, 0, 5, 5.8],
      ['handover', 0, 2, null, null],
    ]);
  });

  it('keeps the subsidy gates with PM Surya Ghar, and counts each project in one kind', async () => {
    const surya = await cycle('surya_ghar');
    expect(surya.projects).toBe(2);
    expect(surya.gates.map((g) => g.gate)).toEqual([
      'portal_registration',
      'feasibility',
      'net_metering',
    ]);
    // Every kind together counts each project once.
    const all = await cycle();
    expect(all.kind).toBeNull();
    const kinds = await Promise.all(PROJECT_CYCLE_KINDS.map((kind) => cycle(kind)));
    expect(kinds.reduce((n, k) => n + k.projects, 0)).toBe(all.projects);
    expect(all.gates).toEqual(surya.gates);
  });

  it('counts who waits at a step now as the projects list does by that step', async () => {
    for (const role of ['project_manager', 'accounts'] as const) {
      const who = data.people[role];
      for (const kind of ['farmer_pumps', 'commercial_epc'] as const) {
        const report = await as(who, (c) =>
          readProjectCycle(c, { entityId: E, from: data.from, to: data.to, kind }),
        );
        for (const row of report.rows) {
          let listed = 0;
          let cursor: string | undefined;
          do {
            const page = await as(who, (c) =>
              readProjectBoard(c, {
                view: 'going',
                entityId: E,
                segment: kind,
                step: row.key,
                limit: 100,
                cursor,
              }),
            );
            listed += page.rows.length;
            cursor = page.nextCursor ?? undefined;
          } while (cursor !== undefined);
          expect(row.waitingNow, `${role} ${kind} ${row.key}`).toBe(listed);
        }
      }
    }
    const farmer = await cycle('farmer_pumps');
    expect(farmer.rows.find((r) => r.key === 'handover')?.waitingNow).toBeGreaterThanOrEqual(2);
  });

  it('lists every step somebody waits at, whichever days are chosen (review F4)', async () => {
    const who = data.people.project_manager;
    // A project of the month before, whose own checklist has a step no project of the month has.
    const id = newId();
    const by = data.people.executive.id;
    const account = data.leads[4]?.accountId ?? '';
    const started = monthsAfter(-1, 10).toISOString();
    await asMigrator((m) =>
      m.begin(async (tx) => {
        await tx`set local session_replication_role = replica`;
        await tx`
          insert into projects (id, entity_id, project_no, fy, sales_order_id, account_id, segment,
                                scheme, flow, state, created_at, created_by, updated_by)
          values (${id}, ${E}, ${`RPT/${newId()}`}, ${data.fy}, ${newId()}, ${account},
                  'farmer_pumps', 'none', 'standard', 'active', ${started}, ${by}, ${by})`;
        for (const [i, key] of ['site_survey', 'pole_delivery', 'installation'].entries()) {
          await tx`
            insert into project_milestones (id, entity_id, project_id, position, key, title, state,
                                            done_at, done_by)
            values (${newId()}, ${E}, ${id}, ${i + 1}, ${key},
                    ${key === 'pole_delivery' ? 'Pole delivery' : null}, ${i === 0 ? 'done' : 'open'},
                    ${i === 0 ? started : null}, ${i === 0 ? by : null})`;
        }
      }),
    );
    try {
      const month = await cycle('farmer_pumps');
      // It stands where its own checklist has it, with nothing timed; the steps timed are as before.
      const timed = stepsOfTheDays(month.rows);
      expect(
        month.rows
          .filter((r) => timed.includes(r) || r.key === 'pole_delivery')
          .map((r) => [r.key, r.medianDays]),
      ).toEqual([
        ['site_survey', 1.5],
        ['pole_delivery', null],
        ['load_sanction', 2],
        ['installation', 5],
        ['handover', null],
      ]);
      expect(month.rows.map((r) => r.position)).toEqual(month.rows.map((_, i) => i + 1));
      expect(month.projects).toBe(2);
      const place = month.rows.findIndex((r) => r.key === 'pole_delivery');
      expect(month.rows[place]).toEqual({
        key: 'pole_delivery',
        title: 'Pole delivery',
        position: place + 1,
        done: 0,
        skipped: 0,
        open: 0,
        medianDays: null,
        p90Days: null,
        waitingNow: 1,
      });
      // Days in which nothing started show the same steps waited at, and the same numbers.
      const [year, start] = [Number(data.from.slice(0, 4)), data.from.slice(4)];
      for (const kind of ['farmer_pumps', undefined] as const) {
        const read = (from: string, to: string) =>
          as(who, (c) => readProjectCycle(c, { entityId: E, from, to, kind }));
        const nothing = await read(
          `${String(year - 1)}${start}`,
          `${String(year - 1)}${start.slice(0, 4)}09`,
        );
        const waited = (report: typeof nothing) =>
          report.rows.filter((r) => r.waitingNow > 0).map((r) => [r.key, r.waitingNow]);
        expect(nothing.projects).toBe(0);
        expect(new Map(waited(nothing) as [string, number][])).toEqual(
          new Map(waited(await read(data.from, data.to)) as [string, number][]),
        );
        expect(nothing.rows.every((r) => r.waitingNow > 0 && r.medianDays === null)).toBe(true);
        expect(nothing.rows.map((r) => r.key)).toContain('pole_delivery');
      }
    } finally {
      await asMigrator((m) =>
        m.begin(async (tx) => {
          await tx`set local session_replication_role = replica`;
          await tx`delete from project_milestones where project_id = ${id}`;
          await tx`delete from projects where id = ${id}`;
        }),
      );
    }
  });
});

describe('the library of each role (point 1)', () => {
  const STOCK = [
    'stock_on_hand',
    'backorders',
    'stock_ageing',
    'movements',
    'purchase_orders',
  ] as const;

  /**
   * What each role could read before the two libraries became one: the reports `/reports` listed
   * for the role's grants, and the five of `/inventory/reports` for a reader of the company's
   * stock.
   */
  const BEFORE: Record<StaffRoleKey, readonly LibraryReport[]> = {
    executive: [
      'leads_and_orders',
      'quote_to_order',
      'fulfilment',
      ...STOCK,
      'stock_valuation',
      'job_cost_variance',
      'project_cycle',
      'subsidy_status',
      'payments_due',
      'loan_status',
      'incentive_statements',
    ],
    general_manager: [
      'leads_and_orders',
      'quote_to_order',
      'fulfilment',
      ...STOCK,
      'project_cycle',
      'subsidy_status',
      'payments_due',
      'loan_status',
    ],
    sales_team_lead: ['leads_and_orders', 'quote_to_order', 'payments_due', 'loan_status'],
    tele_caller_cc: [],
    tele_caller_lc: [],
    store_manager: STOCK,
    inventory_manager: STOCK,
    project_manager: [
      'leads_and_orders',
      'quote_to_order',
      'fulfilment',
      ...STOCK,
      'project_cycle',
      'subsidy_status',
      'loan_status',
    ],
    field_engineer: [],
    accounts: [
      'leads_and_orders',
      'quote_to_order',
      'fulfilment',
      ...STOCK,
      'stock_valuation',
      'job_cost_variance',
      'project_cycle',
      'subsidy_status',
      'payments_due',
      'loan_status',
    ],
    hr_admin: ['incentive_statements'],
  };

  /** What each report of the library reads on its page. */
  const READS: Record<LibraryReport, (c: Ctx, entityId: number) => Promise<unknown>> = {
    leads_and_orders: (c, entityId) => readLeadsAndOrders(c, { entityId, filters: {} }),
    quote_to_order: (c, entityId) =>
      readReportPage(c, { report: 'quote_to_order', entityId, filters: {} }),
    fulfilment: (c, entityId) => readReportPage(c, { report: 'fulfilment', entityId, filters: {} }),
    stock_on_hand: (c, entityId) => readStockOnHand(c, { entityId, limit: 1 }),
    backorders: (c, entityId) => readBackorders(c, { entityId, limit: 1 }),
    stock_ageing: (c, entityId) => readStockAgeing(c, { entityId, limit: 1 }),
    movements: (c, entityId) => readMovements(c, { entityId }),
    stock_valuation: (c, entityId) => readStockValuation(c, { entityId, asOf: data.to }),
    purchase_orders: (c, entityId) => readPurchaseOrderReport(c, { entityId }),
    job_cost_variance: (c, entityId) => readJobCostsAgainstBudget(c, { entityId, filters: {} }),
    project_cycle: (c, entityId) =>
      readReportPage(c, { report: 'project_cycle', entityId, filters: {} }),
    subsidy_status: (c, entityId) =>
      readReportPage(c, { report: 'subsidy_status', entityId, filters: {} }),
    payments_due: (c, entityId) => readAgeing(c, { entityId }),
    loan_status: (c, entityId) =>
      readReportPage(c, { report: 'loan_status', entityId, filters: {} }),
    incentive_statements: (c, entityId) => readIncentiveStatements(c, { entityId }),
  };

  const people = {} as Record<StaffRoleKey, Principal>;

  beforeAll(async () => {
    // Each person's grants as the database holds them for the role, in company 3 alone.
    const team = await createTestTeam(E, 'library team');
    for (const roleKey of STAFF_ROLE_KEYS) {
      const user = await createTestUser([{ entityId: E, roleKey, teamId: team }], {
        name: `Library ${roleKey}`,
        twoFactorEnabled: true,
      });
      const outcome = resolvePrincipalFromGrants(user.id, await loadUserGrants(user.id));
      if (outcome.kind !== 'principal') throw new Error(`not a principal: ${outcome.kind}`);
      const here = principalForEntity(outcome.principal, outcome.access, E);
      if (here === undefined) throw new Error('no role in the company');
      people[roleKey] = here;
    }
  });

  const listed = (who: Principal) =>
    reportLibrary(who.permissions).flatMap((g) => g.reports.map((r) => r.report));

  for (const role of STAFF_ROLE_KEYS) {
    it(`${role}: is offered exactly the reports they could read before, and reads each`, async () => {
      const who = people[role];
      const offered = listed(who);
      expect([...offered].sort()).toEqual([...BEFORE[role]].sort());
      for (const [report, read] of Object.entries(READS) as [
        LibraryReport,
        (typeof READS)[LibraryReport],
      ][]) {
        const reads = as(who, (c) => read(c, E));
        if (offered.includes(report)) {
          await expect(reads, `${role} reads ${report}`).resolves.toBeDefined();
          // By company: the same person is refused it for a company they do not act in.
          await expect(
            as(who, (c) => read(c, OTHER)),
            `${role} reads ${report} of another company`,
          ).rejects.toMatchObject(forbidden);
        } else if (report === 'payments_due' && role === 'tele_caller_lc') {
          // Their own customers' payments, from their menu as before; the library is a manager's.
          await expect(reads).resolves.toBeDefined();
        } else {
          await expect(reads, `${role} is refused ${report}`).rejects.toMatchObject(forbidden);
        }
      }
    });
  }

  it('stands in its groups and its order, and names no group with nothing to read', () => {
    expect(reportLibrary(people.executive.permissions)).toEqual([
      {
        group: 'sales',
        reports: [
          { report: 'leads_and_orders', dates: 'period' },
          { report: 'quote_to_order', dates: 'period' },
          { report: 'fulfilment', dates: 'period' },
        ],
      },
      {
        group: 'stock',
        reports: [
          { report: 'stock_on_hand', dates: 'now' },
          { report: 'backorders', dates: 'now' },
          { report: 'stock_ageing', dates: 'now' },
          { report: 'movements', dates: 'period' },
          { report: 'stock_valuation', dates: 'day' },
          { report: 'purchase_orders', dates: 'period' },
        ],
      },
      {
        group: 'projects',
        reports: [
          { report: 'job_cost_variance', dates: 'period' },
          { report: 'project_cycle', dates: 'period' },
          { report: 'subsidy_status', dates: 'period' },
        ],
      },
      {
        group: 'money',
        reports: [
          { report: 'payments_due', dates: 'now' },
          { report: 'loan_status', dates: 'period' },
        ],
      },
      { group: 'people', reports: [{ report: 'incentive_statements', dates: 'month' }] },
    ]);
    expect(reportLibrary(people.store_manager.permissions).map((g) => g.group)).toEqual(['stock']);
    expect(reportLibrary(people.tele_caller_cc.permissions)).toEqual([]);
  });

  it('refuses the days compared to whoever the report refuses, and for another company', async () => {
    const input = { entityId: E, period: 'last_month', filters: {} } as const;
    for (const role of ['inventory_manager', 'store_manager', 'tele_caller_cc'] as const) {
      const who = people[role];
      await expect(as(who, (c) => readLeadsAndOrdersBefore(c, input))).rejects.toMatchObject(
        forbidden,
      );
      await expect(as(who, (c) => readOrdersConfirmed(c, input))).rejects.toMatchObject(forbidden);
      for (const report of ['quote_to_order', 'fulfilment', 'project_cycle'] as const) {
        await expect(
          as(who, (c) => readReportBefore(c, { ...input, report })),
          `${role} ${report}`,
        ).rejects.toMatchObject(forbidden);
      }
    }
    const { executive } = people;
    await expect(
      as(executive, (c) => readLeadsAndOrdersBefore(c, { ...input, entityId: OTHER })),
    ).rejects.toMatchObject(forbidden);
    await expect(
      as(executive, (c) => readOrdersConfirmed(c, { ...input, entityId: OTHER })),
    ).rejects.toMatchObject(forbidden);
    await expect(
      as(executive, (c) =>
        readReportBefore(c, { ...input, report: 'quote_to_order', entityId: OTHER }),
      ),
    ).rejects.toMatchObject(forbidden);
  });

  it('tells whoever sends or keeps the goods no price, total or amount of an order', async () => {
    // Every field of every answer they may read: a stock report counts things and names orders.
    const MONEY = /price|total|amount|value|rate|cost|margin|tax|paid|due(?!On)/i;
    const names = (value: unknown): string[] =>
      Array.isArray(value)
        ? value.flatMap(names)
        : value !== null && typeof value === 'object'
          ? Object.entries(value).flatMap(([name, held]) => [name, ...names(held)])
          : [];
    for (const role of ['inventory_manager', 'store_manager'] as const) {
      const who = people[role];
      expect([...listed(who)].sort(), role).toEqual([...STOCK].sort());
      for (const report of STOCK) {
        const told = names(await as(who, (c) => READS[report](c, E)));
        // `withValues` says that values are left out.
        expect(
          told.filter((name) => name !== 'withValues' && MONEY.test(name)),
          `${role} ${report}`,
        ).toEqual([]);
      }
    }
  });

  it('names no job cost and no stock value to a role without finance.cost.read', () => {
    for (const role of STAFF_ROLE_KEYS) {
      const holds = people[role].permissions.some((g) => g.key === 'finance.cost.read');
      expect(holds, role).toBe(role === 'executive' || role === 'accounts');
      for (const report of ['job_cost_variance', 'stock_valuation'] as const) {
        expect(listed(people[role]).includes(report), `${role} ${report}`).toBe(holds);
      }
    }
  });

  it('takes a report away with any one of its grants', () => {
    const without = (key: string) =>
      reportLibrary(people.executive.permissions.filter((g) => g.key !== key)).flatMap((g) =>
        g.reports.map((r) => r.report),
      );
    // Without the library's own grant only what stock readers open is left.
    expect(without('reports.read').sort()).toEqual([...STOCK, 'stock_valuation'].sort());
    expect(without('inventory.stock.read')).not.toContain('fulfilment');
    expect(without('inventory.stock.read')).not.toContain('stock_on_hand');
    expect(without('finance.read')).not.toContain('job_cost_variance');
    expect(without('hr.incentive.read')).toContain('incentive_statements');
  });
});
