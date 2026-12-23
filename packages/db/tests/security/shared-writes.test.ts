import {
  newId,
  PLATFORM_ONLY_PERMISSIONS,
  serializeGrants,
  type Principal,
  type RoleKey,
} from '@shakti/contracts';
import { sql, type SQL } from 'drizzle-orm';
import { PgDialect } from 'drizzle-orm/pg-core';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import {
  ALL_ENTITY_IDS,
  asMigrator,
  asPrincipal,
  closeDb,
  createTestMobileDevice,
  createTestTeam,
  createTestUser,
  judge,
  LEAD_SOURCE_SEED,
  principalFor,
  roleId,
  SHARED_WRITE_DEFINERS,
  SHARED_WRITE_KEYS,
  SHARED_WRITE_TABLES,
  SHARED_WRITE_TRIGGERS,
  sqlTokens,
  sqlUse,
  STAFF_MATRIX,
  testTag,
  tierId,
  type SharedWriteRule,
  type SqlUse,
  type TestUser,
  type Verdict,
} from '../../src/testing/index';

/**
 * A record that several companies use is written only by a request entitled to all of them
 * (ADR 0016), a company's only by a request that holds that company, and a person only from a
 * company they work in. The first half reads the database's own catalogue: every table, function,
 * trigger and foreign key that can write such a record stands in the lists of
 * `packages/db/src/testing/shared-writes.ts` with its rule and its reason, and is held to it. The
 * second half tries the writes.
 *
 * What the lists cannot see, so a reviewer must: whether a function's own condition is the right one
 * (they find that it compares the companies of the request, not with what), a statement a function
 * builds as text from more than its own words, and whether a rule in the lists is the right rule.
 */

afterAll(closeDb);

/** The pools requests run on. The auth, outbox and webhook roles serve their own modules. */
const REQUEST_ROLES = ['app_user', 'app_reader'];

/** What a failure of the lists asks for. */
const ADD =
  'the database and the lists of packages/db/src/testing/shared-writes.ts differ: add what is new there with its rule and its reason, or make its policy or body ask for the companies (docs/07-security.md §3.2)';

interface TableRow {
  /** `schema.table`, or the name alone in `public`. */
  name: string;
  /** `entity_id` is there and never null. */
  company: boolean;
  /** An update may set the company: the table names none, or a request role may change it. */
  moves: boolean;
  /** A request role holds some grant on it. */
  granted: boolean;
  writes: string[];
}

interface PolicyRow {
  table_name: string;
  policy: string;
  command: string;
  using: string | null;
  check: string | null;
}

interface FunctionRow {
  /** `schema.function`. */
  name: string;
  body: string;
  definer: boolean;
  is_trigger: boolean;
  callable: boolean;
}

interface KeyRow {
  name: string;
  company: boolean;
}

let tables: TableRow[];
let policies: PolicyRow[];
let functions: FunctionRow[];
let keys: KeyRow[];
const uses = new Map<FunctionRow, SqlUse>();

beforeAll(async () => {
  await asMigrator(async (m) => {
    tables = await m<TableRow[]>`
      select case when c.relnamespace = 'public'::regnamespace then c.relname
                  else n.nspname || '.' || c.relname end as name,
             exists (select 1 from pg_attribute a
                      where a.attrelid = c.oid and a.attname = 'entity_id'
                        and not a.attisdropped and a.attnotnull) as company,
             not exists (select 1 from pg_attribute a
                          where a.attrelid = c.oid and a.attname = 'entity_id'
                            and not a.attisdropped
                            and not exists (select 1 from unnest(${REQUEST_ROLES}::text[]) r(role)
                                             where has_column_privilege(r.role, c.oid, a.attnum,
                                                                        'UPDATE'))) as moves,
             exists (select 1 from unnest(${REQUEST_ROLES}::text[]) r(role)
                      where has_table_privilege(r.role, c.oid, 'DELETE, TRUNCATE')
                         or has_any_column_privilege(r.role, c.oid, 'SELECT, INSERT, UPDATE')
                    ) as granted,
             array(select w.command
                     from (values ('INSERT', 'a'), ('UPDATE', 'w'), ('DELETE', 'd'))
                            w(privilege, command)
                    where exists (select 1 from unnest(${REQUEST_ROLES}::text[]) r(role)
                                   where case when w.privilege = 'DELETE'
                                              then has_table_privilege(r.role, c.oid, 'DELETE')
                                              else has_any_column_privilege(r.role, c.oid, w.privilege)
                                         end)) as writes
        from pg_class c join pg_namespace n on n.oid = c.relnamespace
       where n.nspname in ('public', 'app') and c.relkind in ('r', 'p')
         and not c.relispartition
       order by c.relname`;
    // A restrictive policy only narrows what a permissive one opened, so it is left out.
    policies = await m<PolicyRow[]>`
      select c.relname as table_name, p.polname as policy, p.polcmd::text as command,
             pg_get_expr(p.polqual, p.polrelid) as using,
             pg_get_expr(p.polwithcheck, p.polrelid) as check
        from pg_policy p join pg_class c on c.oid = p.polrelid
       where c.relnamespace = 'public'::regnamespace and p.polpermissive
         and (0 = any (p.polroles)
              or exists (select 1 from pg_roles r
                          where r.oid = any (p.polroles) and r.rolname = any (${REQUEST_ROLES})))
       order by 1, 2`;
    // Every schema: a function elsewhere writes as well as one of `app`. An extension's own, and
    // the platform's, are left out by their dependency. `begin atomic` bodies are kept parsed.
    functions = await m<FunctionRow[]>`
      select n.nspname || '.' || p.proname as name, p.prosecdef as definer,
             coalesce(pg_get_function_sqlbody(p.oid), p.prosrc) as body,
             p.prorettype = 'trigger'::regtype as is_trigger,
             exists (select 1 from unnest(${REQUEST_ROLES}::text[]) r(role)
                      where has_function_privilege(r.role, p.oid, 'EXECUTE')) as callable
        from pg_proc p join pg_namespace n on n.oid = p.pronamespace
       where n.nspname !~ '^pg_' and n.nspname <> 'information_schema' and p.prokind in ('f', 'p')
         and not exists (select 1 from pg_depend d
                          where d.classid = 'pg_proc'::regclass and d.objid = p.oid
                            and d.deptype = 'e')
       order by 1`;
    keys = await m<KeyRow[]>`
      select c.conname as name,
             exists (select 1 from unnest(c.conkey, c.confkey) k(child, parent)
                       join pg_attribute a on a.attrelid = c.conrelid and a.attnum = k.child
                       join pg_attribute b on b.attrelid = c.confrelid and b.attnum = k.parent
                      where a.attname = 'entity_id' and b.attname = 'entity_id') as company
        from pg_constraint c
       where c.contype = 'f' and c.conparentid = 0
         and (c.confdeltype in ('c', 'n', 'd') or c.confupdtype in ('c', 'n', 'd'))
       order by 1`;
  });
  for (const f of functions) uses.set(f, sqlUse(f.body));
});

const COMPANY = /^(\w+\.)?entity_id = ANY\(app\.entity_ids\(\)\)$/;
const GROUP = 'app.request_covers_group()';
const OWN = /^(\w+\.)?\w+ = app\.user_id\(\)$/;

/** The row and the request, by what is refused: each says which conditions are then not true. */
type World = (condition: string, table: string) => boolean;

/** The one table whose row is a company, not a row of one. */
const companyItself: World = (c, table) =>
  table === 'entities' && c === 'id = ANY(app.entity_ids())';
/** The row is of a company outside the request. */
const otherCompany: World = (c, table) =>
  c === GROUP ||
  COMPANY.test(c) ||
  /^(\w+\.)?entity_id IS NULL$/.test(c) ||
  companyItself(c, table);
/** The row is of no company, and some company is outside the request. */
const partOfTheGroup: World = (c, table) =>
  c === GROUP ||
  COMPANY.test(c) ||
  /^(\w+\.)?entity_id IS NOT NULL$/.test(c) ||
  companyItself(c, table);
const both =
  (world: World, more: (c: string) => boolean): World =>
  (c, table) =>
    world(c, table) || more(c);

/** For each rule, the requests its tables' policies must refuse, whatever else is true. */
const REFUSES: Record<SharedWriteRule, World[]> = {
  // The companies alone are not enough: only the whole group.
  group: [(c) => c === GROUP],
  group_or_company: [otherCompany, partOfTheGroup],
  company: [otherCompany],
  // Not theirs, and no company of the person (or not every one) is in the request.
  person: [
    both(
      otherCompany,
      (c) => OWN.test(c) || /^app\.user_roles_outside_request\(\w+\) = '\{\}'$/.test(c),
    ),
  ],
  own: [(c) => OWN.test(c) || /^actor_principal_id = app\.voice_session_id\(\)$/.test(c)],
  customer: [both(otherCompany, (c) => /^app\.(account|contact)_in_scope\(/.test(c))],
  // A request with no company at all.
  supplier: [(c) => c === 'cardinality(app.entity_ids()) > 0'],
  platform: [],
};

/** Whether a policy of the table can still be true where the world refuses the row. */
function opens(table: string, text: string, world: World): boolean {
  const reading = new Map<string, Verdict>();
  const judged = (on: string, expression: string): Verdict =>
    judge(expression, {
      condition: (c) => (world(c, on) ? 'false' : 'open'),
      // A parent row counts as the row's own company: its read policies are judged the same way.
      reads: (parent) => {
        const known = reading.get(parent);
        if (known) return known;
        reading.set(parent, 'open');
        const read = policies.filter((p) => p.table_name === parent && '*r'.includes(p.command));
        const verdict =
          read.length > 0 && read.every((p) => p.using && judged(parent, p.using) === 'false')
            ? 'false'
            : 'open';
        reading.set(parent, verdict);
        return verdict;
      },
    });
  return judged(table, text) === 'open';
}

/** The policies that let a write of the table through, each with the texts that decide it. */
function writePolicies(table: TableRow): { policy: string; insert: boolean; texts: string[] }[] {
  return policies
    .filter((p) => p.table_name === table.name && p.command !== 'r')
    .filter((p) => p.command === '*' || table.writes.includes(p.command))
    .map((p) => {
      const texts = [p.using];
      // An update that cannot change the row's company leaves it where `using` found it.
      if (p.command !== 'w' || table.moves) texts.push(p.check);
      return {
        policy: p.policy,
        insert: p.command === 'a',
        texts: texts.filter((t): t is string => t !== null),
      };
    });
}

/** What a function runs: itself and every function it calls, and they call. */
function reached(from: FunctionRow): FunctionRow[] {
  const seen = new Set([from]);
  for (const f of seen) {
    for (const call of uses.get(f)?.calls ?? []) {
      const names = call.includes('.') ? [call] : [`app.${call}`, `public.${call}`];
      for (const g of functions) if (names.includes(g.name)) seen.add(g);
    }
  }
  return [...seen];
}

/** The tables a function writes, itself or through what it calls. */
const written = (f: FunctionRow) => [
  ...new Set(reached(f).flatMap((x) => uses.get(x)?.tables ?? [])),
];

/**
 * Whether a function compares something with the companies of the request: `= any (…)` or `<@` with
 * `app.entity_ids()` or a variable that holds it, or `app.request_covers_group()`. To name them, in
 * code or in a comment, is not enough.
 */
function looks(f: FunctionRow): boolean {
  const text = sqlTokens(f.body)
    .map((t) => (t.kind === 'string' ? "''" : t.text))
    .join(' ');
  const compared = (what: string) =>
    new RegExp(`(= any \\(|<@) (coalesce \\( )?${what}`).test(text);
  const held = /(\w+) \w+ \[ \] := (?:coalesce \( )?app \. entity_ids \(/.exec(text)?.[1];
  return (
    compared('app \\. entity_ids \\(') ||
    (held !== undefined && compared(`${held}\\b`)) ||
    /(if|and|or|not|when|where|select|\() app \. request_covers_group \(/.test(text)
  );
}

const short = (f: FunctionRow) => f.name.replace(/^app\./, '');
const callableDefiners = () => functions.filter((f) => f.definer && f.callable && !f.is_trigger);
const definer = (name: string) => {
  const found = callableDefiners().find((f) => short(f) === name);
  if (!found) throw new Error(`${name} is not a function a request role may call`);
  return found;
};

/** `permission:scope` of every `app.has_perm(…)` in a body; what is no plain text reads `?`. */
function permissions(f: FunctionRow): string[] {
  const t = sqlTokens(f.body);
  return t.flatMap((x, i) =>
    x.text === 'has_perm' && t[i + 1]?.text === '('
      ? [
          t[i + 2]?.kind === 'string' && [')', '::'].includes(t[i + 3]?.text ?? '')
            ? (t[i + 2]?.text.slice(1, -1) ?? '?')
            : '?',
        ]
      : [],
  );
}

describe('the list, made by the database', () => {
  it('holds every table a request role may write that has no company, may leave it empty, or lets a row of another company through', () => {
    const found = tables
      .filter((t) => t.writes.length > 0)
      .filter(
        (t) =>
          !t.company ||
          writePolicies(t).some(
            (p) => p.texts.length === 0 || p.texts.some((x) => opens(t.name, x, otherCompany)),
          ),
      )
      .map((t) => t.name);
    expect(found, ADD).toEqual(Object.keys(SHARED_WRITE_TABLES).sort());
  });

  it('holds every function with its owner’s rights a request role may call that writes such a record, or writes without comparing the companies', () => {
    // A definer's own scratch rows: no request role reads or writes them.
    const scratch = tables.filter((t) => t.name.startsWith('app.') && !t.granted);
    const one = new Set([...tables.filter((t) => t.company), ...scratch].map((t) => t.name));
    const found = callableDefiners()
      .filter((f) => {
        const writes = written(f);
        if (writes.length === 0) return false;
        return !reached(f).some(looks) || writes.some((t) => !one.has(t));
      })
      .map(short);
    expect(found, ADD).toEqual(Object.keys(SHARED_WRITE_DEFINERS).sort());
  });

  it('has one function of each name, so an entry stands for one body', () => {
    const names = functions.map((f) => f.name);
    expect(names.filter((n, i) => names.indexOf(n) !== i)).toEqual([]);
  });

  it('holds every trigger that writes, with the tables it writes: they run past every policy', () => {
    const found = functions
      .filter((f) => f.is_trigger && written(f).length > 0)
      .map((f) => [short(f), written(f).sort()] as const);
    expect(Object.fromEntries(found), ADD).toEqual(
      Object.fromEntries(Object.entries(SHARED_WRITE_TRIGGERS).map(([n, t]) => [n, t.writes])),
    );
  });

  it('holds every foreign key that deletes or changes rows and does not hold the company on both sides', () => {
    expect(
      keys.filter((k) => !k.company).map((k) => k.name),
      ADD,
    ).toEqual(Object.keys(SHARED_WRITE_KEYS).sort());
  });

  it('reads every write: none names its table at run time, and none stands in a statement built as text', () => {
    const read = new Set(callableDefiners().concat(functions.filter((f) => f.is_trigger)));
    const bodies = new Set([...read].flatMap(reached));
    expect([...bodies].flatMap((f) => uses.get(f)?.unread ?? [])).toEqual([]);
    const built = [...bodies].filter((f) => {
      const t = sqlTokens(f.body);
      return t.some((x, i) => x.text === 'execute' && t[i + 1]?.text !== 'function');
    });
    // Read here: `stock_move` asks whether an item is stocked, `ringing_wake` sends through Realtime
    // and counts what arrived, `whatsapp_media_files_in_use` reads.
    expect(built.map(short).sort()).toEqual([
      'ringing_wake',
      'stock_move',
      'whatsapp_media_files_in_use',
    ]);
    for (const f of built) {
      const texts = sqlTokens(f.body).filter((t) => t.kind === 'string');
      expect(
        texts.filter((t) => /\b(insert|update|delete|merge|truncate)\b/i.test(t.text)),
      ).toEqual([]);
    }
  });

  it.each(Object.entries(SHARED_WRITE_TABLES))(
    '%s: every policy that lets a write through asks for its rule',
    (name, entry) => {
      const table = tables.find((t) => t.name === name);
      if (!table) throw new Error(`${name} is not a table`);
      const open = writePolicies(table)
        .filter(
          (p) =>
            p.texts.length === 0 ||
            p.texts.some((x) => REFUSES[entry.rule].some((world) => opens(name, x, world))),
        )
        .map((p) => (p.insert && entry.newRow !== undefined ? 'a new row' : p.policy));
      if (entry.closedBy !== undefined) return; // The other branch's gap: true with and without it.
      expect(REFUSES[entry.rule]).not.toEqual([]);
      expect(open).toEqual(entry.newRow === undefined ? [] : ['a new row']);
    },
  );

  it.each(Object.entries(SHARED_WRITE_DEFINERS))(
    '%s: its body asks for its rule',
    (name, entry) => {
      if (entry.closedBy !== undefined) return;
      const bodies = reached(definer(name));
      const calls = bodies.flatMap((f) => uses.get(f)?.calls ?? []);
      switch (entry.rule) {
        case 'group':
        case 'group_or_company':
          expect(calls).toContain('app.request_covers_group');
          break;
        case 'person':
          expect(calls).toContain('app.user_roles_outside_request');
          break;
        case 'own':
          // Tried below, each against another person's rows.
          expect(calls).toContain('app.user_id');
          break;
        case 'platform': {
          // Every permission it takes is one no person holds, or it would open the job to people.
          const asked = bodies.flatMap(permissions);
          expect(asked).not.toEqual([]);
          expect(
            asked.filter((p) => !PLATFORM_ONLY_PERMISSIONS.includes(p.replace(/:\w+$/, ''))),
          ).toEqual([]);
          break;
        }
        default:
          expect(bodies.some(looks)).toBe(true);
      }
    },
  );

  it('says why for each', () => {
    const reasons = [
      ...Object.values(SHARED_WRITE_TABLES).map((e) => e.reason),
      ...Object.values(SHARED_WRITE_DEFINERS).map((e) => e.reason),
      ...Object.values(SHARED_WRITE_TRIGGERS).map((e) => e.reason),
      ...Object.values(SHARED_WRITE_KEYS),
    ];
    for (const reason of reasons) {
      expect(reason.trim().split(' ').length).toBeGreaterThanOrEqual(4);
    }
  });
});

const rollback = new Error('rollback');

/** Rows the statement wrote as `principal`, or `refused` by row security; always rolled back. */
async function wrote(principal: Principal, statement: SQL): Promise<number | 'refused'> {
  let n: number | undefined;
  try {
    await asPrincipal(principal, async ({ tx }) => {
      n = ((await tx.execute(statement)) as unknown as { count: number }).count;
      throw rollback;
    });
  } catch (e) {
    if (e === rollback && n !== undefined) return n;
    const cause = e instanceof Error && e.cause instanceof Error ? e.cause : e;
    if (cause instanceof Error && 'code' in cause && cause.code === '42501') return 'refused';
    throw e;
  }
  throw new Error('the statement did not run');
}

const REFUSED = [0, 'refused'];
const tag = testTag(8);

/** Every staff role with its own grants in every company, and an agent and the workers. */
const OTHERS = (Object.keys(STAFF_MATRIX) as RoleKey[])
  .filter((r) => r !== 'executive')
  .concat(['agent:chief', 'agent:triage', 'system:workers']);

/** Three of the four companies, and each alone: a request narrowed by the switcher. */
const NARROWED = [[1], [2], [1, 2, 3]];

/**
 * The Executive of one company, of three and of all four hold the same grants, so the companies
 * of the request alone decide.
 */
describe('a record of the whole group is written only for every active company', () => {
  let actor: string;
  let hub: string;
  let bin: string;
  beforeAll(async () => {
    actor = (await createTestUser([{ entityId: 1, roleKey: 'executive' }])).id;
    hub = newId();
    bin = newId();
    await asMigrator(async (m) => {
      await m`insert into warehouses (id, code, name, kind, state_code, pin_code, created_by)
              values (${hub}, ${`SW${tag}`.toUpperCase()}, 'Shared hub', 'godown', '08', '302022', ${actor})`;
      await m`insert into bins (id, warehouse_id, code, kind, created_by)
              values (${bin}, ${hub}, 'A-1', 'storage', ${actor})`;
    });
  });
  afterAll(async () => {
    await asMigrator(async (m) => {
      await m`delete from bins where id = ${bin}`;
      await m`delete from warehouses where id = ${hub}`;
    });
  });

  const writes: [string, () => SQL][] = [
    [
      'lead_sources: a new source',
      () =>
        sql`insert into lead_sources (id, code, name, channel)
            select ${newId()}, ${`sw_${tag}`}, 'Shared source', channel
              from lead_sources where code = ${LEAD_SOURCE_SEED[0]?.code} returning id`,
    ],
    [
      'lead_sources: a new name',
      () =>
        sql`update lead_sources set name = name where code = ${LEAD_SOURCE_SEED[0]?.code} returning id`,
    ],
    [
      'price_tiers: a new tier',
      () =>
        sql`insert into price_tiers (id, code, name)
            values (${newId()}, ${`sw_${tag}`}, 'Shared tier') returning id`,
    ],
    [
      'price_tiers: a new name',
      () => sql`update price_tiers set name = name where id = ${tierId('retail')} returning id`,
    ],
    [
      'warehouses: a new hub',
      () =>
        sql`insert into warehouses (id, code, name, kind, state_code, pin_code, created_by)
            values (${newId()}, ${`SN${tag}`.toUpperCase()}, 'New hub', 'godown', '08', '302022', ${actor})
            returning id`,
    ],
    [
      'warehouses: archived',
      () =>
        sql`update warehouses set archived_at = now(), updated_by = ${actor}
            where id = ${hub} returning id`,
    ],
    [
      'bins: a new bin',
      () =>
        sql`insert into bins (id, warehouse_id, code, kind, created_by)
            values (${newId()}, ${hub}, 'B-1', 'storage', ${actor}) returning id`,
    ],
    ['bins: a new code', () => sql`update bins set code = 'A-2' where id = ${bin} returning id`],
    [
      'principals: an agent of its own',
      () =>
        sql`insert into principals (id, kind, display_name)
            values (${newId()}, 'agent', 'Shared agent') returning id`,
    ],
    [
      'principals: an agent archived',
      () =>
        sql`update principals set archived_at = now()
            where id = (select id from principals where kind = 'agent' and archived_at is null
                         order by id limit 1) returning id`,
    ],
    [
      'entities: a new company',
      () =>
        sql`insert into entities (id, code, legal_name, brand_name, state_code)
            select 99, ${`SW${tag}`.toUpperCase().slice(0, 10)}, 'Shared company', 'Shared company', state_code
              from entities where id = any(app.entity_ids()) limit 1`,
    ],
    [
      'teams: a team of no company',
      () =>
        sql`insert into teams (id, entity_id, name)
            values (${newId()}, null, 'Group team') returning id`,
    ],
  ];

  it.each(writes)('%s', async (_name, statement) => {
    for (const companies of NARROWED) {
      const executive = principalFor('executive', companies, { id: actor });
      expect({ companies, wrote: await wrote(executive, statement()) }).toEqual({
        companies,
        wrote: expect.toBeOneOf(REFUSED) as unknown,
      });
    }
    // The whole group writes it: the same grants, the same statement.
    const group = principalFor('executive', ALL_ENTITY_IDS, { id: actor });
    expect(await wrote(group, statement())).toBe(1);
    for (const role of OTHERS) {
      expect({ role, wrote: await wrote(principalFor(role), statement()) }).toEqual({
        role,
        wrote: expect.toBeOneOf(REFUSED) as unknown,
      });
    }
  });
});

describe("a company's team is written only by a request that holds the company", () => {
  let one: string;
  let two: string;
  let group: string;
  beforeAll(async () => {
    one = await createTestTeam(1, `SW one ${tag}`);
    two = await createTestTeam(2, `SW two ${tag}`);
    group = await createTestTeam(null, `SW group ${tag}`);
  });
  const rename = (id: string) =>
    sql`update teams set name = 'Renamed' where id = ${id} returning id`;
  const move = (id: string, to: number | null) =>
    sql`update teams set entity_id = ${to} where id = ${id} returning id`;
  const add = (entityId: number) =>
    sql`insert into teams (id, entity_id, name) values (${newId()}, ${entityId}, 'New team') returning id`;

  it('from that company alone, as before', async () => {
    const executive = principalFor('executive', [2]);
    expect(await wrote(executive, add(2))).toBe(1);
    expect(await wrote(executive, rename(two))).toBe(1);
    expect(await wrote(principalFor('executive', [1, 2]), move(two, 1))).toBe(1);
  });

  it('never from another, nor to another, nor for the group', async () => {
    const executive = principalFor('executive', [2]);
    expect(await wrote(executive, add(1))).toBe('refused');
    expect(await wrote(executive, rename(one))).toBe(0);
    expect(await wrote(executive, rename(group))).toBe(0);
    expect(await wrote(executive, move(two, 1))).toBe('refused');
    expect(await wrote(executive, move(two, null))).toBe('refused');
    expect(await wrote(principalFor('executive'), rename(group))).toBe(1);
    expect(await wrote(principalFor('general_manager', [2]), rename(two))).toBe(0);
  });
});

describe("a person's identity and phone are written from the companies they work in", () => {
  let inOne: TestUser;
  let inBoth: TestUser;
  let nowhere: TestUser;
  let actor: string;
  const phones = new Map<string, string>();
  beforeAll(async () => {
    inOne = await createTestUser([{ entityId: 1, roleKey: 'field_engineer' }]);
    inBoth = await createTestUser([
      { entityId: 1, roleKey: 'field_engineer' },
      { entityId: 2, roleKey: 'field_engineer' },
    ]);
    nowhere = await createTestUser([]);
    actor = (await createTestUser([{ entityId: 2, roleKey: 'executive' }])).id;
    for (const p of [inOne, inBoth, nowhere]) phones.set(p.id, await createTestMobileDevice(p.id));
  });
  const executive = (companies?: readonly number[]) =>
    principalFor('executive', companies, { id: actor });
  const signOut = (person: TestUser) =>
    sql`update mobile_devices set revoked_at = now(), revoked_reason = 'revoked'
        where id = ${phones.get(person.id) ?? ''} returning id`;
  const archive = (person: TestUser) =>
    sql`update principals set archived_at = now() where id = ${person.id} returning id`;

  it('a phone: from any company its person works in, and for the group anybody’s', async () => {
    expect(await wrote(executive([2]), signOut(inOne))).toBe(0);
    expect(await wrote(executive([1]), signOut(inOne))).toBe(1);
    expect(await wrote(executive([2]), signOut(inBoth))).toBe(1);
    expect(await wrote(executive([3, 4]), signOut(inBoth))).toBe(0);
    expect(await wrote(executive([1, 2, 3]), signOut(nowhere))).toBe(0);
    for (const person of [inOne, inBoth, nowhere]) {
      expect(await wrote(executive(), signOut(person))).toBe(1);
    }
    for (const role of ['general_manager', 'project_manager'] as const) {
      expect(await wrote(principalFor(role, [2]), signOut(inOne))).toBe(0);
      expect(await wrote(principalFor(role, [2]), signOut(inBoth))).toBe(1);
      // Their grant is for a company, so even with all four it reaches nobody of none.
      expect(await wrote(principalFor(role), signOut(nowhere))).toBe(0);
    }
  });

  it('a principal: where every company the person works in is in the request, as their users row', async () => {
    const user = (person: TestUser) =>
      sql`update users set name = name where id = ${person.id} returning id`;
    for (const [companies, person, n] of [
      [[2], inOne, 0],
      [[1], inOne, 1],
      [[2], inBoth, 0],
      [[1, 2], inBoth, 1],
      [[1, 2, 3], nowhere, 0],
      [ALL_ENTITY_IDS, nowhere, 1],
    ] as const) {
      expect([companies, await wrote(executive(companies), archive(person))]).toEqual([
        companies,
        n,
      ]);
      expect([companies, await wrote(executive(companies), user(person))]).toEqual([companies, n]);
    }
    // Their own name, from any company; and nobody makes an agent of a person from one company.
    expect(
      await wrote(
        executive([2]),
        sql`update principals set display_name = display_name where id = ${actor} returning id`,
      ),
    ).toBe(1);
    expect(
      await wrote(
        executive([2]),
        sql`update principals set kind = 'agent' where id = ${actor} returning id`,
      ),
    ).toBe('refused');
  });

  it('a person is invited from one company, with a role there and nowhere else', async () => {
    const id = newId();
    const invite = (entityId: number) => sql`
      with p as (insert into principals (id, kind, display_name) values (${id}, 'user', 'Invited')
                 returning id)
      select id from p, (select ${entityId}::int) e`;
    expect(await wrote(executive([2]), invite(2))).toBe(1);
    // With no company in the request, nobody.
    expect(await wrote(executive([]), invite(2))).toBe('refused');
    const role = (entityId: number) => sql`
      insert into user_entity_roles (id, user_id, entity_id, role_id)
      values (${newId()}, ${nowhere.id}, ${entityId}, ${roleId('store_manager')}) returning id`;
    expect(await wrote(executive([2]), role(2))).toBe(1);
    expect(await wrote(executive([2]), role(1))).toBe('refused');
    const row = sql`insert into users (id, name, email, status)
      values (${inOne.id}, 'Invited', ${`sw-${tag}@shakti.test`}, 'invited')`;
    expect(await wrote(executive([]), row)).toBe('refused');
  });
});

/**
 * A definer runs past row security, so what it takes from the caller decides. Each runs as one
 * person with every row of another person in its tables watched.
 */
describe("a function for the caller's own row changes nobody else's", () => {
  const browser = (person: string) => sql`select app.claim_push_subscription(
    ${`https://push.example.test/${person}`}, ${'p'.repeat(88)}, ${'a'.repeat(22)}, 'Test browser')`;
  const talk = () => sql`select outcome from app.voice_session_open(${newId()}::uuid,
    '{1}'::smallint[], 'ask', true, 1000, 1000000, 15)`;
  const CALLS: Record<string, { call: (person: string) => SQL; tables: string[] }> = {
    claim_push_subscription: { call: browser, tables: ['push_subscriptions'] },
    set_own_contrast: { call: () => sql`select app.set_own_contrast('high')`, tables: ['users'] },
    set_own_theme: { call: () => sql`select app.set_own_theme('dark')`, tables: ['users'] },
    voice_session_open: { call: talk, tables: ['principals', 'voice_sessions'] },
  };
  const OWNER: Record<string, string> = {
    principals: 'coalesce(created_by, id)',
    push_subscriptions: 'user_id',
    users: 'id',
    voice_sessions: 'user_id',
  };

  it('tries each, on every table it writes', () => {
    const own = Object.entries(SHARED_WRITE_DEFINERS).filter(([, e]) => e.rule === 'own');
    expect(Object.keys(CALLS)).toEqual(own.map(([name]) => name));
    for (const [name, { tables: watched }] of Object.entries(CALLS)) {
      expect([name, written(definer(name)).sort()]).toEqual([name, watched]);
    }
  });

  it.each(Object.entries(CALLS))('%s', async (_name, { call, tables: watched }) => {
    const [caller, other] = await Promise.all([
      createTestUser([{ entityId: 1, roleKey: 'executive' }]),
      createTestUser([{ entityId: 1, roleKey: 'executive' }]),
    ]);
    const as = (person: TestUser) => principalFor('executive', [1], { id: person.id });
    const permissions = serializeGrants(as(caller).permissions);
    const dialect = new PgDialect();
    await asMigrator((m) =>
      m
        .begin(async (tx) => {
          const run = async (person: TestUser) => {
            await tx`select set_config('app.user_id', ${person.id}, true),
                            set_config('app.entity_ids', '{1}', true),
                            set_config('app.role', 'executive', true),
                            set_config('app.permissions', ${permissions}, true)`;
            const q = dialect.sqlToQuery(call(person.id));
            await tx.unsafe(q.sql, q.params as string[]);
          };
          const rows = async (owner: string) => {
            const found: Record<string, string[]> = {};
            for (const table of watched) {
              const of = OWNER[table] ?? '';
              const list = await tx.unsafe<{ row: string; mine: boolean }[]>(
                `select t::text as row, ${of} = $1 as mine from public.${table} t order by 1`,
                [owner],
              );
              found[table] = list.filter((r) => !r.mine).map((r) => r.row);
              found[`${table}: own`] = list.filter((r) => r.mine).map((r) => r.row);
            }
            return found;
          };
          // The other person holds a row of each table first.
          await run(other);
          const before = await rows(caller.id);
          await run(caller);
          const after = await rows(caller.id);
          for (const table of watched) {
            expect(before[table]?.length).toBeGreaterThan(0);
            expect(after[table]).toEqual(before[table]);
            expect(after[`${table}: own`]).not.toEqual(before[`${table}: own`]);
          }
          throw rollback;
        })
        .catch((e: unknown) => {
          if (e !== rollback) throw e;
        }),
    );
  });
});
