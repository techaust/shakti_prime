// The bench of the clean start's tests: a database of its own on this machine's Postgres, two login
// roles of its own, a stand-in for the site on 127.0.0.1, a folder with a copy, a stand-in for
// `pg_restore`, a terminal that answers by itself, and a stand-in for the part that empties, which
// works on this database only. Nothing here reaches another machine. `cleanStartTools()` builds the
// tools from plain values, so the child process that is killed in the middle builds the same ones.
import { createHash, randomBytes, randomUUID } from 'node:crypto';
import {
  chmodSync,
  mkdirSync,
  mkdtempSync,
  readdirSync,
  rmSync,
  unlinkSync,
  writeFileSync,
} from 'node:fs';
import { createServer } from 'node:http';
import type { AddressInfo } from 'node:net';
import { tmpdir } from 'node:os';
import { dirname, join } from 'node:path';
import postgres from 'postgres';
import { APP_SCHEMAS } from '../../../src/app-schemas';
import { keptKey } from '../../../src/clean-start/copy';
import { folderCopies } from '../../../src/clean-start/copy-store';
import { folderFiles } from '../../../src/clean-start/files-store';
import type { CleanStartTools } from '../../../src/clean-start/run';
import { migrationHashes } from '../../../src/clean-start/known';
import { PRE_LAUNCH_MARK } from '../../../src/database-marks';
import { requireEnv } from '../../../src/env';
import { assertLocalDatabase } from '../../../src/testing/local-database';

const PREFIX = 'clean_start_';
const RECORD_TABLES = ['accounts', 'opportunities', 'sales_orders', 'payments', 'files', 'users'];

/** The few tables the refusals read, with the columns they read, as the app's schema names them. */
const TABLES = `
  create table public.principals (id uuid primary key, display_name text not null);
  create table public.entities (id int primary key, name text not null default 'a company',
    created_at timestamptz not null default now());
  create table public.feature_flags (key text not null, entity_id int, enabled boolean not null);
  ${RECORD_TABLES.map(
    (t) => `create table public.${t} (id uuid primary key default gen_random_uuid(),
      created_at timestamptz not null default now(), created_by uuid);`,
  ).join('\n')}
  create table public.stock_movements (id int primary key, qty numeric(12,2), "to" text);
  create table public.audit_logs (id uuid default gen_random_uuid(),
    created_at timestamptz not null default now()) partition by range (created_at);
  create schema drizzle;
  create table drizzle.__drizzle_migrations (id serial primary key, hash text not null, created_at bigint);
  insert into drizzle.__drizzle_migrations (hash) values ${migrationHashes()
    .map((hash) => `('${hash}')`)
    .join(', ')};
  create schema audit_partitions;
  create table audit_partitions.audit_logs_default partition of public.audit_logs default;`;

export interface BenchSpec {
  url: string;
  site: string;
  copies: string;
  files: string;
  pgTools: string;
  loginRoles: string[];
}

type Step = 'empty' | 'clear' | 'migrate' | 'seed' | 'problems';

export interface BenchHooks {
  /** What the person types, by what is asked. */
  answer?: ((question: string) => string | Promise<string>) | undefined;
  said?: ((line: string) => void) | undefined;
  /** Called as each part of the work ends (inside its transaction, for `empty` and `problems`). */
  worked?: ((step: Step) => void | Promise<void>) | undefined;
  problems?: (() => string[]) | undefined;
}

/** The number the question names, typed as it asks. */
export const agree = (question: string): string => /type: (.+)$/m.exec(question)?.[1] ?? '';

export function cleanStartTools(spec: BenchSpec, hooks: BenchHooks): CleanStartTools {
  const { worked = () => undefined } = hooks;
  const own = async (sql: postgres.ISql): Promise<void> => {
    const [row] = await sql<{ name: string }[]>`select current_database() as name`;
    if (row?.name.startsWith(PREFIX) !== true) throw new Error('not a bench database');
  };
  const onItsOwn = async (run: (sql: postgres.Sql) => Promise<unknown>): Promise<void> => {
    const sql = postgres(spec.url, { max: 1, onnotice: () => undefined });
    try {
      await own(sql);
      await run(sql);
    } finally {
      await sql.end();
    }
  };
  return {
    env: {
      DATABASE_URL_MIGRATOR: spec.url,
      CLEAN_START_LOCAL_SITE: spec.site,
      CLEAN_START_LOCAL_COPIES: spec.copies,
      CLEAN_START_LOCAL_FILES: spec.files,
      PG_TOOLS: spec.pgTools,
      PATH: process.env.PATH,
    },
    terminal: {
      isPerson: true,
      say: (line) => hooks.said?.(line),
      ask: async (question) => (await hooks.answer?.(question)) ?? '',
    },
    fetch,
    copies: () => folderCopies(spec.copies),
    files: () => folderFiles(spec.files),
    loginRoles: spec.loginRoles,
    commit: () => Promise.resolve({ sha: 'c'.repeat(40), changed: false }),
    work: {
      async empty(tx) {
        await own(tx);
        const tables = await tx<{ name: string }[]>`
          select format('%I.%I', schemaname, tablename) as name from pg_tables
           where schemaname in ('public', 'audit_partitions', 'drizzle')`;
        if (tables.length > 0) {
          await tx.unsafe(`truncate table ${tables.map((t) => t.name).join(', ')}`);
        }
        await worked('empty');
      },
      async clear(transaction) {
        await transaction(async (tx) => {
          await own(tx);
          await tx.unsafe(
            `drop table if exists public.audit_logs cascade; drop schema if exists audit_partitions, drizzle cascade;
             drop table if exists public.principals, public.entities, public.feature_flags, public.stock_movements, ${RECORD_TABLES.map((t) => `public.${t}`).join(', ')}`,
          );
          return false;
        });
        await worked('clear');
      },
      async migrate() {
        await onItsOwn(async (sql) => {
          const [row] = await sql<{ made: boolean }[]>`
            select to_regclass('public.entities') is not null as made`;
          if (row?.made !== true) await sql.unsafe(TABLES);
        });
        await worked('migrate');
      },
      async seed() {
        await onItsOwn(
          (sql) => sql`insert into entities (id) values (1), (2), (3), (4) on conflict do nothing`,
        );
        await worked('seed');
      },
      async problems() {
        await worked('problems');
        return hooks.problems?.() ?? [];
      },
    },
  };
}

export interface CopyOptions {
  /** Seconds before now at which the dump was started, and at which the copy was kept. */
  startedAgo?: number;
  keptAgo?: number;
  /** Another database's four companies. */
  otherProject?: boolean;
  leaveOut?: string;
}

export interface Bench {
  spec: BenchSpec;
  hooks: BenchHooks;
  /** The tools, to be changed by a test before it runs them. */
  tools: CleanStartTools;
  admin: postgres.Sql;
  lines: string[];
  questions: string[];
  /** Each part of the work that ran, in order. */
  steps: Step[];
  site: { reply: () => { status: number; body: string; location?: string }; asked: number };
  project: string;
  /** The line the copy's build printed; the person types it. */
  copyLine: string;
  copyFile: string;
  /** What the person types when a look asks for a copy: nothing, unless a test names one. */
  lookLine: string;
  pgTools: string;
  makeCopy(options?: CopyOptions): Promise<void>;
  canSignIn(role: string): Promise<boolean>;
  /** Everything a refusal must leave as it was. */
  state(): Promise<{ mark: string | null; rows: number | null; signIn: boolean[] }>;
  close(): Promise<void>;
}

export const closedAnswer = (at = new Date(), commit: string | null = null) => ({
  status: 503,
  body: JSON.stringify({ status: 'closed', time: at.toISOString(), commit }),
});

/** What a run of these tests that was stopped left behind: databases and logins of the bench alone. */
async function clearLeftovers(cluster: postgres.Sql): Promise<void> {
  const databases = await cluster<{ name: string }[]>`
    select datname as name from pg_database where datname ~ '^clean_start_[0-9a-f]{10}$'`;
  const roles = await cluster<{ name: string }[]>`
    select rolname as name from pg_roles where rolname ~ '^cs_(app|auth)_[0-9a-f]{10}$'`;
  for (const { name } of roles)
    await cluster.unsafe(`grant ${name} to current_user with inherit true`);
  for (const { name } of databases) await cluster.unsafe(`drop database ${name} with (force)`);
  for (const { name } of roles) await cluster.unsafe(`drop role ${name}`);
}

/** Empties the bench's own folder of files, as the owner empties the store. */
export function emptyFolder(folder: string): void {
  for (const name of readdirSync(join(folder, 'documents'))) {
    unlinkSync(join(folder, 'documents', name));
  }
}

const stamp = (d: Date) => d.toISOString().replace(/\.\d{3}Z$/, 'Z');

/** What stands around a database in a test: the site, the copies, the files and the tools. */
export interface StandIns {
  site: { reply: () => { status: number; body: string; location?: string }; asked: number };
  address: string;
  copies: string;
  files: string;
  pgTools: string;
  makeCopy(options?: CopyOptions): Promise<{ line: string; file: string }>;
  /** Keeps the bytes of a copy that was just made, and answers the line its build would print. */
  keep(bytes: Uint8Array): { line: string; file: string };
  close(): Promise<void>;
}

export async function openStandIns(admin: postgres.Sql): Promise<StandIns> {
  const folder = mkdtempSync(join(tmpdir(), 'clean-start-'));
  const copies = join(folder, 'copies');
  const pgTools = join(folder, 'bin');
  const files = join(folder, 'files');
  mkdirSync(pgTools);
  mkdirSync(join(files, 'documents'), { recursive: true });
  writeFileSync(join(files, 'documents', 'a-paper.pdf'), 'made up');
  writeFileSync(
    join(pgTools, 'pg_restore'),
    `#!/usr/bin/env bash
here=$(dirname "$0")
case " $* " in
  *" --version "*) cat "$here/version" ;;
  *" --list "*) cat "$here/list" ;;
  *" --data-only "*) cat "$here/data"; exit "$(cat "$here/whole")" ;;
  *) exit 1 ;;
esac
`,
  );
  chmodSync(join(pgTools, 'pg_restore'), 0o755);
  writeFileSync(join(pgTools, 'version'), 'pg_restore (PostgreSQL) 17.6\n');
  writeFileSync(join(pgTools, 'whole'), '0');

  const site: StandIns['site'] = { reply: () => closedAnswer(), asked: 0 };
  const server = createServer((request, response) => {
    site.asked += 1;
    // Where a redirect leads, there is always a page that says it is shut.
    const { status, body, location } =
      request.url === '/elsewhere' ? { ...closedAnswer(), location: undefined } : site.reply();
    response
      .writeHead(status, { 'content-type': 'application/json', ...(location && { location }) })
      .end(body);
  });
  await new Promise<void>((done) => server.listen(0, '127.0.0.1', done));
  const keep = (bytes: Uint8Array, kept: Date): { line: string; file: string } => {
    const compact = stamp(kept).replace(/[-:]/g, '');
    const day = kept.toISOString().slice(0, 10).replaceAll('-', '/');
    const key = `backups/local/${day}/${compact}-7.dump`;
    const file = join(copies, keptKey(key));
    mkdirSync(dirname(file), { recursive: true });
    writeFileSync(file, bytes);
    const sha = createHash('sha256').update(bytes).digest('hex');
    return {
      file,
      line: `Kept ${key}, version none (SHA-256 ${sha}), the data of 229 tables, 4.0K.`,
    };
  };
  const makeCopy = async ({
    startedAgo = 120,
    keptAgo = 60,
    otherProject = false,
    leaveOut,
  }: CopyOptions = {}): Promise<{ line: string; file: string }> => {
    const kept = new Date(Date.now() - keptAgo * 1000);
    const started = new Date(Date.now() - startedAgo * 1000);
    const { file, line } = keep(randomBytes(64), kept);
    const tables = await admin<{ schema: string; name: string }[]>`
        select n.nspname as schema, c.relname as name
          from pg_class c join pg_namespace n on n.oid = c.relnamespace
         where n.nspname = any (${[...APP_SCHEMAS]}) and c.relkind = 'r' order by 1, 2`;
    writeFileSync(
      join(pgTools, 'list'),
      [
        ';',
        `; Archive created at ${stamp(started).replace('T', ' ').replace('Z', '')} UTC`,
        ';     dbname: postgres',
        ';     Format: CUSTOM',
        ';     Dumped from database version: 17.6',
        ';',
        '; Selected TOC Entries:',
        ';',
        '215; 1259 16390 TABLE public accounts postgres',
        ...tables
          .filter((t) => `${t.schema}.${t.name}` !== leaveOut)
          .map((t, i) => `${4000 + i}; 0 ${16390 + i} TABLE DATA ${t.schema} ${t.name} postgres`),
        '',
      ].join('\n'),
    );
    const data = ["SET client_encoding = 'UTF8';", ''];
    await admin.begin(async (tx) => {
      await tx`set local timezone = 'UTC'`;
      for (const t of tables.filter((each) => `${each.schema}.${each.name}` !== leaveOut)) {
        const [row] = await tx<{ columns: string }[]>`
            select string_agg(quote_ident(attname), ', ' order by attnum) as columns
              from pg_attribute where attrelid = ${`${t.schema}.${t.name}`}::regclass and attnum > 0
               and not attisdropped and attgenerated = ''`;
        const columns = row?.columns ?? '';
        data.push(`COPY ${t.schema}.${t.name} (${columns}) FROM stdin;`);
        const rows = await tx
          .unsafe(`copy ${t.schema}.${t.name} (${columns}) to stdout`)
          .readable();
        let text = '';
        for await (const chunk of rows) text += String(chunk);
        if (otherProject && t.name === 'entities')
          text = text.replaceAll(/\d{2}:\d{2}:/g, '09:01:');
        data.push(`${text}\\.`, '');
      }
    });
    writeFileSync(join(pgTools, 'data'), data.join('\n'));
    return { line, file };
  };
  return {
    site,
    address: `http://127.0.0.1:${(server.address() as AddressInfo).port}`,
    copies,
    files,
    pgTools,
    makeCopy,
    keep: (bytes) => keep(bytes, new Date()),
    async close() {
      await new Promise((done) => server.close(done));
      rmSync(folder, { recursive: true, force: true });
    },
  };
}

/** A bench where every condition holds: the clean start would go through. */
export async function openBench(): Promise<Bench> {
  const base = requireEnv('DATABASE_URL_MIGRATOR');
  assertLocalDatabase(base, false);
  const tag = randomBytes(5).toString('hex');
  const name = `${PREFIX}${tag}`;
  const password = 'bench-login-password';
  const loginRoles = [`cs_app_${tag}`, `cs_auth_${tag}`];
  const cluster = postgres(base, { max: 1, onnotice: () => undefined });
  await clearLeftovers(cluster);
  await cluster.unsafe(`create database ${name}`);
  for (const role of loginRoles) {
    await cluster.unsafe(`create role ${role} login password '${password}'`);
  }
  const url = new URL(base);
  url.hostname = '127.0.0.1';
  url.pathname = `/${name}`;
  const admin = postgres(url.href, { max: 1, onnotice: () => undefined });
  await admin.unsafe(TABLES);
  const [asha, ravi] = [randomUUID(), randomUUID()];
  await admin`insert into principals values (${asha}, 'Demo Asha'), (${ravi}, 'Demo Ravi')`;
  await admin`insert into entities (id, created_at) select g, now() - interval '20 days'
                from generate_series(1, 4) g`;
  for (const table of RECORD_TABLES) {
    await admin`insert into ${admin(table)} (created_at, created_by) values
      (now() - interval '3 days', ${asha}), (now() - interval '2 days', ${ravi})`;
  }
  // A table with no time of its own, as 36 of the app's are.
  await admin`insert into stock_movements values (1, 4.50, 'Van\\two'), (2, null, 'a\tb')`;
  await admin`insert into audit_partitions.audit_logs_default (created_at)
                values (now() - interval '2 days')`;
  await admin.unsafe(`comment on database ${name} is '${PRE_LAUNCH_MARK}'`);

  const standIns = await openStandIns(admin);
  const { site, copies, files, pgTools } = standIns;
  const spec: BenchSpec = {
    url: url.href,
    site: standIns.address,
    copies,
    files,
    pgTools,
    loginRoles,
  };

  const canSignIn = async (role: string): Promise<boolean> => {
    const own = new URL(url.href);
    own.username = role;
    own.password = password;
    const sql = postgres(own.href, { max: 1, connect_timeout: 5 });
    try {
      await sql`select 1`;
      return true;
    } catch {
      return false;
    } finally {
      await sql.end();
    }
  };

  const bench: Bench = {
    spec,
    hooks: {},
    tools: undefined as unknown as CleanStartTools,
    admin,
    lines: [],
    questions: [],
    steps: [],
    site,
    project: `127.0.0.1:${url.port}/${name}`,
    copyLine: '',
    copyFile: '',
    lookLine: '',
    pgTools,
    async makeCopy(options) {
      const { line, file } = await standIns.makeCopy(options);
      bench.copyLine = line;
      bench.copyFile = file;
    },
    canSignIn,
    async state() {
      const [row] = await admin<{ mark: string | null; made: boolean }[]>`
        select shobj_description(oid, 'pg_database') as mark,
               to_regclass('public.accounts') is not null as made
          from pg_database where datname = current_database()`;
      const rows =
        row?.made === true
          ? ((await admin<{ n: number }[]>`select count(*)::int as n from accounts`)[0]?.n ?? 0)
          : null;
      const signIn: boolean[] = [];
      for (const role of loginRoles) signIn.push(await canSignIn(role));
      return { mark: row?.mark ?? null, rows, signIn };
    },
    async close() {
      await admin.end();
      await clearLeftovers(cluster);
      await cluster.end();
      await standIns.close();
    },
  };
  await bench.makeCopy();
  bench.hooks = {
    answer: (question) => {
      bench.questions.push(question);
      if (question.includes('project')) return bench.project;
      if (question.includes('Paste')) return bench.copyLine;
      if (question.includes('paste')) return bench.lookLine;
      if (question.includes('files are gone')) emptyFolder(files);
      return agree(question);
    },
    said: (line) => bench.lines.push(line),
    worked: (step) => void bench.steps.push(step),
  };
  bench.tools = cleanStartTools(spec, {
    answer: (question) => bench.hooks.answer?.(question) ?? '',
    said: (line) => bench.hooks.said?.(line),
    worked: (step) => bench.hooks.worked?.(step),
    problems: () => bench.hooks.problems?.() ?? [],
  });
  return bench;
}
