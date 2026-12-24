import { AGENT_PRINCIPAL_IDS, newId, type Principal } from '@shakti/contracts';
import {
  asMigrator,
  asPrincipal,
  closeDb,
  createTestPrincipal,
  principalFor,
} from '@shakti/db/testing';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { promotionDecisions } from '../../src/ai/promotion';
import { agentPrincipal } from '../../src/ai/runtime';
import { loadAgentWeeks } from '../../src/queries/agents/record-weeks';
import { lastMonthToSameDay, loadAgentSpendSummary } from '../../src/queries/agents/spend';

// The reads of the assistants' pages (docs/runs/phase7/vs-settings-systems.md points 4 and 6) on
// Postgres, company 3: the approvals week by week, which must be the promotion rule's own count,
// and what the agents spent this month beside last month to the same day. Rows go straight into a
// year of the past no other suite writes, and every figure is a difference or a period's own.

const E = 3;
const OTHER = 1;
const SIZING = 'agent:sizing' as const;
const QUOTE = 'sales.quote.create';

let executive: Principal;
let gm: Principal;
let caller: Principal;
let accounts: Principal;

beforeAll(async () => {
  executive = await createTestPrincipal('executive');
  gm = await createTestPrincipal('general_manager', [E]);
  caller = await createTestPrincipal('tele_caller_cc', [E]);
  accounts = await createTestPrincipal('accounts', [E]);
});
afterAll(closeDb);

async function run(at: string, costPaise = 0, entityId = E): Promise<string> {
  const id = newId();
  await asMigrator(
    (m) => m`insert into agent_runs (id, entity_id, agent, principal_id, purpose, action_type,
                                     cost_paise, outcome, request_id, created_at)
             values (${id}, ${entityId}, ${SIZING}, ${AGENT_PRINCIPAL_IDS[SIZING]}, 'record_test',
                     ${QUOTE}, ${costPaise}, 'proposed', 'record-test', ${at})`,
  );
  return id;
}

describe('agents.record.weeks: approvals', () => {
  // A Monday, some whole number of weeks after Monday 3 January 1949.
  const monday = Date.UTC(1949, 0, 3) + Math.floor(Math.random() * 3_000) * 7 * 86_400_000;
  const day = (n: number) => new Date(monday + n * 86_400_000).toISOString().slice(0, 10);
  const [FROM, TO] = [day(0), day(20)];

  async function decided(
    at: string,
    row: { state?: string; edited?: boolean; autonomy?: string; overtaken?: string } = {},
    entityId = E,
  ): Promise<void> {
    const runId = await run(at, 0, entityId);
    await asMigrator(
      (m) => m`insert into agent_actions (id, entity_id, run_id, agent, action_type, input_json,
                                          autonomy, state, edited, overtaken_by, decided_by,
                                          decided_at, created_at, created_by)
        values (${newId()}, ${entityId}, ${runId}, ${SIZING}, ${QUOTE}, '{}'::jsonb,
                ${row.autonomy ?? 'needs_approval'}, ${row.state ?? 'approved'},
                ${row.edited ?? false}, ${row.overtaken ?? null}, ${executive.id}, ${at}, ${at},
                ${AGENT_PRINCIPAL_IDS[SIZING]})`,
    );
  }

  beforeAll(async () => {
    // Week 1, to its last half hour in India (still Sunday there, and in UTC).
    await decided(`${day(0)}T00:10:00+05:30`);
    await decided(`${day(3)}T12:00:00+05:30`, { edited: true });
    await decided(`${day(6)}T23:40:00+05:30`);
    // Week 2 has none. Week 3 starts on Monday in India, while it is still Sunday in UTC.
    await decided(`${day(14)}T01:00:00+05:30`, { state: 'rejected' });
    // Never counted: overtaken, filed under Suggests, another company's, the day after the period.
    await decided(`${day(15)}T12:00:00+05:30`, { state: 'rejected', overtaken: 'project_end' });
    await decided(`${day(15)}T12:00:00+05:30`, { autonomy: 'suggest', state: 'dismissed' });
    await decided(`${day(15)}T12:00:00+05:30`, {}, OTHER);
    await decided(`${day(21)}T00:10:00+05:30`);
  });

  const weeks = (who: Principal, input: object = {}) =>
    asPrincipal(who, (ctx) =>
      loadAgentWeeks(ctx, { agent: SIZING, entityId: E, from: FROM, to: TO, ...input }),
    );

  it('gives every week in India its share approved without a change, and a gap where none was decided', async () => {
    const answer = await weeks(executive);
    expect(answer).toMatchObject({ agent: SIZING, entityId: E, minUneditedShare: 0.95 });
    expect(answer.weeks.map((w) => [w.week, w.approvals])).toEqual([
      [day(0), { decided: 3, unedited: 2, share: expect.closeTo(2 / 3, 2) as number }],
      [day(7), { decided: 0, unedited: 0, share: null }],
      [day(14), { decided: 1, unedited: 0, share: 0 }],
    ]);
    // An approval is never counted as practice.
    expect(answer.weeks.every((w) => w.practice.compared === 0)).toBe(true);
    expect((await weeks(gm)).weeks.map((w) => w.approvals)).toEqual(
      answer.weeks.map((w) => w.approvals),
    );
  });

  it('adds up to the decisions the promotion rule counts', async () => {
    const counted = await asPrincipal(executive, (ctx) =>
      promotionDecisions(ctx.tx, {
        entityIds: [E],
        agent: SIZING,
        since: new Date(`${FROM}T00:00:00+05:30`),
        until: new Date(`${TO}T23:59:59.999+05:30`),
      }),
    );
    expect(counted).toMatchObject([{ actionType: QUOTE, decided: 4, unedited: 2 }]);
    const rows = (await weeks(executive)).weeks;
    expect(rows.reduce((n, w) => n + w.approvals.decided, 0)).toBe(4);
    expect(rows.reduce((n, w) => n + w.approvals.unedited, 0)).toBe(2);
  });

  it('starts at the Monday of a period that begins in the middle of a week, counting its days only', async () => {
    const answer = await weeks(executive, { from: day(3), to: day(14) });
    expect(answer.weeks.map((w) => [w.week, w.approvals.decided])).toEqual([
      [day(0), 2],
      [day(7), 0],
      [day(14), 1],
    ]);
  });

  it('takes 92 days at most, in 14 weeks, and no Morning briefing', async () => {
    const longest = await weeks(executive, { from: day(6), to: day(6 + 91) });
    expect(longest.weeks).toHaveLength(14);
    for (const input of [{ from: day(0), to: day(92) }, { agent: 'agent:chief' }]) {
      await expect(weeks(executive, input)).rejects.toMatchObject({ code: 'validation_failed' });
    }
  });

  it('is refused to a caller, Accounts and an agent, and for a company outside the request', async () => {
    for (const who of [
      caller,
      accounts,
      agentPrincipal(SIZING, E),
      principalFor('executive', [OTHER], { id: executive.id }),
      principalFor('general_manager', [OTHER], { id: gm.id }),
    ]) {
      await expect(weeks(who)).rejects.toMatchObject({ code: 'forbidden' });
    }
  });
});

describe('agents.spend.summary', () => {
  const year = 1950 + Math.floor(Math.random() * 39);
  /** 31 March of a year that is not a leap year: February ended on the 28th. */
  const march = `${String(year % 4 === 0 ? year + 1 : year)}-03-`;
  const february = march.replace('-03-', '-02-');
  const now = new Date(`${march}31T18:00:00+05:30`);
  const viewed = (who: Principal, at = now) =>
    asPrincipal(who, (ctx) => loadAgentSpendSummary(ctx, { now: at }));
  const inCompany = () => principalFor('executive', [E], { id: executive.id });
  const paise = (rupees: string) => Math.round(Number(rupees) * 100);

  it('sets this month beside last month to the same day, for the company or for all', async () => {
    const onTenth = () => viewed(inCompany(), new Date(`${march}10T09:00:00+05:30`));
    const before = {
      one: await viewed(inCompany()),
      all: await viewed(executive),
      tenth: await onTenth(),
    };
    await run(`${march}31T00:10:00+05:30`, 1);
    await run(`${march}31T23:50:00+05:30`, 2);
    await run(`${march}01T00:10:00+05:30`, 10);
    await run(`${february}28T23:50:00+05:30`, 100);
    await run(`${february}01T00:10:00+05:30`, 200);
    // January's last hour, and another company's run.
    await run(`${february.replace('-02-', '-01-')}31T23:50:00+05:30`, 5_000);
    await run(`${march}31T12:00:00+05:30`, 70_000, OTHER);
    const after = { one: await viewed(inCompany()), all: await viewed(executive) };
    const more = (level: 'one' | 'all', key: 'today' | 'monthToDate' | 'lastMonthToSameDay') =>
      paise(after[level][key]) - paise(before[level][key]);
    expect(after.one.entityId).toBe(E);
    expect(after.all.entityId).toBeNull();
    expect(more('one', 'today')).toBe(3);
    expect(more('one', 'monthToDate')).toBe(13);
    expect(more('one', 'lastMonthToSameDay')).toBe(300);
    expect(more('all', 'today')).toBe(70_003);
    // On the 10th, last month counts to its own 10th.
    const tenth = await onTenth();
    expect(paise(tenth.lastMonthToSameDay) - paise(before.tenth.lastMonthToSameDay)).toBe(200);
    // A General Manager reads the same figures of their company.
    expect(await viewed(gm)).toEqual(after.one);
  });

  it('adds the daily limits of the company viewed', async () => {
    const id = newId();
    const clear = () =>
      asMigrator(
        (m) => m`delete from agent_configs where agent = 'agent:chief' and action_type is null
                   and (entity_id = ${E} or entity_id is null)`,
      );
    await clear();
    const before = await viewed(inCompany());
    await asMigrator(
      (
        m,
      ) => m`insert into agent_configs (id, agent, action_type, entity_id, daily_spend_cap_paise, created_by)
               values (${id}, 'agent:chief', null, ${E}, 12345, ${executive.id})`,
    );
    try {
      const after = await viewed(inCompany());
      expect(paise(after.dailyLimit ?? '0') - paise(before.dailyLimit ?? '0')).toBe(12_345);
    } finally {
      await clear();
    }
  });

  it('is refused to Accounts, a caller and an agent', async () => {
    for (const who of [accounts, caller, agentPrincipal(SIZING, E)]) {
      await expect(viewed(who)).rejects.toMatchObject({ code: 'forbidden' });
    }
  });

  it.each([
    ['2026-12-24', '2026-11-01', '2026-11-25'],
    ['2026-03-31', '2026-02-01', '2026-03-01'],
    ['2028-03-30', '2028-02-01', '2028-03-01'],
    ['2026-01-31', '2025-12-01', '2026-01-01'],
    ['2026-05-31', '2026-04-01', '2026-05-01'],
  ])('compares %s with the days from %s until %s', (today, from, until) => {
    expect(lastMonthToSameDay(today)).toEqual({
      from: `${from}T00:00:00+05:30`,
      until: `${until}T00:00:00+05:30`,
    });
  });
});
