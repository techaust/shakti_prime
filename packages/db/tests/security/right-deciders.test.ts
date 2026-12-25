import {
  newId,
  NOTICE_TYPES,
  PERMISSION_KEYS,
  SYSTEM_WORKERS_PRINCIPAL_ID,
} from '@shakti/contracts';
import { PgDialect } from 'drizzle-orm/pg-core';
import { sql, type SQL } from 'drizzle-orm';
import type postgres from 'postgres';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import {
  argumentFor,
  asMigrator,
  closeDb,
  definerShapes,
  noticeRow,
  withoutContext,
  type SweepDefinerShape,
} from '../../src/testing/index';

// A right that cannot be decided is refused (docs/runs/phase7/fu-scope-null.md, SECURITY §4).
// From the catalogue, so a function added later is held to it too: every function of `app` that
// answers yes or no, those that write included, must answer true or false, or refuse outright, for
// a request that lacks its team, its person, its company or its role. A null is safe in a policy,
// which denies it, and lets the caller through a definer that asks `if not app.scope_ok(...)`.
// Its limit: the ids it passes name no row, so it does not see a null that needs one (a function
// that reads a lead first and then answers `v_team = app.team_id()`). Such a function needs a test
// of its own on a real row, as `scope-without-team.test.ts` has for the customers and the leads.

afterAll(closeDb);

/**
 * The one function that may answer null, with why it lets nobody through. Its readers ask it as it
 * stands, never negated, and the dispatch gate itself (`app.dispatch_gate()`) does not use it.
 */
const MAY_ANSWER_NULL: Readonly<Record<string, string>> = {
  'app.dispatch_needs_eway(uuid)': 'null says the caller may not be told, or it is a draft',
};

/** A refusal for a missing right or company. */
const REFUSED = '42501';

/**
 * These refuse a customer, a thread, a file or a caller they do not know instead of answering, so
 * the probe, whose ids name nothing, meets only the refusal: the one it gives a caller who may ask.
 */
const REFUSES_A_STRANGER: Readonly<Record<string, string>> = {
  'app.attach_privacy_export(smallint,uuid,uuid,timestamp with time zone,jsonb)': '23514',
  'app.call_opt_out(uuid)': REFUSED,
  'app.customer_erasure_waits(uuid)': REFUSED,
  'app.dial_phone_taken(text)': REFUSED,
  'app.document_intake_masked(uuid,uuid,text,text,text,integer,text)': '40001',
  'app.hold_visit_reply_project(uuid)': REFUSED,
  'app.ingest_record_questions(uuid,jsonb)': REFUSED,
  // A leave of no company of the caller's; their answers on a real leave are in the suites.
  'app.leave_on_schedule(uuid)': REFUSED,
  'app.leave_sole_approver(uuid)': REFUSED,
  'app.open_subsidy_flow(uuid,uuid)': REFUSED,
  'app.order_dispatch_active(uuid)': REFUSED,
  'app.record_knowledge_transcript(uuid,text)': 'P0002',
  'app.require_price_reader()': REFUSED,
  'app.reset_two_factor(uuid)': REFUSED,
  'app.salary_sheet_attach_file(uuid,uuid,text,text,text,integer,text)': REFUSED,
  'app.stock_count_by_another(uuid,uuid,uuid)': REFUSED,
  'app.stock_count_recount(uuid,uuid,uuid)': REFUSED,
  // A person of no company is every company's to change, and the probe asks for one company.
  'app.person_has_left(uuid,date)': REFUSED,
  'app.user_has_password(uuid)': REFUSED,
  'app.take_back_composite_rule(uuid)': REFUSED,
  'app.take_back_tax_rate(uuid)': REFUSED,
  'app.whatsapp_attach_media(uuid,uuid)': '23514',
  'app.whatsapp_thread_opted_out(uuid)': REFUSED,
};

/** Arguments the function takes a closed list for; every other parameter is filled by its type. */
const ARGUMENTS: Readonly<Record<string, readonly SQL[]>> = {
  'app.account_in_scope(uuid,text)': [sql`${newId()}::uuid`, sql`'crm.account.write'`],
  'app.contact_in_scope(uuid,text)': [sql`${newId()}::uuid`, sql`'crm.account.write'`],
  'app.has_perm(text)': [sql`'crm.lead.write:team'`],
  'app.incentive_close_record(jsonb)': [
    sql`${JSON.stringify({ id: newId(), entityId: 1, month: '2020-01-01' })}::jsonb`,
  ],
  'app.incentive_copy_partner(jsonb)': [
    sql`${JSON.stringify({ id: newId(), entityId: 1, commissionAccrualId: newId() })}::jsonb`,
  ],
  'app.record_order_milestone_failure(uuid,text)': [sql`${newId()}::uuid`, sql`'forbidden'`],
  'app.role_may_hold(text,text)': [sql`'accounts'`, sql`'finance.cost.read'`],
  'app.scope_ok(text,uuid,uuid)': [
    sql`'crm.lead.write'`,
    sql`${newId()}::uuid`,
    sql`${newId()}::uuid`,
  ],
  'app.tally_connector_alerted(uuid,text)': [sql`${newId()}::uuid`, sql`'silent'`],
  'app.webhook_mark(uuid,text,text,text,smallint)': [
    sql`${newId()}::uuid`,
    sql`'2020-01-01'`,
    sql`'processed'`,
    sql`null`,
    sql`1::smallint`,
  ],
};

/** The person is one the database knows, so a function that writes who did it gets to its answer. */
const SETTINGS = {
  team: { name: 'app.team_id', value: newId() },
  person: { name: 'app.user_id', value: SYSTEM_WORKERS_PRINCIPAL_ID },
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
           and p.prorettype = 'boolean'::regtype
         order by 1`,
  );
  shapes = await definerShapes(names.map((n) => n.fn));
});

const dialect = new PgDialect();

/** A function to ask, with arguments of its own where a test gives them. */
type Asked = SweepDefinerShape & { args?: readonly SQL[] };

/** `select app.x(...)` with its arguments written in, as the probe runs it. */
function callOf(shape: Asked): string {
  // A text that names a permission names one the caller holds, so the function gets past its first
  // question; any other word would answer false every time.
  const args =
    shape.args ??
    ARGUMENTS[shape.fn] ??
    shape.params.map((p) =>
      p.type === 'text' && p.name.includes('perm') ? sql`'crm.lead.write'` : argumentFor(p, {}),
    );
  const query = dialect.sqlToQuery(
    sql`select ${sql.raw(shape.name)}(${sql.join([...args], sql`, `)})`,
  );
  return query.sql.replace(
    /\$(\d+)/g,
    (_, n: string) => `'${String(query.params[Number(n) - 1])}'`,
  );
}

/**
 * Answers `true`, `false`, `null`, or the SQLSTATE of a refusal. The answer leaves through an
 * exception, which undoes whatever the function wrote before the next is asked.
 */
async function makeProbe(tx: postgres.TransactionSql): Promise<void> {
  await tx.unsafe(`create function pg_temp.probe(q text) returns text language plpgsql as $$
    declare answer boolean;
    begin
      execute q into answer;
      raise exception using errcode = 'P0A99', message = coalesce(answer::text, 'null');
    exception when others then
      return case when sqlstate = 'P0A99' then sqlerrm else sqlstate end;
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

/** Asks each function in every kind of request; `planted` makes a function of the test's own first. */
async function probeAll(asked: readonly Asked[], planted = ''): Promise<Answer[]> {
  const calls = asked.map((s) => ({ fn: s.fn, q: callOf(s) }));
  return asMigrator((m) =>
    m.begin(async (tx) => {
      await makeProbe(tx);
      if (planted !== '') await tx.unsafe(planted);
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

describe('every yes-or-no function of app', () => {
  let answers: Answer[];

  beforeAll(async () => {
    answers = await probeAll(shapes);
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
    const decided = /^(true|false|null)$/;
    const answered = new Set(answers.filter((a) => decided.test(a.answer)).map((a) => a.fn));
    expect(
      shapes
        .filter((s) => !answered.has(s.fn))
        .map((s) => s.fn)
        .sort(),
    ).toEqual(Object.keys(REFUSES_A_STRANGER).sort());
    const errors = answers
      .filter((a) => !decided.test(a.answer) && a.answer !== REFUSED)
      .filter((a) => a.answer !== REFUSES_A_STRANGER[a.fn])
      .map((a) => `${a.fn}: ${a.answer}`);
    expect([...new Set(errors)]).toEqual([]);
  });

  it('would see a new function that takes the name of a permission and answers null', async () => {
    // The old text of `app.scope_ok()`, under a name nobody has listed above.
    const later: SweepDefinerShape = {
      fn: 'pg_temp.later_right(text,uuid,uuid)',
      name: 'pg_temp.later_right',
      params: [
        { name: 'p_permission', type: 'text' },
        { name: 'p_owner', type: 'uuid' },
        { name: 'p_team', type: 'uuid' },
      ],
      set: false,
      volatile: false,
      reader: false,
    };
    const asked = await probeAll(
      [later],
      `create function pg_temp.later_right(p_permission text, p_owner uuid, p_team uuid)
         returns boolean language sql stable as $$
         select app.has_perm(p_permission || ':entity')
             or (app.has_perm(p_permission || ':team') and p_team = app.team_id())
             or (app.has_perm(p_permission || ':own') and p_owner = app.user_id()) $$`,
    );
    expect(asked).toContainEqual({
      fn: later.fn,
      lacking: 'team',
      held: 'at team scope',
      answer: 'null',
    });
  });

  it('decides every kind of notice, whole or with nothing but its kind', async () => {
    // One function with a branch for each kind: the probe above passes one kind only.
    const [over] = shapes.filter((s) => s.name === 'app.notice_over');
    if (over === undefined) throw new Error('app.notice_over() is not there');
    const asked = [...NOTICE_TYPES, 'a_kind_of_a_later_branch'].flatMap((type) =>
      [false, true].map((sparse) => ({
        ...over,
        fn: `${type}${sparse ? ' alone' : ''}`,
        args: [noticeRow(type, null, sparse)],
      })),
    );
    const undecided = (await probeAll(asked)).filter((a) => !/^(true|false)$/.test(a.answer));
    expect(undecided).toEqual([]);
  });

  it('names above only functions that are there', () => {
    const live = shapes.map((s) => s.fn);
    expect(live).toEqual(
      expect.arrayContaining([...Object.keys(ARGUMENTS), ...Object.keys(MAY_ANSWER_NULL)]),
    );
  });
});
