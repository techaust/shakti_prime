import { newId, type Principal } from '@shakti/contracts';
import { withRequestContext } from '@shakti/db';
import {
  asMigrator,
  closeDb,
  createTestPrincipal,
  createTestTeam,
  stageId,
  tierId,
} from '@shakti/db/testing';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { readAcrossCompanies, type CompanyRead } from '../../src/queries/across-companies';
import {
  countCustomerViewsAcross,
  listCustomersWithWorkAcross,
  withWorkQuery,
} from '../../src/queries/crm/customer-views';
import { CUSTOMER_READ, customersAmong } from '../../src/queries/crm/customers';

// The customers with open work are found from the front of what is open (`workFrontSql()`), which
// must leave out nobody. Over made-up data drawn at random, each page is held to the plain read of
// everything that is open: row for row and page for page, for a caller, a team lead of one and of two
// companies and a whole company's reader. The times are few, so many things wait since the same
// moment; some customers have dozens of things open and most have one or none.

const FY = '2096-97';
const START = Date.UTC(2020, 0, 1);

/** Numbers drawn from a seed, the same every run (mulberry32). */
function drawn(seed: number) {
  let state = seed;
  const next = () => {
    state = (state + 0x6d2b79f5) | 0;
    let x = Math.imul(state ^ (state >>> 15), 1 | state);
    x = (x + Math.imul(x ^ (x >>> 7), 61 | x)) ^ x;
    return ((x ^ (x >>> 14)) >>> 0) / 4_294_967_296;
  };
  return {
    upTo: (n: number) => Math.floor(next() * n),
    one: <T>(of: readonly T[]) => of[Math.floor(next() * of.length)] as T,
    chance: (share: number) => next() < share,
  };
}

interface Made {
  readers: [string, Principal][];
  caller: Principal;
}

const people: Principal[] = [];

/** Two teams of two callers, in company 1 and 2, with customers whose open work is drawn. */
async function make(seed: number): Promise<Made> {
  const draw = drawn(seed);
  const teams = [
    { entityId: 1, teamId: await createTestTeam(1, 'work front 1') },
    { entityId: 2, teamId: await createTestTeam(2, 'work front 2') },
  ];
  const callers: { entityId: number; teamId: string; who: Principal }[] = [];
  for (const team of teams) {
    for (let n = 0; n < 2; n += 1) {
      const who = await createTestPrincipal('tele_caller_cc', [team.entityId], {
        teamId: team.teamId,
      });
      callers.push({ ...team, who });
    }
  }
  const [first] = callers;
  if (first === undefined) throw new Error('no caller');
  const leadOfTwo = await createTestPrincipal('sales_team_lead', [1, 2], { entityTeams: teams });
  // A dozen moments for everything: equal times are the rule.
  const moment = () => new Date(START + draw.upTo(12) * 3_600_000 + (draw.chance(0.3) ? 1 : 0));

  await asMigrator((m) =>
    m.begin(async (tx) => {
      // The rows are written as they stand, without the triggers of a customer's life.
      await tx`set local session_replication_role = replica`;
      for (let n = 0; n < 45; n += 1) {
        const home = draw.one(callers);
        const by = home.who.id;
        const account = newId();
        await tx`insert into accounts (id, type, name, created_by)
          values (${account}, ${draw.chance(0.2) ? 'dealer' : 'farm'}, ${`Front ${String(n)}`}, ${by})`;
        // Some are with both companies, and their work is spread over the two.
        const places = [
          home,
          ...(draw.chance(0.3)
            ? [draw.one(callers.filter((c) => c.entityId !== home.entityId))]
            : []),
        ];
        for (const place of places) {
          await tx`insert into account_entities (id, account_id, entity_id, owner_id, team_id, created_by)
            values (${newId()}, ${account}, ${place.entityId}, ${place.who.id}, ${place.teamId}, ${by})`;
        }
        const things = draw.chance(0.1) ? 30 + draw.upTo(15) : draw.upTo(4);
        for (let k = 0; k < things; k += 1) {
          const place = draw.one(places);
          const kind = draw.upTo(10);
          const lead = newId();
          if (kind < 8) {
            const state = draw.one(['open', 'open', 'open', 'nurture', 'won', 'lost'] as const);
            await tx`insert into opportunities (id, entity_id, account_id, pipeline_id, stage_id,
                owner_id, team_id, state, created_at, updated_at, created_by)
              select ${lead}, ${place.entityId}, ${account}, s.pipeline_id, s.id,
                     ${draw.chance(0.15) ? null : place.who.id}, ${place.teamId}, ${state},
                     ${moment()}, ${moment()}, ${by}
                from pipeline_stages s where s.id = ${stageId(1, 1 + draw.upTo(4))}`;
            for (let call = draw.upTo(3); call > 0; call -= 1) {
              // A call may be another person's, done already, or a nurture call of an open lead.
              const done = draw.chance(0.2) ? moment() : null;
              await tx`insert into tasks (id, entity_id, opportunity_id, account_id, assignee_id,
                  team_id, kind, state, done_at, due_at, created_by)
                values (${newId()}, ${place.entityId}, ${lead}, ${account},
                        ${draw.chance(0.8) ? place.who.id : draw.one(callers).who.id},
                        ${place.teamId}, ${draw.one(['callback', 'callback', 'nurture'])},
                        ${done === null ? 'open' : 'done'}, ${done}, ${moment()}, ${by})`;
            }
          } else if (kind === 8) {
            const held = draw.chance(0.3) ? moment() : null;
            const state = draw.one([
              'draft',
              'confirmed',
              'partially_dispatched',
              'closed',
            ] as const);
            const confirmed = state === 'draft' ? null : moment();
            await tx`insert into sales_orders (id, entity_id, so_no, fy, account_id, account_type,
                tier_id, place_of_supply_state, supply_kind, state, state_changed_at, credit_held_at,
                credit_hold_reason, credit_hold_json, confirmed_at, confirmed_by, subtotal, cgst, sgst, igst, tax_total, round_off,
                grand_total, created_by)
              values (${lead}, ${place.entityId}, ${`WF/${lead}`}, ${FY}, ${account}, 'dealer',
                      ${tierId('dealer')}, '08', 'intra',
                      ${state}, ${moment()}, ${held}, ${held === null ? null : 'credit_limit_missing'},
                      ${held === null ? null : tx.json({})}, ${confirmed},
                      ${confirmed === null ? null : by}, 0, 0, 0, 0, 0, 0, 0, ${by})`;
          } else {
            const state = draw.one(['active', 'on_hold', 'completed'] as const);
            await tx`insert into projects (id, entity_id, project_no, fy, sales_order_id, account_id,
                segment, scheme, flow, state, hold_reason, state_changed_at, owner_id, created_by)
              values (${lead}, ${place.entityId}, ${`WF/${lead}`}, ${FY}, ${newId()}, ${account},
                      'farmer_pumps', 'none', 'standard', ${state},
                      ${state === 'on_hold' ? 'Waits for the farmer' : null},
                      ${moment()}, ${by}, ${by})`;
          }
        }
      }
    }),
  );
  people.push(...callers.map((c) => c.who));
  return {
    caller: first.who,
    readers: [
      ['a caller', first.who],
      ['a team lead', await createTestPrincipal('sales_team_lead', [1], { teamId: first.teamId })],
      ['a team lead of two companies', leadOfTwo],
      ['a General Manager of two', await createTestPrincipal('general_manager', [1, 2])],
    ],
  };
}

const reader =
  (who: Principal): CompanyRead =>
  (scope, fn) =>
    withRequestContext(who, scope, fn);

interface Filter {
  type?: 'dealer' | 'farm';
  ownerId?: string;
}

/** The view as the plain statement reads it, everything that is open and in order. */
async function plain(who: Principal, filter: Filter, most: number): Promise<string[]> {
  const parts = await readAcrossCompanies(
    who,
    CUSTOMER_READ,
    undefined,
    reader(who),
    async (ctx) => {
      const among = await customersAmong(ctx, filter);
      return (await ctx.tx.execute(withWorkQuery(ctx, { limit: most }, among))) as unknown as {
        account_id: string;
        entity_id: number;
        id: string;
        place: string;
      }[];
    },
  );
  return parts
    .flat()
    .map((row) => ({ ...row, at: Date.parse(row.place.replace(' ', 'T').replace(/\+00$/, 'Z')) }))
    .sort((a, b) => a.at - b.at || (a.id < b.id ? -1 : 1))
    .slice(0, most)
    .map((row) => `${row.account_id}:${String(row.entity_id)}`);
}

/** The same view a page at a time, each page found from the front. */
async function paged(
  who: Principal,
  filter: Filter,
  limit: number,
  look: { front: number; few: number },
  most: number,
): Promise<string[]> {
  const seen: string[] = [];
  let cursor: string | undefined;
  do {
    const page: Awaited<ReturnType<typeof listCustomersWithWorkAcross>> =
      await listCustomersWithWorkAcross(
        who,
        reader(who),
        { limit, cursor, ...filter },
        new Date(START),
        look,
      );
    // A page before the last is full.
    if (page.nextCursor !== null) expect(page.items).toHaveLength(limit);
    seen.push(...page.items.map((row) => `${row.accountId}:${String(row.entityId)}`));
    cursor = page.nextCursor ?? undefined;
  } while (cursor !== undefined && seen.length < most);
  return seen.slice(0, most);
}

/** Only so far, since a whole company also holds what other suites left. */
const COMPARED = 60;

afterAll(async () => {
  await asMigrator((m) =>
    m.begin(async (tx) => {
      await tx`set local session_replication_role = replica`;
      const theirs = people.map((p) => p.id);
      await tx`delete from projects where fy = ${FY}`;
      await tx`delete from sales_orders where fy = ${FY}`;
      // Leads of 2020 would stand first on other suites' screens of the companies.
      await tx`delete from tasks where created_by = any(${theirs}::uuid[])`;
      await tx`delete from opportunities where created_by = any(${theirs}::uuid[])`;
      await tx`delete from account_entities where created_by = any(${theirs}::uuid[])`;
      await tx`delete from accounts where created_by = any(${theirs}::uuid[])`;
    }),
  );
  await closeDb();
});

describe.each([11, 2027, 90210])('the customers with open work, drawn from %i', (seed) => {
  let made: Made;

  beforeAll(async () => {
    made = await make(seed);
  });

  it(
    'are those of the plain read, row for row and page for page',
    { timeout: 120_000 },
    async () => {
      for (const [label, who] of made.readers) {
        const whole = await plain(who, {}, COMPARED);
        expect(whole.length, label).toBeGreaterThan(5);
        expect(new Set(whole).size).toBe(whole.length);
        for (const [limit, front] of [
          [2, 1],
          [5, 4],
          [25, 120],
        ] as const) {
          const seen = await paged(who, {}, limit, { front, few: 2000 }, COMPARED);
          expect({ label, limit, front, seen }).toEqual({ label, limit, front, seen: whole });
        }
      }
    },
  );

  it('are counted as many as they are, up to the number they are counted to', async () => {
    for (const [label, who] of made.readers.slice(0, 3)) {
      const whole = await plain(who, {}, 1000);
      for (const most of [1000, whole.length, whole.length - 1, 2]) {
        const views = await countCustomerViewsAcross(who, reader(who), {}, most);
        const more = whole.length > most;
        expect({ label, most, view: views.find((v) => v.view === 'with_work') }).toEqual({
          label,
          most,
          view: { view: 'with_work', count: more ? most : whole.length, more },
        });
      }
    }
  });

  it('are so under a filter that few or many meet', { timeout: 120_000 }, async () => {
    for (const [label, who] of made.readers) {
      for (const filter of [
        { type: 'dealer' as const },
        { type: 'farm' as const },
        { ownerId: made.caller.id },
      ]) {
        const whole = await plain(who, filter, COMPARED);
        // `few: 0` keeps the filter's customers from being looked up first.
        for (const look of [
          { front: 2, few: 0 },
          { front: 2, few: 2000 },
        ]) {
          const seen = await paged(who, filter, 6, look, COMPARED);
          expect({ label, filter, look, seen }).toEqual({ label, filter, look, seen: whole });
        }
      }
    }
  });
});
