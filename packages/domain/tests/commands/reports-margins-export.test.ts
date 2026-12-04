import {
  AGENT_ROLE_KEYS,
  REPORT_ROWS_MAX,
  type Principal,
  type ReportDto,
} from '@shakti/contracts';
import { asMigrator, asPrincipal, closeDb, principalFor } from '@shakti/db/testing';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { databaseAuditSink as audit } from '../../src/audit/sink';
import { failureOf, runCommand } from '../../src/command/run-command';
import { exportReport } from '../../src/commands/reports/export-report';
import { databaseOutboxSink as outbox } from '../../src/outbox/sink';
import { readIncentiveStatements, readJobCostVariance } from '../../src/queries/reports/index';
import {
  chiefWithReports,
  removeMarginsData,
  seedMarginsData,
  withGrant,
  withoutGrant,
  type MarginsData,
} from '../fixtures/margins-data';

// `reports.report.export` for RP1b's two reports (docs/runs/phase6/rp1b-margins.md points 5 to 8):
// the download answers what the report's screen reads under the caller's own grants and leaves
// one audit row with the report, its filters and its row count, and never an amount, a name, an
// order number or a phone. Refused without `reports.export`, without the report's own grants, to
// every agent (`agent:chief` holding `reports.read` and `reports.export` included), for another
// company, and over the report's cap. No event or notification is written.

const CAP = REPORT_ROWS_MAX.job_cost_variance;
const PAYEE_CAP = REPORT_ROWS_MAX.incentive_statements;
let data: MarginsData;
/** Set once the seed has written its rows, so a failed seed leaves nothing to remove. */
let seeded = false;
let E: number;
let started: string;

function run(who: Principal, input: unknown): Promise<ReportDto> {
  return asPrincipal(who, (context) => runCommand(exportReport, { context, audit, outbox }, input));
}

async function refusal(who: Principal, input: unknown) {
  const error: unknown = await run(who, input).then(
    () => undefined,
    (e: unknown) => e,
  );
  const e = error as { code?: string; details?: { reason?: unknown } };
  return { code: e.code, reason: e.details?.reason, stage: failureOf(error)?.stage };
}

/** The caller's audit rows of successful downloads since the file began, newest first. */
async function exportsOf(who: Principal) {
  return asMigrator(
    (m) => m<{ after: Record<string, unknown>; aggregate_type: string; entity_id: number }[]>`
      select after_json as after, aggregate_type, entity_id from audit_logs
       where actor_principal_id = ${who.id} and command = 'reports.report.export'
         and outcome = 'ok' and created_at >= ${started}
       order by created_at desc, id desc`,
  );
}

const variance = (filters: Record<string, unknown>) => ({
  report: 'job_cost_variance',
  entityId: E,
  filters,
});
const statements = (month?: string) => ({
  report: 'incentive_statements',
  entityId: E,
  filters: month === undefined ? {} : { month },
});

beforeAll(async () => {
  const [now] = await asMigrator((m) => m<{ at: string }[]>`select now()::text as at`);
  started = now?.at ?? new Date().toISOString();
  data = await seedMarginsData({ jobs: CAP + 1, payees: PAYEE_CAP + 1 });
  seeded = true;
  E = data.entityId;
});

afterAll(async () => {
  if (seeded) await removeMarginsData(data);
  await closeDb();
});

describe('reports.report.export for the job-cost variance', () => {
  it('answers the screen’s figures and records the report, its filters and its row count, no amount', async () => {
    for (const role of ['executive', 'accounts'] as const) {
      const who = data.people[role];
      const filters = { from: data.june.from, to: data.june.to, view: 'job' };
      const screen = await asPrincipal(who, (c) =>
        readJobCostVariance(c, { entityId: E, ...filters }),
      );
      const answer = await run(who, variance(filters));
      expect(answer).toEqual(screen);
      const [row] = await exportsOf(who);
      expect(row?.aggregate_type).toBe('report_export');
      expect(row?.entity_id).toBe(E);
      expect(row?.after).toEqual({
        report: 'job_cost_variance',
        from: data.june.from,
        to: data.june.to,
        groupBy: 'job',
        segment: null,
        rowCount: screen.rows.length,
      });
      const text = JSON.stringify(row);
      for (const kept of [
        '10000.00',
        '8000.00',
        '14500.00',
        '1500.00',
        data.tag,
        'MRG',
        'Margins',
      ]) {
        expect(text, kept).not.toContain(kept);
      }
    }
  });

  it('records the engineer view as its grouping, with a row per engineer', async () => {
    const who = data.people.executive;
    const filters = { from: data.june.from, to: data.june.to, view: 'engineer' };
    const answer = await run(who, variance(filters));
    if (answer.report !== 'job_cost_variance') throw new Error('not the variance');
    const [row] = await exportsOf(who);
    expect(row?.after).toEqual({
      report: 'job_cost_variance',
      from: data.june.from,
      to: data.june.to,
      groupBy: 'engineer',
      segment: null,
      rowCount: answer.groups.length,
    });
    expect(JSON.stringify(row)).not.toContain('engineer one');
  });

  it('is refused over the cap rather than cut short', async () => {
    const who = data.people.accounts;
    const before = (await exportsOf(who)).length;
    expect(
      await refusal(who, variance({ from: data.february.from, to: data.february.to })),
    ).toMatchObject({ code: 'validation_failed', reason: 'report_too_large' });
    expect(await exportsOf(who)).toHaveLength(before);
  });
});

describe('reports.report.export for the incentive statements', () => {
  it('answers the screen’s rows and records the month and row count, no amount, name or phone', async () => {
    for (const role of ['hr_admin', 'executive'] as const) {
      const who = data.people[role];
      const screen = await asPrincipal(who, (c) =>
        readIncentiveStatements(c, { entityId: E, month: data.may }),
      );
      const answer = await run(who, statements(data.may));
      expect(answer).toEqual(screen);
      const [row] = await exportsOf(who);
      expect(row?.after).toEqual({
        report: 'incentive_statements',
        monthEnd: `${data.may}-31`,
        rowCount: 3,
      });
      const text = JSON.stringify(row);
      for (const kept of [
        '500.00',
        '300.00',
        '75.00',
        data.tag,
        'Margins',
        data.partnerPhone,
        data.partnerPhone.slice(-4),
      ]) {
        expect(text, kept).not.toContain(kept);
      }
      // The download itself carries no phone either.
      expect(JSON.stringify(answer)).not.toContain(data.partnerPhone);
    }
  });

  it('is refused over the cap rather than cut short', async () => {
    expect(await refusal(data.people.hr_admin, statements(data.march))).toMatchObject({
      code: 'validation_failed',
      reason: 'report_too_large',
    });
  });
});

describe('reports.report.export for RP1b’s reports is refused', () => {
  it('without reports.export, without the report’s grants, to every agent and for another company', async () => {
    const chief = withGrant(chiefWithReports(E), { key: 'reports.export', scope: 'entity' });
    const june = { from: data.june.from, to: data.june.to };
    const cases: [string, Principal, unknown][] = [
      ['no reports.export', withoutGrant(data.people.accounts, 'reports.export'), variance(june)],
      ['no reports.export', withoutGrant(data.people.hr_admin, 'reports.export'), statements()],
      [
        'no finance.cost.read',
        withoutGrant(data.people.accounts, 'finance.cost.read'),
        variance(june),
      ],
      ['no finance.read', withoutGrant(data.people.accounts, 'finance.read'), variance(june)],
      ['general manager', data.people.general_manager, variance(june)],
      ['project manager', data.people.project_manager, variance(june)],
      ['inventory manager', data.people.inventory_manager, variance(june)],
      ['sales team lead', data.people.sales_team_lead, variance(june)],
      // A person's own statement is on HR › Incentives; the company's is HR's and the Executive's.
      ['accounts', data.people.accounts, statements(data.may)],
      ['general manager', data.people.general_manager, statements(data.may)],
      ['agent:chief', chief, variance(june)],
      ['agent:chief', chief, statements(data.may)],
      ...AGENT_ROLE_KEYS.flatMap((agent): [string, Principal, unknown][] => [
        [agent, principalFor(agent, [E]), variance(june)],
        [agent, principalFor(agent, [E]), statements(data.may)],
      ]),
      ['workers', principalFor('system:workers', [E]), variance(june)],
      ['another company', principalFor('accounts', [data.otherEntityId]), variance(june)],
      ['another company', principalFor('hr_admin', [data.otherEntityId]), statements(data.may)],
    ];
    for (const [label, who, input] of cases) {
      const before = (await exportsOf(who)).length;
      const failure = await refusal(who, input);
      expect(failure.code, label).toBe('forbidden');
      expect(await exportsOf(who), label).toHaveLength(before);
    }
    // `agent:chief` is refused at the guard, as a person only may download.
    expect(await refusal(chief, statements(data.may))).toMatchObject({ stage: 'guard' });
  });
});

describe('an RP1b download', () => {
  it('writes no event and no notification', async () => {
    const [counts] = await asMigrator(
      (m) => m<{ events: number; notices: number }[]>`
        select (select count(*)::int from outbox_events where created_at >= ${started}) as events,
               (select count(*)::int from notifications where created_at >= ${started}) as notices`,
    );
    expect(counts).toEqual({ events: 0, notices: 0 });
  });
});
