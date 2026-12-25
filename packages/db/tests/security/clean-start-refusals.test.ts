import { chmodSync, mkdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import postgres from 'postgres';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { setLogins } from '../../src/clean-start/database';
import { CleanStartRefused, type RefusalCode } from '../../src/clean-start/refusal';
import { cleanStart } from '../../src/clean-start/run';
import { PRE_LAUNCH_MARK } from '../../src/database-marks';
import { agree, closedAnswer, openBench, type Bench } from './support/clean-start-bench';

// The clean start's refusals (docs/runs/phase7/production-only.md), each through the whole tool on
// a database of its own: everything holds but the one thing the test takes away, and nothing may
// have been emptied. What empties is a stand-in that works on that database only.

let bench: Bench;
beforeEach(async () => {
  bench = await openBench();
});
afterEach(async () => {
  await bench.close();
});

const untouched = { mark: PRE_LAUNCH_MARK, rows: 2, signIn: [true, true] };

async function refusal(run: () => Promise<unknown> = () => cleanStart(bench.tools)) {
  const error = await run().then(
    () => undefined,
    (e: unknown) => e,
  );
  if (!(error instanceof CleanStartRefused)) throw new Error('no refusal', { cause: error });
  return error;
}

/** Refused for this reason, in words that say what happened and what to do, with nothing changed. */
async function refusedUntouched(code: RefusalCode): Promise<CleanStartRefused> {
  const error = await refusal();
  expect(error.code).toBe(code);
  expect(error.message).toMatch(/\. .+\.\nNothing was changed\.$/s);
  expect(bench.steps).toEqual([]);
  return error;
}

const answering = (word: string, answer: (question: string) => string | Promise<string>) => {
  const before = bench.hooks.answer;
  bench.hooks.answer = (question) =>
    question.includes(word) ? answer(question) : (before?.(question) ?? '');
};

const setEnv = (values: Record<string, string | undefined>) => {
  bench.tools.env = { ...bench.tools.env, ...values };
};
const hosted = (ref: string, login = 'postgres') =>
  `postgresql://${login}.${ref}:made-up@aws-0-ap-south-1.pooler.supabase.com:5432/postgres`;
const [refA, refB] = ['a'.repeat(20), 'b'.repeat(20)];

describe('with every condition met', () => {
  it('empties, starts again as on the first day, takes the mark off and lets the logins back in', async () => {
    await cleanStart(bench.tools);
    expect(bench.steps).toEqual(['empty', 'clear', 'migrate', 'seed', 'problems', 'problems']);
    expect(await bench.state()).toEqual({ mark: null, rows: 0, signIn: [true, true] });
    expect(bench.lines.join('\n')).toMatch(/The site is still shut/);
  });

  it('says what it would remove, and who made the last ones, before it asks', async () => {
    let shown = '';
    answering('remove', (question) => {
      shown = bench.lines.join('\n');
      return agree(question);
    });
    await cleanStart(bench.tools);
    for (const kind of ['Customers', 'Leads', 'Orders', 'Payments', 'Files', 'Team members']) {
      expect(shown).toMatch(new RegExp(`${kind}: 2, the last made by Demo Ravi on \\d\\d-\\d\\d-`));
    }
    // Two rows in each of the six tables, two people, four companies, two movements and one line
    // of the log.
    expect(shown).toContain('All records together: 21');
  });

  it('cannot run a second time', async () => {
    await cleanStart(bench.tools);
    bench.steps.length = 0;
    expect((await refusal()).code).toBe('live');
    expect(bench.steps).toEqual([]);
  });

  it('leaves its day behind, so the pre-launch mark set again by hand does not empty real work', async () => {
    await cleanStart(bench.tools);
    const [left] = await bench.admin<{ words: string }[]>`
      select obj_description('public'::regnamespace) as words`;
    expect(left?.words).toMatch(/^shakti: started fresh on \d{2}-\d{2}-\d{4}$/);
    await bench.admin`insert into accounts select from generate_series(1, 500)`;
    await bench.admin.unsafe(
      `comment on database ${bench.project.split('/')[1] ?? ''} is '${PRE_LAUNCH_MARK}'`,
    );
    await bench.makeCopy();
    bench.steps.length = 0;
    expect((await refusal()).code).toBe('live');
    expect(bench.steps).toEqual([]);
    expect((await bench.state()).rows).toBe(500);
  });
});

describe('who starts it', () => {
  it('refuses with no person at a terminal, before it asks or opens anything', async () => {
    bench.tools.terminal.isPerson = false;
    bench.tools.env = { ...bench.tools.env, DATABASE_URL_MIGRATOR: 'not an address' };
    await refusedUntouched('no-person');
    expect(bench.questions).toEqual([]);
    expect(bench.site.asked).toBe(0);
  });

  it.each(['CI', 'GITHUB_ACTIONS', 'CODEBUILD_BUILD_ID', 'CLAUDECODE', 'AI_AGENT', 'VITEST'])(
    'refuses where %s is set, even at a terminal',
    async (name) => {
      setEnv({ [name]: '1' });
      await refusedUntouched('automated');
      expect(bench.questions).toEqual([]);
    },
  );
});

describe('the environment', () => {
  it.each(['production', 'staging', 'local'])('refuses BOS_ENVIRONMENT=%s', async (value) => {
    setEnv({ BOS_ENVIRONMENT: value });
    await refusedUntouched('environment-named');
    expect(bench.questions).toEqual([]);
  });

  it.each(['BETTER_AUTH_SECRET', 'QSTASH_TOKEN', 'BOS_SECRETS_ARN', 'MAILER'])(
    "refuses a shell that holds the app's settings (%s)",
    async (name) => {
      setEnv({ [name]: 'made-up' });
      await refusedUntouched('app-settings');
    },
  );

  it('refuses a database address that is missing, unreadable or names two hosts', async () => {
    setEnv({ DATABASE_URL_MIGRATOR: '' });
    await refusedUntouched('address-missing');
    for (const address of [
      'made up',
      bench.spec.url.replace('127.0.0.1', '127.0.0.1,db.example.com'),
      `${bench.spec.url}?host=db.example.com`,
    ]) {
      setEnv({ DATABASE_URL_MIGRATOR: address });
      await refusedUntouched('address-unreadable');
    }
    // Another server than Supabase's, and another login than the owner's.
    setEnv({
      CLEAN_START_LOCAL_SITE: undefined,
      CLEAN_START_LOCAL_COPIES: undefined,
      CLEAN_START_LOCAL_FILES: undefined,
    });
    for (const address of [
      'postgres://postgres:made-up@db.example.com:5432/postgres',
      hosted(refA, 'app_user'),
    ]) {
      setEnv({ DATABASE_URL_MIGRATOR: address });
      await refusedUntouched('address-unreadable');
    }
  });

  it('refuses the transaction pooler, and says which address to use instead', async () => {
    for (const address of [hosted(refA), bench.spec.url]) {
      setEnv({ DATABASE_URL_MIGRATOR: address.replace(/:\d+\/(\w+)$/, ':6543/$1') });
      expect((await refusedUntouched('address-pooled')).message).toContain('ends in port 5432');
    }
    expect(bench.questions).toEqual([]);
  });

  it('refuses a local run that would reach a hosted address, and a hosted run a local one', async () => {
    setEnv({ DATABASE_URL: hosted(refA, 'app_user') });
    await refusedUntouched('address-mixed');
    setEnv({ DATABASE_URL: undefined, CLEAN_START_LOCAL_SITE: 'https://site.example.com' });
    await refusedUntouched('address-mixed');
    // A hosted database, with the site and the copies of this machine still set.
    setEnv({ DATABASE_URL_MIGRATOR: hosted(refA), CLEAN_START_LOCAL_SITE: bench.spec.site });
    await refusedUntouched('address-mixed');
    setEnv({
      CLEAN_START_LOCAL_SITE: undefined,
      CLEAN_START_LOCAL_COPIES: undefined,
      CLEAN_START_LOCAL_FILES: undefined,
      DATABASE_URL: bench.spec.url,
    });
    await refusedUntouched('address-mixed');
    expect(bench.questions).toEqual([]);
  });
});

describe('a tunnel', () => {
  it("refuses an address of this computer that may lead to a hosted database: a pooler's login, or its database", async () => {
    for (const address of [
      bench.spec.url.replace('//postgres:', `//postgres.${refA}:`),
      bench.spec.url.replace(/clean_start_\w+$/, 'postgres'),
      bench.spec.url.replace('//postgres:', `//postgres%2E${refA}:`),
      bench.spec.url.replace(/clean_start_\w+$/, '%70ostgres'),
    ]) {
      expect(address).not.toBe(bench.spec.url);
      setEnv({ DATABASE_URL_MIGRATOR: address });
      await refusedUntouched('address-tunnel');
    }
    expect(bench.questions).toEqual([]);
  });
});

describe('the release', () => {
  const change = (statement: string) => bench.admin.unsafe(statement);

  it('refuses a database that has a migration this folder has not, or lacks one it has', async () => {
    await change(`insert into drizzle.__drizzle_migrations (hash) values ('${'0'.repeat(64)}')`);
    expect((await refusedUntouched('other-migrations')).message).toContain(
      '1 only there, 0 only here',
    );
    await change(
      'delete from drizzle.__drizzle_migrations where id >= (select max(id) - 1 from drizzle.__drizzle_migrations)',
    );
    expect((await refusedUntouched('other-migrations')).message).toContain(
      '0 only there, 1 only here',
    );
    await change('drop table drizzle.__drizzle_migrations');
    await refusedUntouched('not-the-app');
  });
});

describe("the project's reference", () => {
  it('refuses when it is not typed, or mistyped, and never says what it should be', async () => {
    for (const [typed, code] of [
      ['  ', 'project-not-typed'],
      [bench.project.slice(0, -1), 'project-differs'],
      [bench.project.toUpperCase(), 'project-differs'],
    ] as const) {
      answering('project', () => typed);
      const error = await refusedUntouched(code);
      expect(`${error.message}${bench.lines.join('')}`).not.toContain(bench.project);
    }
  });

  it('refuses a hosted project that is not the one of every address, before it connects', async () => {
    const all = {
      CLEAN_START_LOCAL_SITE: undefined,
      CLEAN_START_LOCAL_COPIES: undefined,
      CLEAN_START_LOCAL_FILES: undefined,
    };
    bench.tools.fetch = () => Promise.reject(new Error('no request may leave this machine'));
    setEnv({ ...all, DATABASE_URL_MIGRATOR: hosted(refA) });
    answering('project', () => refB);
    await refusedUntouched('project-differs');
    setEnv({ DATABASE_URL_AUTH: hosted(refB, 'auth_service') });
    answering('project', () => refA);
    await refusedUntouched('project-differs');
  });
});

describe('the way in', () => {
  it('refuses a database it cannot reach or sign in to, and shows no password', async () => {
    const wrong = new URL(bench.spec.url);
    wrong.password = 'a-wrong-made-up-password';
    const silent = new URL(bench.spec.url);
    silent.port = '1';
    for (const address of [wrong, silent]) {
      setEnv({ DATABASE_URL_MIGRATOR: address.href });
      answering('project', () => `127.0.0.1:${address.port}${address.pathname}`);
      const error = await refusedUntouched('database-unreadable');
      expect(error.message).not.toContain(address.password);
    }
  });

  it("refuses any login but the database's owner, which would not see every row", async () => {
    const other = new URL(bench.spec.url);
    other.username = bench.spec.loginRoles[0] ?? '';
    other.password = 'bench-login-password';
    setEnv({ DATABASE_URL_MIGRATOR: other.href });
    await refusedUntouched('not-the-owner');
  });
});

describe('two people at once', () => {
  it('refuses the second while the first is still at the question', async () => {
    let second: CleanStartRefused | undefined;
    answering('remove', async (question) => {
      second ??= await refusal(() => cleanStart({ ...bench.tools }));
      return agree(question);
    });
    await cleanStart(bench.tools);
    expect(second?.code).toBe('someone-else');
    expect(second?.message).toContain('Nothing was changed.');
    expect(bench.steps).toEqual(['empty', 'clear', 'migrate', 'seed', 'problems', 'problems']);
  });

  it('refuses while the migrations of a release run', async () => {
    await bench.admin`select pg_advisory_lock(hashtext('shakti.migrate'))`;
    await refusedUntouched('release-running');
  });

  it('refuses when its connection was lost and made again behind the question', async () => {
    answering('remove', async (question) => {
      await bench.admin`select pg_terminate_backend(pid) from pg_stat_activity
         where datname = current_database() and application_name = 'shakti-clean-start'`;
      await new Promise((done) => setTimeout(done, 300));
      return agree(question);
    });
    const error = await refusal();
    expect(['connection-changed', 'database-unreadable']).toContain(error.code);
    expect(bench.steps).toEqual([]);
    expect(await bench.state()).toEqual(untouched);
  });
});

describe('the rights', () => {
  it("refuses when it may not bar the app's logins", async () => {
    // Supabase's own superuser, which the database's owner may not change.
    bench.tools.loginRoles = [...bench.spec.loginRoles, 'supabase_admin'];
    const { message } = await refusedUntouched('rights-missing');
    expect(message).toContain("bar the app's logins; let the app's logins back in");
    expect(bench.site.asked).toBe(0);
  });

  it('refuses a login that does not exist, which it could not bar', async () => {
    bench.tools.loginRoles = [...bench.spec.loginRoles, 'cs_never_made'];
    await refusedUntouched('rights-missing');
  });

  it("refuses an object that another role owns, and a mark or a schema that is not the owner's to change", async () => {
    const [owner = ''] = bench.spec.loginRoles;
    const database = bench.project.split('/')[1] ?? '';
    await bench.admin.unsafe(`grant ${owner} to current_user with set true, inherit false`);
    await bench.admin.unsafe(`grant create on schema public to ${owner}`);
    await bench.admin.unsafe(`alter table files owner to ${owner}`);
    expect((await refusedUntouched('rights-missing')).message).toMatch(
      /it may not drop public\.files\)/,
    );
    await bench.admin.unsafe(`alter database ${database} owner to ${owner}`);
    const { message } = await refusedUntouched('rights-missing');
    expect(message).toMatch(/make a schema.*public\.files.*change the database's mark/);
  });
});

describe('what the app did not make', () => {
  it.each([
    ['a table', 'create table public.notes_by_hand (id int)', 'public.notes_by_hand'],
    [
      'a function',
      "create function app_by_hand() returns int language sql as 'select 1'",
      'app_by_hand',
    ],
    ['a type', "create type public.by_hand as enum ('a')", 'the type public.by_hand'],
    ['a type of several parts', 'create type public.by_hand as (a int)', 'the type public.by_hand'],
    ['a view', 'create view public.by_hand as select 1 as one', 'public.by_hand'],
    ['a schema', 'create schema by_hand', 'the schema by_hand'],
  ])('refuses %s that nobody here knows, and leaves it', async (_what, statement, name) => {
    await bench.admin.unsafe(statement);
    expect((await refusedUntouched('stranger')).message).toContain(name);
  });

  it('refuses a login that nobody here knows', async () => {
    const [app = '', auth = ''] = bench.spec.loginRoles;
    bench.tools.loginRoles = [app];
    expect((await refusedUntouched('stranger')).message).toContain(`the login ${auth}`);
  });

  it('refuses one made while the question stood', async () => {
    answering('remove', async (question) => {
      await bench.admin.unsafe('create table public.notes_by_hand (id int)');
      return agree(question);
    });
    await refusedUntouched('stranger');
  });

  const another = async (statement: string) => {
    const other = postgres(bench.spec.url, { max: 1, onnotice: () => undefined });
    await other.unsafe(statement);
    await other.end();
  };

  // No copy holds what is made after the copy was compared, and the emptying takes every table.
  it.each([
    ['a table', 'create table public.by_hand (id int); insert into public.by_hand values (1)'],
    [
      'a table named like an old part of the log',
      `create schema audit_archive; create table audit_archive.audit_logs_2020_01 (id int);
       insert into audit_archive.audit_logs_2020_01 values (1)`,
    ],
    ['a function', "create function app_by_hand() returns int language sql as 'select 1'"],
    ['a schema', 'create schema by_hand'],
  ])('refuses %s made while the emptying works, all put back', async (_what, statement) => {
    const empty = bench.tools.work.empty;
    bench.tools.work.empty = async (tx) => {
      await another(statement);
      await empty(tx);
    };
    const error = await refusal();
    expect(['stranger', 'written-since-copy']).toContain(error.code);
    expect(error.message).toContain('Nothing was changed.');
    expect(error.message).toMatch(/by_hand|audit_logs_2020_01/);
    expect(await bench.state()).toEqual(untouched);
  });

  it('refuses one made right after the emptying was kept, before anything is dropped', async () => {
    const said = bench.hooks.said;
    let made: Promise<void> | undefined;
    bench.hooks.said = (line) => {
      if (line.startsWith("The app's logins are signed out")) {
        made = another(
          'create table public.by_hand (id int); insert into public.by_hand values (1)',
        );
      }
      said?.(line);
    };
    const clear = bench.tools.work.clear;
    bench.tools.work.clear = async (transaction) => {
      await made;
      await clear(transaction);
    };
    const error = await refusal();
    expect(error.code).toBe('stranger');
    expect(error.message).toContain('The database is emptied, and the site must stay shut');
    expect(bench.steps).toEqual(['empty']);
    expect(await bench.admin`select * from by_hand`).toHaveLength(1);
    // Once it is taken away by hand, the next run ends it.
    await bench.admin`drop table by_hand`;
    bench.hooks.said = said;
    bench.tools.work.clear = clear;
    await cleanStart(bench.tools);
    expect((await bench.state()).signIn).toEqual([true, true]);
  });

  it.each([
    [
      'a view',
      'create view auth.by_hand as select id from public.accounts',
      'the view auth.by_hand',
    ],
    [
      'a key',
      'create table auth.t (id uuid references public.accounts (id))',
      'constraint t_id_fkey on table auth.t',
    ],
    [
      'a trigger',
      `create table auth.t (id int); create function public.lead_ok() returns trigger language plpgsql
         as 'begin return new; end';
       create trigger by_hand before insert on auth.t for each row execute function public.lead_ok()`,
      'trigger by_hand on table auth.t',
    ],
    [
      'a column',
      `create type public.tone as enum ('a'); create table auth.t (id int, made public.tone)`,
      'column made of table auth.t',
    ],
    ['a publication', 'create publication by_hand for table public.accounts', 'by_hand'],
  ])(
    "refuses %s outside the app's schemas that stands on the app's own, and names it",
    async (_what, statement, name) => {
      await bench.admin.unsafe(`create schema auth; ${statement}`);
      expect((await refusedUntouched('stranger')).message).toContain(name);
    },
  );

  it("knows the app's own schema beside Supabase's Realtime, and refuses what is not its own in it", async () => {
    await bench.admin.unsafe(`create schema bos_realtime;
      create function bos_realtime.claims_ok() returns boolean language sql as 'select true'`);
    await bench.admin.unsafe('create table bos_realtime.by_hand (id int)');
    expect((await refusedUntouched('stranger')).message).toMatch(
      /\(the table or view bos_realtime\.by_hand\)/,
    );
    await bench.admin.unsafe('drop table bos_realtime.by_hand');
    await cleanStart(bench.tools);
    // Supabase's rules call its functions, so it stays.
    expect(
      await bench.admin`select from pg_proc where pronamespace = 'bos_realtime'::regnamespace`,
    ).toHaveLength(1);
  });

  it("neither counts nor empties what is Supabase's", async () => {
    await bench.admin.unsafe(`create schema auth; create table auth.kept (id int);
      insert into auth.kept values (1), (2)`);
    await cleanStart(bench.tools);
    expect(bench.lines.join('\n')).toContain('All records together: 21');
    expect(await bench.admin`select * from auth.kept`).toHaveLength(2);
  });
});

describe('the marks', () => {
  const mark = (text: string | null) =>
    bench.admin.unsafe(
      `comment on database ${bench.project.split('/')[1] ?? ''} is ${text === null ? 'null' : `'${text}'`}`,
    );
  const goLive = (text: string) => bench.admin.unsafe(`comment on schema public is '${text}'`);

  it('refuses without the mark, and with another one', async () => {
    for (const none of [null, '', 'default administrative connection database']) {
      await mark(none);
      await refusedUntouched('no-mark');
    }
    for (const text of [
      PRE_LAUNCH_MARK.toUpperCase(),
      `${PRE_LAUNCH_MARK} `,
      `${PRE_LAUNCH_MARK}.`,
      'shakti clean start under way',
    ]) {
      await mark(text);
      await refusedUntouched('other-mark');
    }
    expect(bench.site.asked).toBe(0);
  });

  it('refuses with a mark of go-live, whatever its words, the pre-launch mark beside it', async () => {
    for (const text of ['shakti live', 'anything a person wrote there']) {
      await goLive(text);
      await refusedUntouched('live');
    }
    expect(await bench.state()).toEqual(untouched);
  });

  it('refuses with the go-live words put in the wrong place: another schema, or a table', async () => {
    for (const [place, words] of [
      ['schema app', 'shakti live: the group works here'],
      ['schema drizzle', 'anything'],
      ['table accounts', 'Shakti Live'],
    ]) {
      await bench.admin.unsafe('create schema if not exists app');
      await bench.admin.unsafe(`comment on ${place} is '${words}'`);
      await refusedUntouched('live');
      await bench.admin.unsafe(`comment on ${place} is null`);
    }
  });

  it('refuses, all put back, when a mark of go-live is set while the emptying works', async () => {
    const empty = bench.tools.work.empty;
    bench.tools.work.empty = async (tx) => {
      await empty(tx);
      const other = postgres(bench.spec.url, { max: 1 });
      await other.unsafe(`comment on schema public is 'shakti live'`);
      await other.end();
    };
    const error = await refusal();
    expect(error.code).toBe('live');
    expect(error.message).toContain('Nothing was changed.');
    expect(await bench.state()).toEqual(untouched);
  });

  it('refuses when either changes while the question stands', async () => {
    answering('remove', async (question) => {
      await goLive('shakti live');
      return agree(question);
    });
    await refusedUntouched('live');
    await bench.admin.unsafe(`comment on schema public is null`);
    answering('remove', async (question) => {
      await mark(null);
      return agree(question);
    });
    await refusedUntouched('no-mark');
    expect(await bench.state()).toEqual({ ...untouched, mark: null });
  });
});

describe('a legal hold', () => {
  const hold = (company: number | null, enabled = true) =>
    bench.admin`insert into feature_flags values ('files.legal_hold', ${company}, ${enabled})`;

  it('refuses while one is on, and says whose it is', async () => {
    await bench.admin`update entities set legal_name = 'Agro Solar Hub' where id = 3`;
    await hold(3);
    await hold(1, false);
    expect((await refusedUntouched('legal-hold')).message).toContain('(for Agro Solar Hub)');
    // Before it asks for a copy.
    expect(bench.questions).toHaveLength(1);
    await bench.admin`delete from feature_flags`;
    await hold(null);
    expect((await refusedUntouched('legal-hold')).message).toContain('(for the whole group)');
  });

  it('refuses one that is set while the question stands, and goes through once it is off', async () => {
    await hold(null, false);
    await bench.makeCopy();
    answering('remove', async (question) => {
      await bench.admin`update feature_flags set enabled = true`;
      return agree(question);
    });
    await refusedUntouched('legal-hold');
    await bench.admin`update feature_flags set enabled = false`;
    answering('remove', agree);
    await cleanStart(bench.tools);
  });
});

describe('the logins', () => {
  it('are read back once they are barred: one that stayed open refuses', async () => {
    const [app = ''] = bench.spec.loginRoles;
    await bench.admin.begin(async (tx) => {
      // A statement that is answered and does nothing, as a pooler in between could.
      const deaf = new Proxy(tx, {
        apply: (target, self, args: [unknown, ...unknown[]]) =>
          Array.isArray(args[0]) && args[0].join('').includes('alter role')
            ? Promise.resolve([])
            : (Reflect.apply(target, self, args) as unknown),
      });
      await expect(setLogins(deaf, [app], false)).rejects.toMatchObject({ code: 'logins-open' });
      await expect(setLogins(tx, [app], false)).resolves.toBeUndefined();
    });
    expect(await bench.canSignIn(app)).toBe(false);
  });
});

describe('a database set up another way', () => {
  it('compares and counts as it does everywhere', async () => {
    const database = bench.project.split('/')[1] ?? '';
    // A row that the look and the run could not show, and settings that change what is read.
    await bench.admin`insert into accounts (created_at) values ('infinity')`;
    await bench.makeCopy();
    await bench.admin.unsafe(`alter database ${database} set datestyle to 'SQL, DMY'`);
    await bench.admin.unsafe(
      `alter database ${database} set default_transaction_isolation to 'repeatable read'`,
    );
    await cleanStart(bench.tools);
    expect(bench.lines.join('\n')).toContain('Customers: 3, the last made by Demo Ravi');
  });

  it('sees a row that was kept while it waited for the table, whatever the isolation is', async () => {
    const database = bench.project.split('/')[1] ?? '';
    await bench.admin.unsafe(
      `alter database ${database} set default_transaction_isolation to 'repeatable read'`,
    );
    const other = postgres(bench.spec.url, { max: 1 });
    answering('remove', async (question) => {
      await other.unsafe('begin');
      await other.unsafe('insert into accounts default values');
      setTimeout(() => void other.unsafe('commit').execute(), 1500);
      return agree(question);
    });
    await refusedUntouched('written-since-copy');
    await other.end();
    expect((await bench.state()).rows).toBe(3);
  });
});

describe('the site', () => {
  const json = (body: unknown) => JSON.stringify(body);
  const now = () => new Date().toISOString();

  it('refuses while it serves', async () => {
    for (const reply of [
      { status: 200, body: json({ status: 'ok', time: now(), commit: null }) },
      { status: 503, body: json({ status: 'ok', time: now(), commit: null }) },
      { status: 200, body: json({ status: 'closed', time: now() }) },
    ]) {
      bench.site.reply = () => reply;
      await refusedUntouched('site-serves');
    }
  });

  it('refuses when its answer cannot be read, is an old one, or does not come', async () => {
    for (const reply of [
      { status: 503, body: '<html>Service Unavailable</html>' },
      { status: 503, body: json({ status: 'closed' }) },
      { status: 503, body: json({ status: 'closed', time: now(), commit: null, more: 1 }) },
      { status: 503, body: json({ status: 'closed', time: now() }) },
      closedAnswer(new Date(Date.now() - 5 * 60_000)),
      closedAnswer(new Date(Date.now() + 5 * 60_000)),
    ]) {
      bench.site.reply = () => reply;
      await refusedUntouched('site-unreadable');
    }
    // A port nothing listens on.
    setEnv({ CLEAN_START_LOCAL_SITE: 'http://127.0.0.1:1' });
    await refusedUntouched('site-unreadable');
  });

  it('refuses when this folder is not the commit the site runs, or was changed', async () => {
    const [own, other] = ['c'.repeat(40), 'd'.repeat(40)];
    bench.site.reply = () => closedAnswer(new Date(), other);
    await refusedUntouched('other-commit');
    bench.site.reply = () => closedAnswer(new Date(), own);
    bench.tools.commit = () => Promise.resolve({ sha: own, changed: true });
    await refusedUntouched('other-commit');
    // Two releases answering at once are no answer.
    bench.site.reply = () => closedAnswer(new Date(), bench.site.asked % 2 === 0 ? own : other);
    await refusedUntouched('site-unreadable');
    bench.tools.commit = () => Promise.resolve({ sha: own, changed: false });
    bench.site.reply = () => closedAnswer(new Date(), own);
    await cleanStart(bench.tools);
  });

  it('refuses a redirect, and does not follow it to a page that says it is shut', async () => {
    bench.site.reply = () => ({ status: 307, body: '', location: '/elsewhere' });
    await refusedUntouched('site-serves');
    expect(bench.site.asked).toBe(1);
  });

  it('refuses when one of its answers still serves', async () => {
    bench.site.reply = () =>
      bench.site.asked % 3 === 0 ? { status: 200, body: '{}' } : closedAnswer();
    await refusedUntouched('site-serves');
  });

  it('refuses when it is opened again while the question stands', async () => {
    answering('remove', (question) => {
      bench.site.reply = () => ({ status: 200, body: '{}' });
      return agree(question);
    });
    await refusedUntouched('site-serves');
    expect(await bench.state()).toEqual(untouched);
  });
});

describe('the copy', () => {
  it('refuses when none is named, or the line is not one the backup printed', async () => {
    for (const line of [
      '',
      'none',
      bench.copyLine.replace('Kept backups/local/', 'Kept backups/production/'),
      bench.copyLine.replace('/local/', '/local/../'),
      bench.copyLine.replace(/SHA-256 \w{4}/, 'SHA-256 '),
      bench.copyLine.replace(/\d{8}T/, '20200101T'),
    ]) {
      answering('copy', () => line);
      await refusedUntouched('copy-not-named');
    }
  });

  it('refuses one kept, or started, more than an hour ago, and one from the future', async () => {
    await bench.makeCopy({ startedAgo: 3700, keptAgo: 3650 });
    await refusedUntouched('copy-too-old');
    await bench.makeCopy({ startedAgo: 3700, keptAgo: 60 });
    await refusedUntouched('copy-too-old');
    await bench.makeCopy({ startedAgo: -900, keptAgo: -900 });
    await refusedUntouched('copy-does-not-open');
    // Started after it was kept: its name is another copy's.
    await bench.makeCopy({ startedAgo: 60, keptAgo: 1200 });
    await refusedUntouched('copy-does-not-open');
  });

  it('refuses one that is not there, or stands only where it goes after a day', async () => {
    rmSync(bench.copyFile);
    expect((await refusedUntouched('copy-missing')).message).toContain('30 days');
    const [, key = ''] = /^Kept (\S+),/.exec(bench.copyLine) ?? [];
    mkdirSync(join(bench.spec.copies, dirname(key)), { recursive: true });
    writeFileSync(join(bench.spec.copies, key), 'the copy');
    await refusedUntouched('copy-missing');
  });

  it('refuses one that does not open: other bytes, not a copy, or damaged further in', async () => {
    writeFileSync(bench.copyFile, 'other bytes');
    await refusedUntouched('copy-does-not-open');
    await bench.makeCopy();
    writeFileSync(join(bench.pgTools, 'whole'), '1');
    await refusedUntouched('copy-does-not-open');
    writeFileSync(join(bench.pgTools, 'whole'), '0');
    writeFileSync(join(bench.pgTools, 'list'), 'nothing a copy would say\n');
    await refusedUntouched('copy-does-not-open');
  });

  it('refuses when this computer has no room for it, and says so', async () => {
    bench.tools.copies = () => ({ open: () => Promise.resolve({ state: 'full' }) });
    await refusedUntouched('disk-full');
  });

  it('opens one as PostgreSQL writes it on Windows: no zone behind the time, another line end', async () => {
    const list = join(bench.pgTools, 'list');
    const data = join(bench.pgTools, 'data');
    writeFileSync(list, readFileSync(list, 'utf8').replace(' UTC\n', ' India Standard Time\n'));
    await refusedUntouched('copy-does-not-open');
    writeFileSync(
      list,
      readFileSync(list, 'utf8').replace(' India Standard Time', '').replaceAll('\n', '\r\n'),
    );
    writeFileSync(data, readFileSync(data, 'utf8').replaceAll('\n', '\r\n'));
    await cleanStart(bench.tools);
  });

  it('refuses one it may not read', async () => {
    // A folder in the file's place is what a refused read looks like to the root user too.
    bench.tools.copies = () => ({ open: () => Promise.resolve({ state: 'shut' }) });
    await refusedUntouched('copy-does-not-open');
  });

  it("refuses another project's, and one that lacks a table", async () => {
    await bench.makeCopy({ otherProject: true });
    await refusedUntouched('copy-other-project');
    await bench.makeCopy({ leaveOut: 'audit_partitions.audit_logs_default' });
    expect((await refusedUntouched('copy-incomplete')).message).toContain('audit_logs_default');
  });

  // Whatever the times say: a table without any, a row dated back, a row changed, a row taken away.
  const WRITES = [
    ['a row in a table with no times', `insert into stock_movements values (3, 1, 'x')`],
    [
      'a customer dated before the copy',
      `insert into accounts (created_at) values (now() - interval '9 days')`,
    ],
    ['a changed row', `update stock_movements set qty = 4.51 where id = 1`],
    ['a removed row', `delete from stock_movements where id = 2`],
    ['a line of the log', `insert into audit_partitions.audit_logs_default default values`],
  ] as const;

  it.each(WRITES)(
    'refuses when the database holds something else now: %s',
    async (_, statement) => {
      await bench.admin.unsafe(statement);
      const { message } = await refusedUntouched('written-since-copy');
      expect(message).toMatch(
        /in (public\.(stock_movements|accounts)|audit_partitions\.audit_logs_default)/,
      );
      expect(bench.questions).toHaveLength(2);
    },
  );

  it.each(WRITES)(
    'refuses when that happens while the question stands: %s',
    async (_, statement) => {
      answering('remove', async (question) => {
        await bench.admin.unsafe(statement);
        return agree(question);
      });
      await refusedUntouched('written-since-copy');
      expect((await bench.state()).signIn).toEqual([true, true]);
    },
  );

  it('refuses when work that began before the copy ended only after it', async () => {
    const late = postgres(bench.spec.url, { max: 1 });
    await late.begin(async (tx) => {
      await tx`insert into accounts default values`;
      await bench.makeCopy();
    });
    await late.end();
    await refusedUntouched('written-since-copy');
  });

  it('says that it was a release when one ran behind the question', async () => {
    answering('remove', async (question) => {
      await bench.admin`insert into drizzle.__drizzle_migrations (hash) values ('another')`;
      return agree(question);
    });
    await refusedUntouched('other-migrations');
  });

  it('refuses when a table or a column has come that the copy does not know', async () => {
    await bench.admin`alter table stock_movements add column more int`;
    await refusedUntouched('written-since-copy');
    await bench.makeCopy();
    await bench.admin`create table contacts (id int)`;
    await refusedUntouched('copy-incomplete');
  });

  it('refuses one that grew older than an hour while the question stood', async () => {
    await bench.makeCopy({ startedAgo: 3598, keptAgo: 3597 });
    answering('remove', async (question) => {
      await new Promise((done) => setTimeout(done, 3000));
      return agree(question);
    });
    await refusedUntouched('copy-too-old');
  });

  it('refuses without the PostgreSQL 17 tools', async () => {
    writeFileSync(join(bench.pgTools, 'version'), 'pg_restore (PostgreSQL) 16.9\n');
    await refusedUntouched('tools-missing');
    chmodSync(join(bench.pgTools, 'pg_restore'), 0o644);
    await refusedUntouched('tools-missing');
  });
});

describe('the files', () => {
  it('refuses before the emptying when the store cannot be counted', async () => {
    rmSync(bench.spec.files, { recursive: true });
    await refusedUntouched('files-unreadable');
  });
});

describe('the count and the question', () => {
  it('refuses any answer but the one asked for', async () => {
    for (const typed of ['', 'yes', 'y', 'remove 20 records', 'Remove 21 records']) {
      answering('remove', () => typed);
      await refusedUntouched('not-agreed');
    }
    expect(await bench.state()).toEqual(untouched);
  });

  it('refuses while something still works in a table, and leaves it be', async () => {
    const other = bench.admin;
    await other.unsafe('begin');
    await other.unsafe('update accounts set created_at = created_at');
    await refusedUntouched('database-busy');
    await other.unsafe('rollback');
    expect(await bench.state()).toEqual(untouched);
  });

  it("refuses a database without the app's tables", async () => {
    await bench.admin`drop table sales_orders`;
    await refusedUntouched('not-the-app');
  });
});
