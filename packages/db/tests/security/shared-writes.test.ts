import { newId, PLATFORM_ONLY_PERMISSIONS, type Principal, type RoleKey } from '@shakti/contracts';
import { sql, type SQL } from 'drizzle-orm';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import {
  ALL_ENTITY_IDS,
  asMigrator,
  asPrincipal,
  closeDb,
  createTestMobileDevice,
  createTestTeam,
  createTestUser,
  LEAD_SOURCE_SEED,
  principalFor,
  roleId,
  SHARED_WRITE_DEFINERS,
  SHARED_WRITE_TABLES,
  STAFF_MATRIX,
  testTag,
  tierId,
  type SharedWriteRule,
  type TestUser,
} from '../../src/testing/index';

/**
 * A record that several companies use is written only by a request entitled to all of them
 * (ADR 0016), a company's only by a request that holds that company, and a person only from a
 * company they work in. The first half reads the database's own catalogue: every table and definer
 * that can write such a record stands in `SHARED_WRITE_TABLES` or `SHARED_WRITE_DEFINERS` with its
 * rule, and its policies ask for what the rule says. The second half tries the writes.
 */

afterAll(closeDb);

/** The pools requests run on. The auth, outbox and webhook roles serve their own modules. */
const REQUEST_ROLES = ['app_user', 'app_reader'];

interface TableRow {
  name: string;
  /** `entity_id` is there and never null. */
  company: boolean;
  /** An update may set the company: the table names none, or a request role may change it. */
  moves: boolean;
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
  name: string;
  body: string;
  definer: boolean;
  is_trigger: boolean;
  callable: boolean;
}

let tables: TableRow[];
let policies: PolicyRow[];
let functions: FunctionRow[];

beforeAll(async () => {
  await asMigrator(async (m) => {
    tables = await m<TableRow[]>`
      select c.relname as name,
             exists (select 1 from pg_attribute a
                      where a.attrelid = c.oid and a.attname = 'entity_id'
                        and not a.attisdropped and a.attnotnull) as company,
             not exists (select 1 from pg_attribute a
                          where a.attrelid = c.oid and a.attname = 'entity_id'
                            and not a.attisdropped
                            and not exists (select 1 from unnest(${REQUEST_ROLES}::text[]) r(role)
                                             where has_column_privilege(r.role, c.oid, a.attnum,
                                                                        'UPDATE'))) as moves,
             array(select w.command
                     from (values ('INSERT', 'a'), ('UPDATE', 'w'), ('DELETE', 'd'))
                            w(privilege, command)
                    where exists (select 1 from unnest(${REQUEST_ROLES}::text[]) r(role)
                                   where case when w.privilege = 'DELETE'
                                              then has_table_privilege(r.role, c.oid, 'DELETE')
                                              else has_any_column_privilege(r.role, c.oid, w.privilege)
                                         end)) as writes
        from pg_class c
       where c.relnamespace = 'public'::regnamespace and c.relkind in ('r', 'p')
         and not c.relispartition
       order by c.relname`;
    // A restrictive policy only narrows what a permissive one opened, so it is left out.
    policies = await m<PolicyRow[]>`
      select c.relname as table_name, p.polname as policy, p.polcmd::text as command,
             pg_get_expr(p.polqual, p.polrelid) as using,
             pg_get_expr(p.polwithcheck, p.polrelid) as check
        from pg_policy p join pg_class c on c.oid = p.polrelid
       where c.relnamespace = 'public'::regnamespace and p.polcmd <> 'r' and p.polpermissive
         and (0 = any (p.polroles)
              or exists (select 1 from pg_roles r
                          where r.oid = any (p.polroles) and r.rolname = any (${REQUEST_ROLES})))
       order by 1, 2`;
    functions = await m<FunctionRow[]>`
      select p.proname as name, p.prosecdef as definer,
             regexp_replace(p.prosrc, '--[^\n]*', '', 'g') as body,
             p.prorettype = 'trigger'::regtype as is_trigger,
             exists (select 1 from unnest(${REQUEST_ROLES}::text[]) r(role)
                      where has_function_privilege(r.role, p.oid, 'EXECUTE')) as callable
        from pg_proc p
       where p.pronamespace = 'app'::regnamespace
       order by p.proname`;
  });
});

const COMPANIES = 'app.entity_ids()';
const GROUP = 'app.request_covers_group()';

/** The policies that let a write of the table through, each with the texts that decide it. */
function writePolicies(table: TableRow): { policy: string; insert: boolean; texts: string[] }[] {
  return policies
    .filter(
      (p) => p.table_name === table.name && (p.command === '*' || table.writes.includes(p.command)),
    )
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

/** What each rule's policies ask for, in the words PostgreSQL prints them in. */
const ASKS: Record<SharedWriteRule, (text: string) => boolean> = {
  group: (t) => t.includes(GROUP),
  group_or_company: (t) =>
    t.includes(GROUP) || (t.includes(COMPANIES) && !/entity_id IS NULL/i.test(t)),
  company: (t) => t.includes('FROM projects p') && t.includes('project_id'),
  person: (t) =>
    t.includes('app.user_roles_outside_request(') ||
    t.includes('= ( SELECT app.user_id()') ||
    (t.includes('user_entity_roles') && t.includes(COMPANIES)) ||
    t.includes(GROUP),
  own: (t) => t.includes('= ( SELECT app.user_id()'),
  customer: (t) =>
    /app\.(account|contact)_in_scope\(/.test(t) ||
    (t.includes('FROM account_entities') && t.includes(COMPANIES)),
  supplier: (t) => t.includes(COMPANIES),
  platform: () => false,
};

/** `app.*` functions a body calls, by name. */
function called(body: string): string[] {
  return [...body.matchAll(/\bapp\.([a-z_0-9]+)\s*\(/g)].map((m) => m[1] ?? '');
}

/** The bodies a call runs: its own and those of every `app.*` function it reaches. */
function reached(name: string): string[] {
  const seen = new Set<string>();
  const waiting = [name];
  const bodies: string[] = [];
  for (let next = waiting.pop(); next !== undefined; next = waiting.pop()) {
    if (seen.has(next)) continue;
    seen.add(next);
    for (const f of functions.filter((x) => x.name === next)) {
      bodies.push(f.body);
      waiting.push(...called(f.body));
    }
  }
  return bodies;
}

function written(bodies: string[]): string[] {
  const names = new Set(tables.map((t) => t.name));
  return bodies.flatMap((b) =>
    [
      ...b.matchAll(
        /\b(?:insert\s+into|update|delete\s+from|merge\s+into)\s+(?:only\s+)?(?:public\.)?([a-z_]+)/gi,
      ),
    ]
      .map((m) => (m[1] ?? '').toLowerCase())
      .filter((t) => names.has(t)),
  );
}

const callableDefiners = () => functions.filter((f) => f.definer && f.callable && !f.is_trigger);

describe('the list, made by the database', () => {
  it('holds every table a request role may write that has no company, may leave it empty, or is written without looking at the companies', () => {
    const found = tables
      .filter((t) => t.writes.length > 0)
      .filter(
        (t) =>
          !t.company ||
          writePolicies(t).some((p) =>
            p.texts.some((x) => !x.includes(COMPANIES) && !x.includes(GROUP)),
          ),
      )
      .map((t) => t.name);
    expect(found).toEqual(Object.keys(SHARED_WRITE_TABLES).sort());
  });

  it('holds every definer a request role may call that writes such a record, or writes without looking at the companies', () => {
    const shared = new Set(tables.filter((t) => !t.company).map((t) => t.name));
    const found = callableDefiners()
      .filter((f) => {
        const bodies = reached(f.name);
        const writes = written(bodies);
        if (writes.length === 0) return false;
        const looks = bodies.some((b) => b.includes(COMPANIES) || b.includes(GROUP));
        return !looks || writes.some((t) => shared.has(t));
      })
      .map((f) => f.name);
    expect([...new Set(found)]).toEqual(Object.keys(SHARED_WRITE_DEFINERS).sort());
  });

  it('misses no definer that writes through a statement built as text', () => {
    // Read here: `stock_move` asks whether an item is stocked, `whatsapp_media_files_in_use` reads.
    const built = callableDefiners()
      .filter((f) => reached(f.name).some((b) => /\bexecute\s+(?!function\b)/i.test(b)))
      .map((f) => f.name);
    for (const body of new Set(built.flatMap(reached))) {
      for (const [, statement] of body.matchAll(/\bexecute\s+([^;]*);/gi)) {
        expect(statement).not.toMatch(/\b(insert|update|delete|merge|truncate)\b/i);
      }
    }
    expect(
      functions.filter((f) => /\bexecute\s+/i.test(f.body) && f.definer).map((f) => f.name),
    ).toEqual(['stock_move', 'whatsapp_media_files_in_use']);
  });

  it.each(Object.entries(SHARED_WRITE_TABLES))(
    '%s: every policy that lets a write through asks for its rule',
    (name, entry) => {
      const table = tables.find((t) => t.name === name);
      if (!table) throw new Error(`${name} is not a table`);
      const open = writePolicies(table)
        .filter((p) => p.texts.length === 0 || !p.texts.every(ASKS[entry.rule]))
        .map((p) => (p.insert && entry.newRow !== undefined ? 'a new row' : p.policy));
      if (entry.closedBy !== undefined) return; // The other branch's gap: true with and without it.
      expect(open).toEqual(entry.newRow === undefined ? [] : ['a new row']);
    },
  );

  it.each(Object.entries(SHARED_WRITE_DEFINERS))(
    '%s: its body asks for its rule',
    (name, entry) => {
      if (entry.closedBy !== undefined) return;
      const bodies = reached(name).join('\n');
      const permissions = [...bodies.matchAll(/has_perm\(\s*'([a-z_.]+):[a-z]+'/g)].map(
        (m) => m[1],
      );
      switch (entry.rule) {
        case 'group':
        case 'group_or_company':
          expect(bodies).toContain(GROUP);
          break;
        case 'person':
          expect(bodies).toMatch(/app\.user_roles_outside_request\(/);
          break;
        case 'own':
          expect(bodies).toMatch(/app\.user_id\(\)/);
          break;
        case 'platform':
          expect(permissions.some((p) => PLATFORM_ONLY_PERMISSIONS.includes(p ?? ''))).toBe(true);
          break;
        default:
          expect(bodies).toContain(COMPANIES);
      }
    },
  );

  it('says why for each', () => {
    for (const entry of [
      ...Object.values(SHARED_WRITE_TABLES),
      ...Object.values(SHARED_WRITE_DEFINERS),
    ]) {
      expect(entry.reason.trim().split(' ').length).toBeGreaterThanOrEqual(4);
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
