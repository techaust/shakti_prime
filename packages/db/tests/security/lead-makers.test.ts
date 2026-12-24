import { readdirSync, readFileSync, statSync } from 'node:fs';
import { dirname, join, relative, sep } from 'node:path';
import { fileURLToPath } from 'node:url';
import type postgres from 'postgres';
import { afterAll, describe, expect, it, vi } from 'vitest';
import { LEAD_INSERT_ROLES, LEAD_MAKERS } from '../../src/testing/lead-makers';
import { asMigrator, closeDb } from '../../src/testing/index';

/**
 * The list of every way a lead is made, held against the database's catalogue and the source
 * (docs/runs/phase7/fu-lead-asker.md, point 3): a way that is not in the list fails, and so does
 * one that says nothing of the person who asked.
 */

afterAll(closeDb);
// Every function's text and every source file is read.
vi.setConfig({ testTimeout: 60_000 });

const LIST = 'packages/db/src/testing/lead-makers.ts';
const listed = (kind: 'source' | 'function') =>
  LEAD_MAKERS.filter((m) => m.kind === kind).map((m) => m.where);

type Sql = postgres.Sql | postgres.TransactionSql;

/** A statement that writes rows into the leads, with what stands between the table and its values. */
const SQL_INSERT =
  /\b(?:insert|merge)\s+into\s+(?:only\s+)?(?:"?public"?\s*\.\s*)?"?opportunities"?(?![\w"])([^;]*)/gi;

const withoutComments = (text: string) =>
  text.replace(/\/\*[\s\S]*?\*\//g, ' ').replace(/--[^\n]*/g, ' ');

/** What the functions of the database do that the list does not say. */
async function functionProblems(sql: Sql): Promise<string[]> {
  const functions = await sql<{ name: string; body: string }[]>`
    select n.nspname || '.' || p.proname as name, pg_get_functiondef(p.oid) as body
      from pg_proc p join pg_namespace n on n.oid = p.pronamespace
     where p.prokind in ('f', 'p') and n.nspname not in ('pg_catalog', 'information_schema')
     order by 1`;
  const known = listed('function');
  const out: string[] = [];
  const seen = new Set<string>();
  for (const f of functions) {
    const body = withoutComments(f.body);
    const inserts = [...body.matchAll(SQL_INSERT)].map((m) => m[1] ?? '');
    // A statement put together as text could write any table: one near the leads is looked at.
    const built =
      /\bopportunities\b/i.test(body) && /\bexecute\s+(?!function|procedure)/i.test(body);
    if (inserts.length === 0 && !built) continue;
    seen.add(f.name);
    if (!known.includes(f.name)) {
      out.push(
        `${f.name}: ${inserts.length > 0 ? 'makes a lead' : 'builds SQL near the leads'} and is not in the list`,
      );
    }
    for (const insert of inserts) {
      if (!/\bcontact_id\b/.test(insert.slice(0, insert.indexOf(')')))) {
        out.push(`${f.name}: makes a lead without its person`);
      }
    }
  }
  for (const name of known) if (!seen.has(name)) out.push(`${name}: in the list and makes no lead`);
  return out;
}

/** The roles, beside the owners of everything, that may put a row into the leads or what shows them. */
async function insertingRoles(sql: Sql): Promise<string[]> {
  const rows = await sql<{ role: string }[]>`
    select distinct r.rolname::text as role
      from pg_roles r
      join pg_class c on c.relnamespace = 'public'::regnamespace and c.relkind in ('r', 'p', 'v')
       and (c.oid = 'public.opportunities'::regclass
            or exists (select 1 from pg_rewrite w join pg_depend d on d.objid = w.oid
                        where w.ev_class = c.oid and c.relkind = 'v'
                          and d.classid = 'pg_rewrite'::regclass
                          and d.refobjid = 'public.opportunities'::regclass))
     where not r.rolsuper and not r.rolbypassrls and r.rolname not like 'pg\\_%'
       and has_any_column_privilege(r.oid, c.oid, 'insert')
     order by 1`;
  return rows.map((r) => r.role);
}

const root = join(dirname(fileURLToPath(import.meta.url)), '..', '..', '..', '..');

function filesUnder(folder: string): string[] {
  return readdirSync(folder).flatMap((name) => {
    if (name === 'node_modules' || name.startsWith('.')) return [];
    const path = join(folder, name);
    if (statSync(path).isDirectory()) return filesUnder(path);
    return /\.(?:ts|tsx|mts|js|mjs|sql)$/.test(name) && !/\.test\.tsx?$/.test(name) ? [path] : [];
  });
}

/** The source that runs: every workspace's `src` and the seeds, without the fixtures of the suites. */
function sources(): Map<string, string> {
  const folders = ['packages', 'apps'].flatMap((group) =>
    readdirSync(join(root, group)).map((workspace) => join(root, group, workspace, 'src')),
  );
  folders.push(join(root, 'packages', 'db', 'seeds'));
  const out = new Map<string, string>();
  for (const folder of folders) {
    if (!statSync(folder, { throwIfNoEntry: false })?.isDirectory()) continue;
    for (const path of filesUnder(folder)) {
      const name = relative(root, path).split(sep).join('/');
      if (name.startsWith('packages/db/src/testing/')) continue;
      out.set(name, readFileSync(path, 'utf8'));
    }
  }
  return out;
}

/** The table as a member of whatever holds the schema: `schema.opportunities`, `schema['opportunities']`. */
const BY_NAME = `[\\w.]+(?:\\s*\\.\\s*opportunities\\b|\\[\\s*['"\`]opportunities['"\`]\\s*\\])`;

/** What the source does that the list does not say. */
function sourceProblems(files: ReadonlyMap<string, string>): string[] {
  const known = listed('source');
  const out: string[] = [];
  const seen = new Set<string>();
  for (const [name, text] of files) {
    // The table by its name, and by the short names the file gives it.
    const names = ['\\bopportunities'];
    for (const m of text.matchAll(new RegExp(`\\bconst (\\w+) = ${BY_NAME}`, 'g')))
      names.push(m[1] ?? '');
    for (const m of text.matchAll(/\bopportunities(?: as|:) (\w+)/g)) names.push(m[1] ?? '');
    const table = [BY_NAME, ...names].join('|');
    const inserts = [
      ...text.matchAll(new RegExp(`\\.insert\\(\\s*(?:${table})\\s*\\)([^;]*)`, 'g')),
      ...text.matchAll(new RegExp(`\\binto\\s+\\$\\{\\s*(?:${table})\\s*\\}([^;]*)`, 'g')),
      ...text.matchAll(SQL_INSERT),
    ].map((m) => m[1] ?? '');
    if (inserts.length === 0) continue;
    seen.add(name);
    if (!known.includes(name)) out.push(`${name}: makes a lead and is not in the list`);
    for (const insert of inserts) {
      if (!/\b(?:contactId|contact_id)\b/.test(insert)) {
        out.push(`${name}: makes a lead without its person`);
      }
    }
  }
  for (const name of known) if (!seen.has(name)) out.push(`${name}: in the list and makes no lead`);
  return out;
}

/** What is found once these statements have run, all of it taken back. */
async function after<T>(statements: string, look: (sql: Sql) => Promise<T>): Promise<T> {
  const back = new Error('taken back');
  let found: T | undefined;
  await asMigrator((m) =>
    m
      .begin(async (tx) => {
        await tx.unsafe(statements);
        found = await look(tx);
        throw back;
      })
      .catch((e: unknown) => {
        if (e !== back) throw e;
      }),
  );
  return found as T;
}

describe('the ways a lead is made', () => {
  it('in the database are those of the list, and each names the person', async () => {
    expect(await asMigrator(functionProblems), `see ${LIST}`).toEqual([]);
  });

  it('in the source are those of the list, and each names the person', () => {
    const files = sources();
    expect(files.size).toBeGreaterThan(500);
    expect(sourceProblems(files), `see ${LIST}`).toEqual([]);
  });

  it('go past no other role: only app_user may write the row itself', async () => {
    expect(await asMigrator(insertingRoles)).toEqual([...LEAD_INSERT_ROLES]);
  });
});

describe('a fourth way', () => {
  const body = (statement: string) => `
    create function app.fourth_way() returns void language plpgsql as $f$
    begin
      ${statement}
    end
    $f$;`;
  const NEW = 'app.fourth_way';

  it('in the database is found, however it is written', async () => {
    const cases: [string, string[]][] = [
      [
        'insert into public.opportunities (id, contact_id) values (null, null);',
        [`${NEW}: makes a lead and is not in the list`],
      ],
      [
        'INSERT INTO opportunities AS o (id, entity_id)\n select null, 1;',
        [`${NEW}: makes a lead and is not in the list`, `${NEW}: makes a lead without its person`],
      ],
      [
        "execute 'insert into ' || 'opportunities' || ' default values';",
        [`${NEW}: builds SQL near the leads and is not in the list`],
      ],
      // Neither a word in a comment nor a table of a like name is one.
      [
        '-- insert into opportunities (id)\n insert into public.opportunity_tags default values;',
        [],
      ],
    ];
    const before = await asMigrator(functionProblems);
    for (const [statement, expected] of cases) {
      const found = await after(body(statement), functionProblems);
      expect(
        found.filter((p) => !before.includes(p)),
        statement,
      ).toEqual(expected);
    }
  });

  it('in the source is found, by the table or a short name for it', () => {
    const at = 'packages/domain/src/commands/crm/fourth-way.ts';
    const found = (text: string) =>
      sourceProblems(new Map([[at, text]])).filter((p) => p.startsWith(at));
    const both = [
      `${at}: makes a lead and is not in the list`,
      `${at}: makes a lead without its person`,
    ];
    expect(found('await tx.insert(schema.opportunities).values({ id });')).toEqual(both);
    expect(
      found('const o = schema.opportunities;\nawait tx\n  .insert(o)\n  .values({ id });'),
    ).toEqual(both);
    expect(
      found('const { opportunities: leads } = schema;\ntx.insert(leads).values(rows);'),
    ).toEqual(both);
    expect(found('await tx.execute(sql`insert into opportunities (id) values (1)`);')).toEqual(
      both,
    );
    expect(found('await tx.execute(sql`insert into ${schema.opportunities} values (1)`);')).toEqual(
      both,
    );
    for (const table of [
      "schema['opportunities']",
      'db.schema["opportunities"]',
      'schema\n  .opportunities',
    ]) {
      expect(found(`await tx.insert(${table}).values({ id });`), table).toEqual(both);
      expect(found(`const o = ${table};\nawait tx.insert(o).values({ id });`), table).toEqual(both);
    }
    expect(found('await tx.insert(schema.opportunityTags).values({ id });')).toEqual([]);
  });

  it('through another role, or a view over the leads, is found', async () => {
    for (const grant of [
      'grant insert on opportunities to readonly_reporter;',
      'grant insert (id) on opportunities to readonly_reporter;',
      'create view public.leads_too as select * from opportunities; grant insert on public.leads_too to readonly_reporter;',
    ]) {
      expect(await after(grant, insertingRoles), grant).toContain('readonly_reporter');
    }
  });
});
