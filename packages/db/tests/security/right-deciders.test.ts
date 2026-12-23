import { newId, PERMISSION_KEYS } from '@shakti/contracts';
import { PgDialect } from 'drizzle-orm/pg-core';
import { sql, type SQL } from 'drizzle-orm';
import type postgres from 'postgres';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import {
  argumentFor,
  asMigrator,
  closeDb,
  definerShapes,
  withoutContext,
  type SweepDefinerShape,
} from '../../src/testing/index';

// A right that cannot be decided is refused (docs/runs/phase7/fu-scope-null.md, SECURITY §4).
// From the catalogue, so a function added later is held to it too: every function of `app` that
// answers yes or no and only reads must answer true or false, or refuse outright, for a request
// that lacks its team, its person, its company or its role. A null is safe in a policy, which
// denies it, and lets the caller through a definer that asks `if not app.scope_ok(...)`.

afterAll(closeDb);

/**
 * The one function that may answer null, with why it lets nobody through. Its readers ask it as it
 * stands, never negated, and the dispatch gate itself (`app.dispatch_gate()`) does not use it.
 */
const MAY_ANSWER_NULL: Readonly<Record<string, string>> = {
  'app.dispatch_needs_eway(uuid)': 'null says the caller may not be told, or it is a draft',
};

/**
 * These refuse a customer, a thread, an order or a caller they do not know instead of answering, so
 * the probe, whose ids name nothing, meets only the refusal.
 */
const REFUSES_A_STRANGER = [
  'app.call_opt_out(uuid)',
  'app.dial_phone_taken(text)',
  'app.order_dispatch_active(uuid)',
  'app.whatsapp_thread_opted_out(uuid)',
];

/** Arguments the function takes a closed list for; every other parameter is filled by its type. */
const ARGUMENTS: Readonly<Record<string, readonly SQL[]>> = {
  'app.account_in_scope(uuid,text)': [sql`${newId()}::uuid`, sql`'crm.account.write'`],
  'app.contact_in_scope(uuid,text)': [sql`${newId()}::uuid`, sql`'crm.account.write'`],
  'app.has_perm(text)': [sql`'crm.lead.write:team'`],
  'app.role_may_hold(text,text)': [sql`'accounts'`, sql`'finance.cost.read'`],
  'app.scope_ok(text,uuid,uuid)': [
    sql`'crm.lead.write'`,
    sql`${newId()}::uuid`,
    sql`${newId()}::uuid`,
  ],
};

const SETTINGS = {
  team: { name: 'app.team_id', value: newId() },
  person: { name: 'app.user_id', value: newId() },
  company: { name: 'app.entity_ids', value: '{1}' },
  role: { name: 'app.role', value: 'sales_team_lead' },
} as const;
type Setting = keyof typeof SETTINGS;
const NAMES = Object.keys(SETTINGS) as Setting[];

/** Every choice of settings a request may lack, all of them included. */
const LACKING: readonly Setting[][] = Array.from({ length: 2 ** NAMES.length }, (_, bits) =>
  NAMES.filter((_name, i) => (bits & (1 << i)) !== 0),
);

/** Every permission there is, held at one scope and what it implies, or none at all. */
const HELD: Readonly<Record<string, readonly string[]>> = {
  nothing: [],
  'at own scope': ['own'],
  'at team scope': ['own', 'team'],
  'at company scope': ['own', 'team', 'entity'],
  'for every company': ['own', 'team', 'entity', 'all'],
};

let shapes: SweepDefinerShape[];

beforeAll(async () => {
  const names = await withoutContext<{ fn: string }>(
    sql`select p.oid::regprocedure::text as fn
          from pg_proc p
         where p.pronamespace = 'app'::regnamespace and p.prokind = 'f'
           and p.prorettype = 'boolean'::regtype and p.provolatile <> 'v'
         order by 1`,
  );
  shapes = await definerShapes(names.map((n) => n.fn));
});

const dialect = new PgDialect();

/** `select app.x(...)` with its arguments written in, as the probe runs it. */
function callOf(shape: SweepDefinerShape): string {
  const args = ARGUMENTS[shape.fn] ?? shape.params.map((p) => argumentFor(p, {}));
  const query = dialect.sqlToQuery(
    sql`select ${sql.raw(shape.name)}(${sql.join([...args], sql`, `)})`,
  );
  return query.sql.replace(
    /\$(\d+)/g,
    (_, n: string) => `'${String(query.params[Number(n) - 1])}'`,
  );
}

/** Answers `true`, `false`, `null`, or the SQLSTATE of a refusal. */
async function makeProbe(tx: postgres.TransactionSql): Promise<void> {
  await tx.unsafe(`create function pg_temp.probe(q text) returns text language plpgsql as $$
    declare answer boolean;
    begin
      execute q into answer;
      return coalesce(answer::text, 'null');
    exception when others then
      return sqlstate;
    end $$`);
}

async function actAs(
  tx: postgres.TransactionSql,
  lacking: readonly Setting[],
  scopes: readonly string[],
): Promise<void> {
  const permissions = PERMISSION_KEYS.flatMap((key) => scopes.map((s) => `${key}:${s}`)).join(',');
  await tx`select set_config('app.permissions', ${permissions}, true)`;
  for (const name of NAMES) {
    const { name: setting, value } = SETTINGS[name];
    await tx`select set_config(${setting}, ${lacking.includes(name) ? '' : value}, true)`;
  }
}

interface Answer {
  fn: string;
  lacking: string;
  held: string;
  answer: string;
}

async function probeAll(): Promise<Answer[]> {
  const calls = shapes.map((s) => ({ fn: s.fn, q: callOf(s) }));
  return asMigrator((m) =>
    m.begin(async (tx) => {
      await makeProbe(tx);
      const out: Answer[] = [];
      for (const lacking of LACKING) {
        for (const [held, scopes] of Object.entries(HELD)) {
          await actAs(tx, lacking, scopes);
          const rows = await tx<{ fn: string; answer: string }[]>`
            select c.fn, pg_temp.probe(c.q) as answer
              from jsonb_to_recordset(${tx.json(calls)}) as c(fn text, q text)`;
          for (const r of rows) out.push({ ...r, lacking: lacking.join(' and '), held });
        }
      }
      return out;
    }),
  );
}

describe('every yes-or-no function of app that only reads', () => {
  let answers: Answer[];

  beforeAll(async () => {
    answers = await probeAll();
  });

  it('answers true or false, or refuses, whatever the request lacks', () => {
    const undecided = answers
      .filter((a) => a.answer === 'null' && MAY_ANSWER_NULL[a.fn] === undefined)
      .map(
        (a) => `${a.fn} answers null without ${a.lacking || 'nothing'}, permissions held ${a.held}`,
      );
    expect(undecided).toEqual([]);
  });

  it('is really asked: each answers somewhere, and errs only by refusing', () => {
    const answered = new Set(
      answers.filter((a) => /^(true|false|null)$/.test(a.answer)).map((a) => a.fn),
    );
    expect(
      shapes
        .filter((s) => !answered.has(s.fn))
        .map((s) => s.fn)
        .sort(),
    ).toEqual(REFUSES_A_STRANGER);
    const errors = answers
      .filter((a) => !/^(true|false|null|42501)$/.test(a.answer))
      .map((a) => `${a.fn}: ${a.answer}`);
    expect([...new Set(errors)]).toEqual([]);
  });

  it('names above only functions that are there', () => {
    const live = shapes.map((s) => s.fn);
    expect(live).toEqual(
      expect.arrayContaining([...Object.keys(ARGUMENTS), ...Object.keys(MAY_ANSWER_NULL)]),
    );
  });
});
