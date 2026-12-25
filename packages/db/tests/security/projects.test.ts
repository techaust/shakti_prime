// J1 projects (docs/03-roadmap-appendix/phase4.md §5, §6.1): a project is read with projects.read
// for the company, or at `own` scope when the caller owns it or is assigned to it
// (app.project_is_mine()); its steps and people are read with it; the company's checklists by any
// holder of projects.read. Every read runs on both pools, app_user and app_reader, for every role
// acting in every company; the writes run as app_user under real row security.
import {
  hasGrant,
  newId,
  type Principal,
  ROLE_KEYS,
  type RoleKey,
  SYSTEM_WORKERS_PRINCIPAL_ID,
} from '@shakti/contracts';
import { sql, type SQL } from 'drizzle-orm';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { withRequestContext } from '../../src/context';
import {
  ALL_ENTITY_IDS,
  asMigrator,
  closeDb,
  ENTITY_MATRIX_FIXTURE_PREFIX,
  entityMatrixFixture,
  principalFor,
  removeEntityMatrixFixture,
  withoutContext,
} from '../../src/testing/index';

const P = '01990000-0000-7000-8000-0000000e';
const id = (n: number): string => `${P}${n.toString(16).padStart(4, '0')}`;
const like = `${P}%`;

/** The Project Manager who owns every project A. */
const MANAGER = id(0x0001);
/** The Field Engineer on every project A, and on no project B. */
const ENGINEER = id(0x0002);
/** The Lead Converter who owns every project B. */
const CONVERTER = id(0x0003);
/** A project A of each company: on its dealer order, owned by the manager, the engineer on it. */
const projectA = (e: number): string => id(0x0100 | e);
/** A project B of each company: on its lead's order, cancelled, owned by the converter. */
const projectB = (e: number): string => id(0x0200 | e);
const stepA = (e: number): string => id(0x0300 | e);
const stepB = (e: number): string => id(0x0400 | e);
const assignmentA = (e: number): string => id(0x0500 | e);
const templateOf = (e: number): string => id(0x0600 | e);
/** Project A's second step, open after its first. */
const stepA2 = (e: number): string => id(0x0800 | e);
/** J3: a requirement of company 1's install step, and a paper filed for project A (and its file). */
const requirement = id(0x0901);
const paper = id(0x0902);
const paperFile = id(0x0903);

// Rows outside the matrix's prefix, so the reads above never count them: a cancelled order of
// each company's dealer customer and its project C, in progress with one step open (J1 review 2).
const Q = '01990000-0000-7000-8000-0000000f';
const qid = (n: number): string => `${Q}${n.toString(16).padStart(4, '0')}`;
const qlike = `${Q}%`;
const cancelledOrder = (e: number): string => qid(0x0100 | e);
const projectC = (e: number): string => qid(0x0200 | e);

const TABLES = [
  'projects',
  'project_milestones',
  'project_assignments',
  'project_flow_templates',
] as const;
type Table = (typeof TABLES)[number];

async function removeFixture(): Promise<void> {
  await asMigrator((m) =>
    m.begin(async (tx) => {
      await tx`delete from documents where id::text like ${like}`;
      await tx`delete from files where id::text like ${like}`;
      await tx`delete from document_requirements where id::text like ${like}`;
      await tx`delete from project_assignments where id::text like ${like} or project_id::text like ${like}`;
      await tx`delete from project_milestones where id::text like ${like} or project_id::text like ${like}`;
      await tx`delete from projects where id::text like ${like}`;
      await tx`delete from project_milestones where project_id::text like ${qlike}`;
      await tx`delete from projects where id::text like ${qlike}`;
      await tx`delete from sales_orders where id::text like ${qlike}`;
      await tx`alter table project_flow_templates disable trigger project_flow_templates_append_only`;
      await tx`delete from project_flow_templates where id::text like ${like}`;
      await tx`alter table project_flow_templates enable trigger project_flow_templates_append_only`;
    }),
  );
}

/** The matrix fixture's orders of a company: its lead's and its dealer's. */
async function ordersOf(e: number): Promise<{ lead: string; dealer: string }> {
  const rows = await asMigrator(
    (m) =>
      m<{ id: string; quote_id: string | null }[]>`
      select id::text as id, quote_id from sales_orders
       where entity_id = ${e} and id::text like ${`${ENTITY_MATRIX_FIXTURE_PREFIX}%`}`,
  );
  const lead = rows.find((r) => r.quote_id !== null)?.id;
  const dealer = rows.find((r) => r.quote_id === null)?.id;
  if (lead === undefined || dealer === undefined) throw new Error(`no fixture orders in ${e}`);
  return { lead, dealer };
}

beforeAll(async () => {
  await removeFixture();
  await entityMatrixFixture();
  const orders = new Map<number, { lead: string; dealer: string }>();
  for (const e of ALL_ENTITY_IDS) orders.set(e, await ordersOf(e));
  await asMigrator((m) =>
    m.begin(async (tx) => {
      for (const [who, name] of [
        [MANAGER, 'projects suite manager'],
        [ENGINEER, 'projects suite engineer'],
        [CONVERTER, 'projects suite converter'],
      ] as const) {
        await tx`insert into principals (id, kind, display_name)
          values (${who}, 'user', ${name}) on conflict (id) do nothing`;
      }
      for (const e of ALL_ENTITY_IDS) {
        const order = orders.get(e);
        if (!order) throw new Error('unreachable');
        await tx`insert into project_flow_templates (id, entity_id, segment, version, steps_json, published_by)
          values (${templateOf(e)}, ${e}, 'residential_rooftop', 9000,
                  '[{"key": "survey", "title": "projects suite step", "requires": []}]'::jsonb, ${MANAGER})`;
        await tx`insert into projects (id, entity_id, project_no, fy, sales_order_id, account_id, segment, scheme,
                   flow, owner_id, created_by)
          select ${projectA(e)}, ${e}, ${`PS${e.toString()}/PRJ/2098-99/0001`}, '2098-99', so.id, so.account_id,
                 'farmer_pumps', 'none', 'standard', ${MANAGER}, ${MANAGER}
            from sales_orders so where so.id = ${order.dealer}`;
        await tx`insert into projects (id, entity_id, project_no, fy, sales_order_id, account_id, segment, scheme,
                   flow, state, cancel_reason, owner_id, created_by)
          select ${projectB(e)}, ${e}, ${`PS${e.toString()}/PRJ/2098-99/0002`}, '2098-99', so.id, so.account_id,
                 'farmer_pumps', 'none', 'standard', 'cancelled', 'projects suite', ${CONVERTER}, ${MANAGER}
            from sales_orders so where so.id = ${order.lead}`;
        await tx`insert into project_milestones (id, entity_id, project_id, position, key, title) values
          (${stepA(e)}, ${e}, ${projectA(e)}, 1, 'survey', 'projects suite step'),
          (${stepA2(e)}, ${e}, ${projectA(e)}, 2, 'install', 'projects suite step'),
          (${stepB(e)}, ${e}, ${projectB(e)}, 1, 'survey', 'projects suite step')`;
        await tx`insert into sales_orders (id, entity_id, so_no, fy, account_id, account_type, site_id, tier_id,
                   place_of_supply_state, supply_kind, state, subtotal, cgst, sgst, igst, tax_total, round_off,
                   grand_total, confirmed_at, confirmed_by, cancel_reason, created_by)
          select ${cancelledOrder(e)}, so.entity_id, ${`PS${e.toString()}/SO/2098-99/C001`}, '2098-99', so.account_id,
                 so.account_type, so.site_id, so.tier_id, so.place_of_supply_state, so.supply_kind, 'cancelled',
                 0, 0, 0, 0, 0, 0, 0, now(), ${MANAGER}, 'projects suite', ${MANAGER}
            from sales_orders so where so.id = ${order.dealer}`;
        await tx`insert into projects (id, entity_id, project_no, fy, sales_order_id, account_id, segment, scheme,
                   flow, owner_id, created_by)
          select ${projectC(e)}, ${e}, ${`PS${e.toString()}/PRJ/2098-99/0003`}, '2098-99', so.id, so.account_id,
                 'farmer_pumps', 'none', 'standard', ${MANAGER}, ${MANAGER}
            from sales_orders so where so.id = ${cancelledOrder(e)}`;
        await tx`insert into project_milestones (id, entity_id, project_id, position, key, title)
          values (${qid(0x0300 | e)}, ${e}, ${projectC(e)}, 1, 'survey', 'projects suite step')`;
        await tx`insert into project_assignments (id, entity_id, project_id, person_id, created_by)
          values (${assignmentA(e)}, ${e}, ${projectA(e)}, ${ENGINEER}, ${MANAGER})`;
      }
    }),
  );
});

afterAll(async () => {
  await removeFixture();
  await removeEntityMatrixFixture();
  await closeDb();
});

type Pool = 'app_user' | 'app_reader';
const POOLS: Pool[] = ['app_user', 'app_reader'];

/** The suite's ids of `table` that `principal` reads, on the given pool. */
async function visible(principal: Principal, table: Table, pool: Pool): Promise<string[]> {
  return withRequestContext(
    principal,
    {},
    async ({ tx }) => {
      const rows = (await tx.execute(
        sql`select id::text as id from ${sql.identifier(table)} where id::text like ${like} order by id`,
      )) as unknown as { id: string }[];
      return rows.map((r) => r.id);
    },
    { reader: pool === 'app_reader' },
  );
}

/** Rows a statement touched as `principal` on app_user, or the error that refused it. */
async function attempt(principal: Principal, statement: SQL): Promise<number | Error> {
  try {
    return await withRequestContext(principal, {}, async ({ tx }) => {
      const rows = (await tx.execute(statement)) as unknown as unknown[];
      return rows.length;
    });
  } catch (e) {
    if (e instanceof Error) return e;
    throw e;
  }
}

/** Thrown to roll a trial back once its statements ran. */
class RolledBack extends Error {
  constructor(readonly rows: number) {
    super('rolled back');
  }
}

/**
 * Runs the statements as `principal` on app_user in one transaction and rolls it back, so the
 * fixture stays as it was: the rows the last one touched, or the error that refused one.
 */
async function trial(principal: Principal, statements: SQL[]): Promise<number | Error> {
  try {
    await withRequestContext(principal, {}, async ({ tx }) => {
      let rows = 0;
      for (const statement of statements) {
        rows = ((await tx.execute(statement)) as unknown as unknown[]).length;
      }
      throw new RolledBack(rows);
    });
    throw new Error('unreachable');
  } catch (e) {
    if (e instanceof RolledBack) return e.rows;
    if (e instanceof Error && e.cause instanceof RolledBack) return e.cause.rows;
    if (e instanceof Error) return e;
    throw e;
  }
}

const causeOf = (e: number | Error): string =>
  e instanceof Error ? (e.cause instanceof Error ? e.cause.message : e.message) : '';
const codeOf = (e: number | Error): string | undefined =>
  e instanceof Error && e.cause instanceof Error
    ? (e.cause as Error & { code?: string }).code
    : undefined;

/** A role acting in one company, as the engineer (the person on every project A). */
const actingAs = (role: RoleKey, e: number, who = ENGINEER): Principal =>
  principalFor(role, [e], { id: who });

/** What a role acting as the engineer in company `e` should read of each table. */
function expected(role: RoleKey, e: number): Record<Table, string[]> {
  const grants = principalFor(role).permissions;
  const all = hasGrant(grants, 'projects.read', 'entity');
  const own = hasGrant(grants, 'projects.read', 'own');
  const sort = (ids: string[]) => [...ids].sort();
  return {
    projects: sort(all ? [projectA(e), projectB(e)] : own ? [projectA(e)] : []),
    project_milestones: sort(
      all ? [stepA(e), stepA2(e), stepB(e)] : own ? [stepA(e), stepA2(e)] : [],
    ),
    project_assignments: all || own ? [assignmentA(e)] : [],
    project_flow_templates: own ? [templateOf(e)] : [],
  };
}

describe('every role acting in one company reads only its projects, on both pools', () => {
  describe.each(ROLE_KEYS)('%s', (role) => {
    it.each(ALL_ENTITY_IDS)('acting in company %i', async (e) => {
      const want = expected(role, e);
      for (const pool of POOLS) {
        for (const table of TABLES) {
          expect({ pool, table, seen: await visible(actingAs(role, e), table, pool) }).toEqual({
            pool,
            table,
            seen: want[table],
          });
        }
      }
    });
  });

  it('reads nothing without a request context', async () => {
    for (const table of TABLES) {
      const rows = await withoutContext<{ n: number }>(
        sql`select count(*)::int as n from ${sql.identifier(table)}`,
      );
      expect({ table, n: rows[0]?.n }).toEqual({ table, n: 0 });
    }
  });
});

describe('the `own` scope: a project the caller owns or is assigned to (app.project_is_mine())', () => {
  it('a Field Engineer reads only the project they are on, its steps and its people', async () => {
    for (const pool of POOLS) {
      expect(await visible(actingAs('field_engineer', 1), 'projects', pool)).toEqual([projectA(1)]);
      expect(await visible(actingAs('field_engineer', 1), 'project_milestones', pool)).toEqual([
        stepA(1),
        stepA2(1),
      ]);
    }
    // Another engineer, on no project, reads none.
    expect(await visible(actingAs('field_engineer', 1, newId()), 'projects', 'app_user')).toEqual(
      [],
    );
  });

  it('a Lead Converter reads the project they own, and not one they are not on', async () => {
    for (const pool of POOLS) {
      expect(await visible(actingAs('tele_caller_lc', 2, CONVERTER), 'projects', pool)).toEqual([
        projectB(2),
      ]);
    }
  });

  it('answers for the caller only, in the companies of the request', async () => {
    const ask = (who: Principal, project: string) =>
      withRequestContext(who, {}, async ({ tx }) => {
        const [row] = (await tx.execute(
          sql`select app.project_is_mine(${project}::uuid) as mine`,
        )) as unknown as { mine: boolean }[];
        return row?.mine;
      });
    expect(await ask(actingAs('field_engineer', 1), projectA(1))).toBe(true);
    expect(await ask(actingAs('field_engineer', 1), projectB(1))).toBe(false);
    // The engineer's project of company 1, asked acting in company 2.
    expect(await ask(actingAs('field_engineer', 2), projectA(1))).toBe(false);
    expect(await ask(actingAs('project_manager', 1, MANAGER), projectA(1))).toBe(true);
  });
});

describe('writes', () => {
  it('no request role makes a project or a step: app.create_project() does', async () => {
    const executive = principalFor('executive', [1], { id: MANAGER });
    for (const statement of [
      sql`insert into projects (id, entity_id, project_no, fy, sales_order_id, account_id, segment, scheme, flow, created_by)
          select ${newId()}, 1, 'X', '2098-99', sales_order_id, account_id, 'farmer_pumps', 'none', 'standard', ${MANAGER}
            from projects where id = ${projectA(1)}`,
      sql`insert into project_milestones (id, entity_id, project_id, position, key)
          values (${newId()}, 1, ${projectA(1)}, 9, 'extra')`,
    ]) {
      expect(causeOf(await attempt(executive, statement))).toContain('permission denied');
    }
  });

  it('a Field Engineer moves the project and the steps they are on, and no other', async () => {
    const engineer = actingAs('field_engineer', 1);
    expect(
      await attempt(
        engineer,
        sql`update projects set updated_at = now() where id = ${projectA(1)} returning id`,
      ),
    ).toBe(1);
    expect(
      await attempt(
        engineer,
        sql`update projects set updated_at = now() where id = ${projectB(1)} returning id`,
      ),
    ).toBe(0);
    expect(
      await attempt(
        engineer,
        sql`update project_milestones set skip_reason = null where id = ${stepA(1)} returning id`,
      ),
    ).toBe(1);
    expect(
      await attempt(
        engineer,
        sql`update project_milestones set skip_reason = null where id = ${stepB(1)} returning id`,
      ),
    ).toBe(0);
  });

  it('an engineer changes no project’s state or reasons; a manager of the company does (J1 review 3)', async () => {
    const engineer = actingAs('field_engineer', 1);
    for (const change of [
      sql`state = 'cancelled', cancel_reason = 'projects suite'`,
      sql`state = 'on_hold', hold_reason = 'projects suite'`,
      sql`hold_reason = 'projects suite'`,
      sql`cancel_reason = 'projects suite'`,
      sql`state_changed_at = now()`,
    ]) {
      const refused = await trial(engineer, [
        sql`update projects set ${change} where id = ${projectA(1)} returning id`,
      ]);
      expect({ change: causeOf(refused), code: codeOf(refused) }).toMatchObject({
        code: '42501',
      });
    }
    expect(
      await trial(actingAs('project_manager', 1, MANAGER), [
        sql`update projects set state = 'on_hold', hold_reason = 'projects suite', state_changed_at = now()
             where id = ${projectA(1)} returning id`,
      ]),
    ).toBe(1);
  });

  it('an engineer marks only the next open step done, as themselves, while the project runs (J1 review 3)', async () => {
    const engineer = actingAs('field_engineer', 1);
    const done = (step: string, by: string) =>
      sql`update project_milestones set state = 'done', done_at = now(), done_by = ${by}
           where id = ${step} returning id`;
    expect(await trial(engineer, [done(stepA(1), ENGINEER)])).toBe(1);
    expect(await trial(engineer, [done(stepA(1), ENGINEER), done(stepA2(1), ENGINEER)])).toBe(1);
    for (const refused of [
      // For someone else.
      [done(stepA(1), MANAGER)],
      // Out of order.
      [done(stepA2(1), ENGINEER)],
      // Skipped.
      [
        sql`update project_milestones set state = 'skipped', skip_reason = 'projects suite'
             where id = ${stepA(1)}`,
      ],
      // Reopened.
      [
        done(stepA(1), ENGINEER),
        sql`update project_milestones set state = 'open', done_at = null, done_by = null
             where id = ${stepA(1)}`,
      ],
    ]) {
      expect(codeOf(await trial(engineer, refused))).toBe('42501');
    }
    // A project on hold takes no step from the engineer: the manager holds it, then the same
    // transaction acts as the engineer.
    const manager = actingAs('project_manager', 1, MANAGER);
    const held = await trial(manager, [
      sql`update projects set state = 'on_hold', hold_reason = 'projects suite' where id = ${projectA(1)}`,
      sql`select set_config('app.user_id', ${ENGINEER}, true),
                 set_config('app.permissions', 'projects.read:own,projects.write:own', true)`,
      done(stepA(1), ENGINEER),
    ]);
    expect(codeOf(held)).toBe('42501');
  });

  it('only a holder of projects.write for the company names the owner or changes the people', async () => {
    const engineer = actingAs('field_engineer', 1);
    const naming = await attempt(
      engineer,
      sql`update projects set owner_id = ${ENGINEER} where id = ${projectA(1)} returning id`,
    );
    expect(codeOf(naming)).toBe('42501');
    expect(
      causeOf(
        await attempt(
          engineer,
          sql`insert into project_assignments (id, entity_id, project_id, person_id, created_by)
              values (${newId()}, 1, ${projectA(1)}, ${CONVERTER}, ${ENGINEER})`,
        ),
      ),
    ).toContain('row-level security');
    const manager = actingAs('project_manager', 1, MANAGER);
    const extra = id(0x0701);
    expect(
      await attempt(
        manager,
        sql`insert into project_assignments (id, entity_id, project_id, person_id, created_by)
            values (${extra}, 1, ${projectA(1)}, ${CONVERTER}, ${MANAGER}) returning id`,
      ),
    ).toBe(1);
    // A person on a project of another company is refused: the project is not in the request.
    expect(
      causeOf(
        await attempt(
          manager,
          sql`insert into project_assignments (id, entity_id, project_id, person_id, created_by)
              values (${newId()}, 1, ${projectA(2)}, ${CONVERTER}, ${MANAGER})`,
        ),
      ),
    ).toMatch(/row-level security|foreign key/);
    expect(
      await attempt(manager, sql`delete from project_assignments where id = ${extra} returning id`),
    ).toBe(1);
    expect(
      await attempt(
        manager,
        sql`update projects set owner_id = ${MANAGER} where id = ${projectA(1)} returning id`,
      ),
    ).toBe(1);
  });

  it('only the Executive publishes a checklist, and a published one never changes', async () => {
    const publish = (who: Principal) =>
      attempt(
        who,
        sql`insert into project_flow_templates (id, entity_id, segment, version, steps_json, published_by)
            values (${newId()}, 1, 'residential_rooftop', 8000 + floor(random() * 900)::int,
                    '[{"key": "survey", "title": "projects suite step", "requires": []}]'::jsonb, ${who.id})
            returning id`,
      );
    expect(causeOf(await publish(principalFor('general_manager', [1], { id: MANAGER })))).toContain(
      'row-level security',
    );
    const executive = principalFor('executive', [1], { id: MANAGER });
    const published = await publish(executive);
    expect(published).toBe(1);
    for (const statement of [
      sql`update project_flow_templates set version = 9999 where id = ${templateOf(1)}`,
      sql`delete from project_flow_templates where id = ${templateOf(1)}`,
    ]) {
      expect(causeOf(await attempt(executive, statement))).toContain('permission denied');
    }
    // Remove the version this test published, so a later run starts from the fixture alone.
    await asMigrator((m) =>
      m.begin(async (tx) => {
        await tx`alter table project_flow_templates disable trigger project_flow_templates_append_only`;
        await tx`delete from project_flow_templates where entity_id = 1 and segment = 'residential_rooftop'
                   and version between 8000 and 8999`;
        await tx`alter table project_flow_templates enable trigger project_flow_templates_append_only`;
      }),
    );
  });
});

describe('the definers that make a project (ADR 0020)', () => {
  const facts = (who: Principal, order: string) =>
    attempt(who, sql`select * from app.project_order_facts(1::smallint, ${order}::uuid)`);

  it('read an order only for the platform drafting or a holder of projects.write for the company', async () => {
    const { dealer } = await ordersOf(1);
    expect(await facts(principalFor('system:workers', [1]), dealer)).toBe(1);
    expect(await facts(actingAs('project_manager', 1, MANAGER), dealer)).toBe(1);
    for (const role of [
      'field_engineer',
      'tele_caller_lc',
      'accounts',
      'agent:orchestrator',
    ] as const) {
      expect({ role, code: codeOf(await facts(actingAs(role, 1), dealer)) }).toEqual({
        role,
        code: '42501',
      });
    }
    // The platform acting in company 2 reads no order of company 1.
    expect(codeOf(await facts(principalFor('system:workers', [2]), dealer))).toBe('42501');
  });

  it('make a project only for the platform drafting or a person with projects.write for the company, never an agent', async () => {
    const { dealer } = await ordersOf(1);
    const make = (who: Principal) =>
      attempt(
        who,
        sql`select * from app.create_project(${newId()}::uuid, 1::smallint, ${dealer}::uuid, 'X', '2098-99',
                                             'farmer_pumps', 'none', null, '[]'::jsonb, true)`,
      );
    for (const role of [
      'field_engineer',
      'tele_caller_lc',
      'accounts',
      'agent:orchestrator',
    ] as const) {
      expect({ role, code: codeOf(await make(actingAs(role, 1))) }).toEqual({
        role,
        code: '42501',
      });
    }
  });

  it('keep projects.draft for the platform alone', async () => {
    const [row] = await withoutContext<{
      listed: boolean;
      staff: boolean;
      agent: boolean;
      system: boolean;
    }>(sql`
      select 'projects.draft' = any (app.platform_only_permissions()) as listed,
             app.role_may_hold('project_manager', 'projects.draft') as staff,
             app.role_may_hold('agent:orchestrator', 'projects.draft') as agent,
             app.role_may_hold('system:workers', 'projects.draft') as system
    `);
    expect(row).toEqual({ listed: true, staff: false, agent: false, system: true });
  });

  it('answer the mandatory papers of a project’s step not yet filed (J3), for a caller who reads the project', async () => {
    // A requirement of the standard flow's install step, which the seed leaves without one, and
    // one paper filed for project A only: project C, of the same customer, still lacks it.
    await asMigrator((m) =>
      m.begin(async (tx) => {
        await tx`insert into document_requirements (id, entity_id, flow, step_key, requirement_key, mandatory,
                   accepted_kinds, position)
          values (${requirement}, 1, 'standard', 'install', 'agreement', true, array['agreement'], 1)`;
        await tx`insert into files (id, entity_id, purpose, bucket, key, name, content_type, size, sha256, status,
                   account_id, created_by)
          select ${paperFile}, 1, 'customer_document', 'projects', ${`projects/${paperFile}`}, 'projects suite paper',
                 'image/png', 1, ${'f'.repeat(64)}, 'ready', p.account_id, ${MANAGER}
            from projects p where p.id = ${projectA(1)}`;
      }),
    );
    const missing = (who: Principal, project: string) =>
      withRequestContext(who, {}, async ({ tx }) =>
        (
          (await tx.execute(
            sql`select k from app.project_missing_documents(${project}::uuid, 'install') as k`,
          )) as unknown as { k: string }[]
        ).map((r) => r.k),
      );
    const manager = actingAs('project_manager', 1, MANAGER);
    const engineer = actingAs('field_engineer', 1);
    expect(await missing(manager, projectA(1))).toEqual(['agreement']);
    expect(await missing(engineer, projectA(1))).toEqual(['agreement']);
    expect(await missing(manager, projectC(1))).toEqual(['agreement']);
    await asMigrator(
      (
        m,
      ) => m`insert into documents (id, entity_id, account_id, project_id, requirement_key, kind, file_id,
                 sensitive, filed_by_kind, filed_by)
        select ${paper}, 1, p.account_id, p.id, 'agreement', 'agreement', ${paperFile}, false, 'person', ${MANAGER}
          from projects p where p.id = ${projectA(1)}`,
    );
    expect(await missing(manager, projectA(1))).toEqual([]);
    expect(await missing(engineer, projectA(1))).toEqual([]);
    expect(await missing(manager, projectC(1))).toEqual(['agreement']);
    // A step with no requirement in the company asks for nothing.
    expect(
      await withRequestContext(
        manager,
        {},
        async ({ tx }) =>
          (
            (await tx.execute(
              sql`select k from app.project_missing_documents(${projectA(1)}::uuid, 'handover') as k`,
            )) as unknown as unknown[]
          ).length,
      ),
    ).toBe(0);
    // The engineer is on no project C, and nobody asks of another company's project.
    expect(
      codeOf(
        await attempt(
          engineer,
          sql`select * from app.project_missing_documents(${projectC(1)}::uuid, 'install')`,
        ),
      ),
    ).toBe('42501');
    expect(
      codeOf(
        await attempt(
          actingAs('project_manager', 2, MANAGER),
          sql`select * from app.project_missing_documents(${projectA(1)}::uuid, 'install')`,
        ),
      ),
    ).toBe('42501');
  });
});

describe('the set reads of the project lists: missing papers and goods of many projects', () => {
  const EVERY_ROLE = ROLE_KEYS.filter((r) => !r.includes(':'));
  const uuids = (projects: string[]) => sql`${`{${projects.join(',')}}`}::uuid[]`;
  const every = ALL_ENTITY_IDS.flatMap((e) => [projectA(e), projectB(e), projectC(e)]);
  /** The projects of the suite the caller reads, under the policies. */
  const readable = (who: Principal) =>
    withRequestContext(who, {}, async ({ tx }) =>
      (
        (await tx.execute(
          sql`select id::text as id from projects where id = any(${uuids(every)}) order by id`,
        )) as unknown as { id: string }[]
      ).map((r) => r.id),
    );

  it('goods: one word for each project the caller reads, and no row for any other', async () => {
    let answered = 0;
    for (const role of EVERY_ROLE) {
      for (const e of [1, 3]) {
        for (const who of [actingAs(role, e), actingAs(role, e, CONVERTER)]) {
          const call = sql`select project_id::text as id, goods from app.projects_goods(${uuids(every)}) order by 1`;
          if (!hasGrant(who.permissions, 'projects.read', 'own')) {
            expect(codeOf(await attempt(who, call)), role).toBe('42501');
            continue;
          }
          const rows = await withRequestContext(
            who,
            {},
            async ({ tx }) =>
              (await tx.execute(call)) as unknown as { id: string; goods: string }[],
          );
          expect(
            rows.map((r) => r.id),
            `${role} in ${String(e)}`,
          ).toEqual(await readable(who));
          expect(rows.every((r) => ['waiting', 'on_the_way', 'arrived'].includes(r.goods))).toBe(
            true,
          );
          answered += rows.length;
        }
      }
    }
    expect(answered).toBeGreaterThan(0);
  });

  it('goods: waiting until a dispatch leaves, on the way, arrived once every one is delivered', async () => {
    const manager = actingAs('project_manager', 1, MANAGER);
    const goodsAfter = async (states: string[], order = 'dispatched') => {
      try {
        await asMigrator((m) =>
          m.begin(async (tx) => {
            await tx`set local session_replication_role = replica`;
            await tx`update sales_orders set state = ${order}, cancel_reason = null where id = ${cancelledOrder(1)}`;
            const [from] = await tx<{ id: string }[]>`
              select id from dispatches where entity_id = 1 and kind = 'delivery'
                 and sales_order_id is not null order by id limit 1`;
            if (!from) throw new Error('no fixture dispatch');
            for (const [n, state] of states.entries()) {
              await tx`insert into dispatches
                select (jsonb_populate_record(d, jsonb_build_object(
                  'id', ${qid(0x0500 | n)}::text, 'state', ${state}::text,
                  'sales_order_id', ${cancelledOrder(1)}::text,
                  'dispatch_no', ${990_000 + n}::int,
                  'cancel_reason', case when ${state} = 'cancelled' then 'projects suite' end,
                  'departed_at', case when ${state} in ('in_transit', 'delivered') then now() end,
                  'delivered_at', case when ${state} = 'delivered' then now() end,
                  'arrival_photo_file_id', case when ${state} = 'delivered' then ${paperFile}::text end,
                  'consignment_value', case when ${state} <> 'cancelled' then 1 end))).*
                  from dispatches d where d.id = ${from.id}`;
            }
          }),
        );
        const [row] = await withRequestContext(
          manager,
          {},
          async ({ tx }) =>
            (await tx.execute(
              sql`select goods from app.projects_goods(${uuids([projectC(1)])})`,
            )) as unknown as { goods: string }[],
        );
        return row?.goods;
      } finally {
        await asMigrator((m) =>
          m.begin(async (tx) => {
            await tx`set local session_replication_role = replica`;
            await tx`delete from dispatches where id::text like ${qlike}`;
            await tx`update sales_orders set state = 'cancelled', cancel_reason = 'projects suite' where id = ${cancelledOrder(1)}`;
          }),
        );
      }
    };
    expect(await goodsAfter([])).toBe('waiting');
    expect(await goodsAfter(['cancelled'])).toBe('waiting');
    expect(await goodsAfter(['delivered', 'ready'])).toBe('waiting');
    expect(await goodsAfter(['delivered', 'in_transit'])).toBe('on_the_way');
    expect(await goodsAfter(['delivered', 'cancelled'])).toBe('arrived');
    // Lines are still to be sent, though every dispatch made so far is delivered; and after the
    // customer sent everything back.
    expect(await goodsAfter(['delivered'], 'partially_dispatched')).toBe('waiting');
    expect(await goodsAfter(['delivered', 'in_transit'], 'partially_dispatched')).toBe(
      'on_the_way',
    );
    expect(await goodsAfter(['delivered'], 'confirmed')).toBe('waiting');
    expect(await goodsAfter(['delivered'], 'invoiced')).toBe('arrived');
  });

  it('who changed a project: for whoever writes it, the last person of each field, no more', async () => {
    const asked = (
      who: Principal,
      { project = projectA(1), what = 'people', fields = 'ownerId,assigneeIds' } = {},
    ) =>
      withRequestContext(who, {}, async ({ tx }) =>
        (
          (await tx.execute(sql`select person::text as id from app.project_changed_by(
            ${project}::uuid, ${what}, ${`{${fields}}`}::text[]) as c(person) order by 1`)) as unknown as {
            id: string;
          }[]
        ).map((r) => r.id),
      );
    const rows: [string, string, unknown, unknown, string, string][] = [
      // The older change of the owner is not the last one; a hold is no change of people.
      [CONVERTER, 'ok', { ownerId: null }, { ownerId: MANAGER }, '3 days', 'project'],
      [
        MANAGER,
        'ok',
        { ownerId: MANAGER, assigneeIds: [] },
        { ownerId: null, assigneeIds: [] },
        '2 days',
        'project',
      ],
      [CONVERTER, 'ok', { state: 'active' }, { state: 'on_hold' }, '1 day', 'project'],
      [CONVERTER, 'ok', null, { ownerId: MANAGER }, '1 hour', 'project'],
      [CONVERTER, 'denied', { ownerId: null }, { ownerId: MANAGER }, '1 hour', 'project'],
      [CONVERTER, 'ok', { assigneeIds: [] }, { assigneeIds: [MANAGER] }, '40 days', 'project'],
      [CONVERTER, 'ok', { ownerId: null }, { ownerId: MANAGER }, '1 minute', 'quote'],
    ];
    try {
      await asMigrator((m) =>
        m.begin(async (tx) => {
          await tx`set local session_replication_role = replica`;
          for (const [n, [by, outcome, before, after, ago, type]] of rows.entries()) {
            await tx`insert into audit_logs (id, entity_id, actor_principal_id, actor_kind, command,
                       aggregate_type, aggregate_id, outcome, before_json, after_json, created_at)
              values (${qid(0x0700 | n)}, 1, ${by}, 'user', 'projects.project.assign', ${type},
                      ${projectA(1)}, ${outcome}, ${JSON.stringify(before)}::text::jsonb,
                      ${JSON.stringify(after)}::text::jsonb, now() - ${ago}::interval)`;
          }
        }),
      );
      const manager = actingAs('project_manager', 1, MANAGER);
      expect(await asked(manager)).toEqual([MANAGER]);
      expect(await asked(manager, { fields: 'assigneeIds' })).toEqual([]);
      // Only the fields of the two forms, only the project's own rows, only a project they write.
      expect(await asked(manager, { fields: 'state' })).toEqual([]);
      expect(await asked(manager, { project: projectB(1) })).toEqual([]);
      expect(await asked(manager, { what: 'details' })).toEqual([]);
      expect(await asked(actingAs('project_manager', 2, MANAGER))).toEqual([]);
      const refused = await attempt(
        manager,
        sql`select * from app.project_changed_by(${projectA(1)}::uuid, 'money', '{ownerId}')`,
      );
      expect(codeOf(refused)).toBe('22023');
      for (const role of ['accounts', 'tele_caller_cc', 'system:workers'] as const) {
        await expect(asked(actingAs(role, 1)), role).rejects.toThrow();
      }
    } finally {
      await asMigrator((m) =>
        m.begin(async (tx) => {
          await tx`set local session_replication_role = replica`;
          await tx`delete from audit_logs where id::text like ${qlike}`;
        }),
      );
    }
  });

  it('papers: what app.project_missing_documents() answers for the current step of each', async () => {
    // Both steps of company 1 ask for a paper; nothing is filed for project C's step.
    const asked = [id(0x0911), id(0x0912)];
    await asMigrator((m) =>
      m.begin(async (tx) => {
        await tx`insert into document_requirements (id, entity_id, flow, step_key, requirement_key, mandatory,
                   accepted_kinds, position) values
          (${asked[0] ?? ''}, 1, 'standard', 'survey', 'property_papers', true, array['property_papers'], 9),
          (${asked[1] ?? ''}, 1, 'standard', 'survey', 'bank_proof', false, array['bank_proof'], 10)
          on conflict do nothing`;
        // The survey of project C has its site photo: it counts as filed, in both readings.
        await tx`set local session_replication_role = replica`;
        await tx`insert into survey_photos (id, entity_id, survey_id, project_id, file_id, requirement_code, added_by)
          values (${qid(0x0600)}, 1, ${qid(0x0601)}, ${projectC(1)}, ${paperFile}, 'site_photos', ${MANAGER})
          on conflict do nothing`;
      }),
    );
    let compared = 0;
    const photoless = new Set<string>();
    for (const role of EVERY_ROLE) {
      for (const who of [actingAs(role, 1), actingAs(role, 2), actingAs(role, 1, CONVERTER)]) {
        const call = sql`select project_id::text as id, step_key, missing
          from app.projects_missing_documents(${uuids(every)}) order by 1`;
        if (!hasGrant(who.permissions, 'projects.read', 'own')) {
          expect(codeOf(await attempt(who, call)), role).toBe('42501');
          continue;
        }
        const [rows, oneByOne] = await withRequestContext(who, {}, async ({ tx }) => {
          const all = (await tx.execute(call)) as unknown as {
            id: string;
            step_key: string;
            missing: string[];
          }[];
          const each = (await tx.execute(sql`
            select p.id::text as id, h.key as step_key,
                   array(select k from app.project_missing_documents(p.id, h.key) k) as missing
              from projects p
              join lateral (select m.key from project_milestones m
                             where m.project_id = p.id and m.state = 'open'
                             order by m.position limit 1) h on true
             where p.id = any(${uuids(every)}) and p.flow = 'standard'
             order by 1`)) as unknown as typeof all;
          return [all, each.filter((r) => r.missing.length > 0)];
        });
        expect(rows, role).toEqual(oneByOne);
        compared += rows.length;
        for (const r of rows) if (r.missing.includes('site_photos')) photoless.add(r.id);
      }
    }
    await asMigrator((m) =>
      m.begin(async (tx) => {
        await tx`set local session_replication_role = replica`;
        await tx`delete from survey_photos where id = ${qid(0x0600)}`;
      }),
    );
    expect(compared).toBeGreaterThan(0);
    expect(photoless.has(projectA(1)) || photoless.has(projectB(1))).toBe(true);
    expect(photoless.has(projectC(1))).toBe(false);
  });

  it('are for the request roles alone, with an empty search path, and answer the reader pool', async () => {
    for (const signature of [
      'app.projects_goods(uuid[])',
      'app.projects_missing_documents(uuid[])',
    ]) {
      const [row] = await withoutContext(sql`
        select has_function_privilege('app_user', ${signature}, 'execute') as app,
               has_function_privilege('app_reader', ${signature}, 'execute') as reader,
               has_function_privilege('auth_service', ${signature}, 'execute') as auth,
               has_function_privilege('outbox_publisher', ${signature}, 'execute') as outbox,
               has_function_privilege('readonly_reporter', ${signature}, 'execute') as reporter,
               has_function_privilege('public', ${signature}, 'execute') as pub,
               p.prosecdef as definer, p.proconfig as config
          from pg_proc p where p.oid = ${signature}::regprocedure`);
      expect(row).toMatchObject({
        app: true,
        reader: true,
        auth: false,
        outbox: false,
        reporter: false,
        pub: false,
        definer: true,
      });
      expect(row?.config).toContain('search_path=""');
    }
    for (const call of [
      sql`select * from app.projects_goods(${uuids(every)})`,
      sql`select * from app.projects_missing_documents(${uuids(every)})`,
    ]) {
      await expect(withoutContext(call)).rejects.toThrow();
      const fromReader = await withRequestContext(
        actingAs('general_manager', 1),
        {},
        async ({ tx }) => ((await tx.execute(call)) as unknown as unknown[]).length,
        { reader: true },
      );
      expect(fromReader).toBe(await attempt(actingAs('general_manager', 1), call));
    }
  });
});

describe('the project of a cancelled order: the platform alone closes it (J1 review 2)', () => {
  const find = (who: Principal, order: string) =>
    attempt(who, sql`select * from app.order_cancelled_project(1::smallint, ${order}::uuid)`);
  const cancel = (who: Principal) =>
    trial(who, [
      sql`select 1 where app.cancel_order_project(1::smallint, ${projectC(1)}::uuid, 'order_cancelled', now())`,
    ]);
  const people = (who: Principal) =>
    attempt(who, sql`select * from app.notice_project_people(1::smallint, ${projectC(1)}::uuid)`);

  it('finds and cancels it for the platform, a project with no step done and a cancelled order only', async () => {
    const workers = principalFor('system:workers', [1], { id: SYSTEM_WORKERS_PRINCIPAL_ID });
    const [found] = await withRequestContext(
      workers,
      {},
      async ({ tx }) =>
        (await tx.execute(
          sql`select project_id::text as project_id, state, flow, steps_done
                from app.order_cancelled_project(1::smallint, ${cancelledOrder(1)}::uuid)`,
        )) as unknown as unknown[],
    );
    expect(found).toEqual({
      project_id: projectC(1),
      state: 'active',
      flow: 'standard',
      steps_done: 0,
    });
    const { dealer } = await ordersOf(1);
    expect(await find(workers, dealer)).toBe(0);
    expect(await cancel(workers)).toBe(1);
    // Not a project whose order stands (a step done is the domain suite's case).
    expect(
      await trial(workers, [
        sql`select 1 where app.cancel_order_project(1::smallint, ${projectA(1)}::uuid, 'order_cancelled', now())`,
      ]),
    ).toBe(0);
  });

  it('is refused to every person and agent, and to the platform of another company', async () => {
    for (const role of [
      'project_manager',
      'executive',
      'field_engineer',
      'agent:orchestrator',
    ] as const) {
      const who = actingAs(role, 1, MANAGER);
      expect({ role, find: codeOf(await find(who, cancelledOrder(1))) }).toEqual({
        role,
        find: '42501',
      });
      expect({ role, cancel: codeOf(await cancel(who)) }).toEqual({ role, cancel: '42501' });
      expect({ role, people: codeOf(await people(who)) }).toEqual({ role, people: '42501' });
    }
    const elsewhere = principalFor('system:workers', [2]);
    expect(codeOf(await find(elsewhere, cancelledOrder(1)))).toBe('42501');
    expect(codeOf(await cancel(elsewhere))).toBe('42501');
    expect(typeof (await people(principalFor('system:workers', [1])))).toBe('number');
  });
});

describe('app.status_summary() adds the customer’s own projects with their current step (WA-03)', () => {
  it('lists the chat’s customer’s projects not cancelled, with the first open step, in the chat’s company only', async () => {
    const threads = await asMigrator(
      (m) =>
        m<{ id: string }[]>`
        select t.id::text as id from whatsapp_threads t
          join projects p on p.account_id = t.account_id and p.entity_id = t.entity_id
         where t.entity_id = 1 and p.id = ${projectA(1)}`,
    );
    const thread = threads[0]?.id;
    if (thread === undefined) throw new Error('no fixture chat');
    const workers = principalFor('system:workers', [1]);
    const lines = await withRequestContext(
      workers,
      {},
      async ({ tx }) =>
        (await tx.execute(
          sql`select kind, ref, state, step_key, step_title from app.status_summary(${thread}::uuid)
             where kind = 'project'`,
        )) as unknown as { ref: string; state: string; step_key: string | null }[],
    );
    const mine = lines.filter((l) => l.ref.startsWith('PS1/'));
    // Project A is active at its survey step; project B is cancelled and project C's order is
    // cancelled (J1 review 2), so both are left out.
    expect(mine).toEqual([
      {
        kind: 'project',
        ref: 'PS1/PRJ/2098-99/0001',
        state: 'active',
        step_key: 'survey',
        step_title: 'projects suite step',
      },
    ]);
    expect(
      await withRequestContext(
        principalFor('system:workers', [2]),
        {},
        async ({ tx }) =>
          (await tx.execute(
            sql`select * from app.status_summary(${thread}::uuid)`,
          )) as unknown as unknown[],
      ),
    ).toEqual([]);
    expect(
      codeOf(
        await attempt(
          actingAs('project_manager', 1, MANAGER),
          sql`select * from app.status_summary(${thread}::uuid)`,
        ),
      ),
    ).toBe('42501');
  });
});
