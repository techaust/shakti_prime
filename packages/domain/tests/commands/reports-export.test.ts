import { newId, REPORT_ROWS_MAX, type Principal, type ReportDto } from '@shakti/contracts';
import { asMigrator, asPrincipal, closeDb, principalFor } from '@shakti/db/testing';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { databaseAuditSink as audit } from '../../src/audit/sink';
import { executeCommand } from '../../src/command/execute';
import { failureOf, runCommand } from '../../src/command/run-command';
import { exportReport } from '../../src/commands/reports/export-report';
import { databaseOutboxSink as outbox } from '../../src/outbox/sink';
import {
  readFulfilment,
  readFunnel,
  readProjectCycle,
  readSubsidyStatus,
} from '../../src/queries/reports/index';
import {
  dayOf,
  removeReportData,
  seedReportData,
  stepsOfTheDays,
  type ReportData,
} from '../fixtures/report-data';

// `reports.report.export` (docs/03-roadmap-appendix/phase6.md §2 question 9 (a), PRD RPT-02,
// docs/runs/phase6/rp1a-reports.md point 5): a download answers what the report's screen reads,
// under the caller's own grants, and leaves one audit row with the report, its filters and its
// row count, and nothing of a customer or an amount. Refused without `reports.export`, without
// the report's own grant, for an agent, for another company, and over the report's row cap.

const E = 3;
let data: ReportData;
let wide: { from: string; to: string; leads: string[] };

function run(who: Principal, input: unknown): Promise<ReportDto> {
  return asPrincipal(who, (context) => runCommand(exportReport, { context, audit, outbox }, input));
}

async function failure(who: Principal, input: unknown) {
  const error: unknown = await run(who, input).then(
    () => undefined,
    (e: unknown) => e,
  );
  const e = error as { code?: string; details?: { reason?: unknown; permission?: unknown } };
  return {
    code: e.code,
    reason: e.details?.reason,
    permission: e.details?.permission,
    stage: failureOf(error)?.stage,
  };
}

async function lastExport(who: Principal) {
  const [row] = await asMigrator(
    (m) => m<
      { after: Record<string, unknown>; aggregate_type: string; entity_id: number }[]
    >`select after_json as after, aggregate_type, entity_id from audit_logs
       where actor_principal_id = ${who.id} and command = 'reports.report.export' and outcome = 'ok'
       order by created_at desc limit 1`,
  );
  return row;
}

beforeAll(async () => {
  data = await seedReportData(E);
  // One more lead than the funnel keeps, each with its own campaign, in a month of its own.
  const year = Number(data.from.slice(0, 4)) + 1;
  wide = { from: `${String(year)}-02-01`, to: `${String(year)}-02-28`, leads: [] };
  const [first] = data.leads;
  if (first === undefined) throw new Error('no lead');
  const rows = await asMigrator((m) =>
    m.begin(async (tx) => {
      await tx`set local session_replication_role = replica`;
      return tx<{ id: string }[]>`
        insert into opportunities (id, entity_id, account_id, pipeline_id, stage_id, owner_id, team_id,
                                   campaign_json, created_at, created_by, updated_by)
        select gen_random_uuid(), o.entity_id, o.account_id, o.pipeline_id, o.stage_id, o.owner_id, o.team_id,
               jsonb_build_object('campaignId', 'wide-' || g), ${`${wide.from}T12:00:00+05:30`}::timestamptz,
               o.created_by, o.created_by
          from opportunities o, generate_series(1, ${REPORT_ROWS_MAX.funnel + 1}) g
         where o.id = ${first.id}
        returning id`;
    }),
  );
  wide.leads = rows.map((r) => r.id);
});

afterAll(async () => {
  await asMigrator((m) =>
    m.begin(async (tx) => {
      await tx`set local session_replication_role = replica`;
      await tx`delete from opportunities where id = any(${wide.leads}::uuid[])`;
    }),
  );
  await removeReportData(data);
  await closeDb();
});

describe('reports.report.export', () => {
  it('answers the screen’s figures and records the report, its filters and its row count', async () => {
    const exec = data.people.executive;
    const filters = { from: data.from, to: data.to, groupBy: 'caller', segment: 'farmer_pumps' };
    const screen = await asPrincipal(exec, (c) => readFunnel(c, { entityId: E, ...filters }));
    const answer = await run(exec, { report: 'funnel', entityId: E, filters });
    expect(answer).toEqual(screen);
    const row = await lastExport(exec);
    expect(row?.aggregate_type).toBe('report_export');
    expect(row?.entity_id).toBe(E);
    expect(row?.after).toEqual({
      report: 'funnel',
      from: data.from,
      to: data.to,
      groupBy: 'caller',
      segment: 'farmer_pumps',
      rowCount: screen.rows.length,
    });
  });

  it('keeps names and amounts out of the audit row', async () => {
    const exec = data.people.executive;
    const answer = await run(exec, {
      report: 'ad_roi',
      entityId: E,
      filters: { from: data.from, to: data.to },
    });
    expect(answer.report).toBe('ad_roi');
    const row = await lastExport(exec);
    expect(row?.after).toEqual({
      report: 'ad_roi',
      from: data.from,
      to: data.to,
      rowCount: answer.rows.length,
    });
    const text = JSON.stringify(row);
    expect(text).not.toContain('3500.50');
    expect(text).not.toContain('Report Caller');
    expect(text).not.toContain('rp1a-spring');
  });

  it('downloads the stock valuation for a holder of finance.cost.read only', async () => {
    const accounts = data.people.accounts;
    const asOf = dayOf(data, 20).slice(0, 10);
    const answer = await run(accounts, {
      report: 'stock_valuation',
      entityId: E,
      filters: { asOf },
    });
    expect(answer.report).toBe('stock_valuation');
    expect((await lastExport(accounts))?.after).toEqual({
      report: 'stock_valuation',
      asOf,
      rowCount: answer.rows.length,
    });
    expect(
      await failure(data.people.general_manager, {
        report: 'stock_valuation',
        entityId: E,
        filters: { asOf },
      }),
    ).toMatchObject({ code: 'forbidden', permission: 'finance.cost.read' });
  });

  it('refuses the stock valuation at the guard without finance.cost.read, and keeps no answer', async () => {
    const asOf = dayOf(data, 20).slice(0, 10);
    const input = { report: 'stock_valuation', entityId: E, filters: { asOf } };
    const stored = (who: Principal, key: string) =>
      asMigrator(
        (m) => m<{ n: number }[]>`select count(*)::int as n from idempotency_keys
               where principal_id = ${who.id} and key = ${key}`,
      );
    const send = (who: Principal, key: string) =>
      executeCommand(who, { entityIds: [E] }, exportReport, input, { idempotencyKey: key }).then(
        () => undefined,
        (e: unknown) => e as { code?: string; details?: { permission?: string } },
      );

    // The General Manager reads reports but no cost: refused before a key is claimed.
    const gm = data.people.general_manager;
    const gmKey = newId();
    expect(await send(gm, gmKey)).toMatchObject({
      code: 'forbidden',
      details: { permission: 'finance.cost.read' },
    });
    expect(await stored(gm, gmKey)).toEqual([{ n: 0 }]);
    expect(await failure(gm, input)).toMatchObject({ stage: 'guard' });

    // Accounts downloads with a key; once the cost grant is gone, the same key and input are
    // refused at the guard rather than answered from the stored call.
    const accounts = data.people.accounts;
    const key = newId();
    expect(await send(accounts, key)).toBeUndefined();
    expect(await stored(accounts, key)).toEqual([{ n: 1 }]);
    const withdrawn: Principal = {
      ...accounts,
      permissions: accounts.permissions.filter((g) => g.key !== 'finance.cost.read'),
    };
    expect(await send(withdrawn, key)).toMatchObject({
      code: 'forbidden',
      details: { permission: 'finance.cost.read' },
    });
  });

  it('refuses a caller without reports.export at the guard', async () => {
    const input = { report: 'funnel', entityId: E, filters: {} };
    for (const who of [data.people.tele_caller_cc, data.people.store_manager]) {
      expect(await failure(who, input)).toMatchObject({ code: 'forbidden', stage: 'guard' });
    }
  });

  it('refuses loan status at the guard to the Inventory Manager, who opens no customer order', async () => {
    expect(
      await failure(data.people.inventory_manager, {
        report: 'loan_status',
        entityId: E,
        filters: { from: data.from, to: data.to },
      }),
    ).toMatchObject({ code: 'forbidden', permission: 'crm.lead.read', stage: 'guard' });
    const status = await run(data.people.accounts, {
      report: 'loan_status',
      entityId: E,
      filters: { from: data.from, to: data.to },
    });
    expect(status.report === 'loan_status' ? status.loans : -1).toBe(3);
  });

  it('downloads order fulfilment time as its screen reads it (D2), refused to the Inventory Manager', async () => {
    const exec = data.people.executive;
    const filters = { from: data.from, to: data.to };
    const answer = await run(exec, { report: 'fulfilment', entityId: E, filters });
    const screen = await asPrincipal(exec, (c) => readFulfilment(c, { entityId: E, ...filters }));
    expect(answer).toEqual(screen);
    expect(answer.report === 'fulfilment' ? answer.totals.orders : -1).toBe(3);
    expect((await lastExport(exec))?.after).toEqual({
      report: 'fulfilment',
      from: data.from,
      to: data.to,
      rowCount: answer.rows.length,
    });
    // The orders are opened with their leads: the Inventory Manager holds no crm.lead.read.
    expect(
      await failure(data.people.inventory_manager, { report: 'fulfilment', entityId: E, filters }),
    ).toMatchObject({ code: 'forbidden', permission: 'crm.lead.read', stage: 'guard' });
  });

  it('downloads subsidy status as its screen reads it (J4), refused to a Sales Team Lead', async () => {
    const pm = data.people.project_manager;
    const filters = { from: data.from, to: data.to };
    const answer = await run(pm, { report: 'subsidy_status', entityId: E, filters });
    const screen = await asPrincipal(pm, (c) => readSubsidyStatus(c, { entityId: E, ...filters }));
    expect(answer).toEqual(screen);
    expect(answer.report === 'subsidy_status' ? answer.applications : -1).toBe(3);
    expect((await lastExport(pm))?.after).toEqual({
      report: 'subsidy_status',
      from: data.from,
      to: data.to,
      rowCount: 3,
    });
    // The applications are read with their projects: a Sales Team Lead reads none.
    expect(
      await failure(data.people.sales_team_lead, {
        report: 'subsidy_status',
        entityId: E,
        filters,
      }),
    ).toMatchObject({ code: 'forbidden', permission: 'projects.read', stage: 'guard' });
  });

  it('counts project cycle’s subsidy gates among the rows of its file (J4)', async () => {
    const pm = data.people.project_manager;
    const filters = { from: data.from, to: data.to };
    const answer = await run(pm, { report: 'project_cycle', entityId: E, filters });
    const screen = await asPrincipal(pm, (c) => readProjectCycle(c, { entityId: E, ...filters }));
    expect(answer).toEqual(screen);
    if (answer.report !== 'project_cycle') throw new Error('not project cycle');
    expect([stepsOfTheDays(answer.rows).length, answer.gates.length]).toEqual([3, 3]);
    expect((await lastExport(pm))?.after).toEqual({
      report: 'project_cycle',
      from: data.from,
      to: data.to,
      rowCount: answer.rows.length + answer.gates.length,
    });
  });

  it('refuses a report whose own grant the caller lacks', async () => {
    // The Inventory Manager downloads reports but reads no leads.
    expect(
      await failure(data.people.inventory_manager, {
        report: 'funnel',
        entityId: E,
        filters: { from: data.from, to: data.to },
      }),
    ).toMatchObject({ code: 'forbidden', permission: 'crm.lead.read', stage: 'guard' });
  });

  it('refuses another company', async () => {
    await expect(
      run(data.people.executive, { report: 'funnel', entityId: 2, filters: {} }),
    ).rejects.toMatchObject({ code: 'forbidden' });
  });

  it('refuses an agent, whatever it holds, and another company', async () => {
    const chief = principalFor('agent:chief', [E]);
    const granted: Principal = {
      ...chief,
      permissions: [
        ...chief.permissions,
        { key: 'reports.read', scope: 'entity' },
        { key: 'reports.export', scope: 'entity' },
      ],
    };
    expect(await failure(granted, { report: 'funnel', entityId: E, filters: {} })).toMatchObject({
      code: 'forbidden',
      stage: 'guard',
    });
    expect(
      await failure(data.people.executive, { report: 'funnel', entityId: 2, filters: {} }),
    ).toMatchObject({ code: 'forbidden' });
  });

  it('refuses a report over its row cap rather than cutting it short', async () => {
    const exec = data.people.executive;
    const filters = { from: wide.from, to: wide.to, groupBy: 'campaign' as const };
    const screen = await asPrincipal(exec, (c) => readFunnel(c, { entityId: E, ...filters }));
    expect(screen.truncated).toBe(true);
    expect(screen.rows).toHaveLength(REPORT_ROWS_MAX.funnel);
    expect(screen.totals.leads).toBe(REPORT_ROWS_MAX.funnel + 1);
    expect(await failure(exec, { report: 'funnel', entityId: E, filters })).toMatchObject({
      code: 'validation_failed',
      reason: 'report_too_large',
    });
    // By source the same leads are one row, and download.
    const bySource = await run(exec, {
      report: 'funnel',
      entityId: E,
      filters: { ...filters, groupBy: 'source' },
    });
    expect(bySource.rows).toHaveLength(1);
  });

  it('refuses a period backwards or longer than the reports read', async () => {
    expect(
      await failure(data.people.executive, {
        report: 'loan_status',
        entityId: E,
        filters: { from: '2026-02-01', to: '2027-02-02' },
      }),
    ).toMatchObject({ code: 'validation_failed', reason: 'report_period_too_long' });
  });
});
