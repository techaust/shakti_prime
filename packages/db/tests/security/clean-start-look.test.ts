import { mkdirSync, renameSync, unlinkSync, writeFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import postgres from 'postgres';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { APP_SCHEMAS } from '../../src/app-schemas';
import { lookAhead } from '../../src/clean-start/look';
import { cleanStart } from '../../src/clean-start/run';
import { requireEnv } from '../../src/env';
import { openBench, type Bench } from './support/clean-start-bench';
import { cuttingProxy } from './support/cutting-proxy';
import { databaseSnapshot } from './support/database-snapshot';

// The look at the clean start: it says everything the run would refuse for, all of it at once, and
// leaves the database, line for line, as it found it.

let bench: Bench;
beforeEach(async () => {
  bench = await openBench();
});
afterEach(async () => {
  await bench.close();
});

const whole = () => databaseSnapshot(bench.admin, [...APP_SCHEMAS, 'auth'], 'exact');
const look = async () => (await lookAhead(bench.tools)).map(({ code }) => code);
const spoken = () => bench.lines.join('\n');

describe('the look on the database the migrations made', () => {
  it('knows everything there, may do everything, and changes nothing', async () => {
    const url = new URL(requireEnv('DATABASE_URL_MIGRATOR'));
    url.hostname = '127.0.0.1';
    bench.tools.env = { ...bench.tools.env, DATABASE_URL_MIGRATOR: url.href };
    bench.hooks.answer = () => `127.0.0.1:${url.port}${url.pathname}`;
    const sql = postgres(url.href, { max: 1, onnotice: () => undefined });
    try {
      const before = await databaseSnapshot(sql, APP_SCHEMAS, 'exact');
      expect(before.length).toBeGreaterThan(5000);
      // The app's own logins, on a database that carries no mark: that alone would stop a run.
      delete bench.tools.loginRoles;
      bench.tools.rehearsal = true;
      const found = await look();
      expect(found.filter((code) => code !== 'stranger')).toEqual(['no-mark']);
      expect(spoken().match(/the login \w+/g) ?? []).toEqual(
        bench.spec.loginRoles.map((role) => `the login ${role}`),
      );
      expect(await databaseSnapshot(sql, APP_SCHEMAS, 'exact')).toEqual(before);
    } finally {
      await sql.end();
    }
  });
});

describe('the look', () => {
  it('finds nothing where the run would go through, shows the count, and changes nothing', async () => {
    const before = await whole();
    expect(before.length).toBeGreaterThan(60);
    expect(await look()).toEqual([]);
    expect(await whole()).toEqual(before);
    // The project, and whether a copy is to be opened too; no agreement.
    expect(bench.questions).toHaveLength(2);
    expect(spoken()).toContain('No copy was named, so none was opened.');
    expect(bench.steps).toEqual([]);
    expect(spoken()).toContain('Customers: 2, the last made by Demo Ravi');
    expect(spoken()).toContain('Nothing here would stop the clean start now.');
    expect(spoken()).toContain('This was a look. Nothing was changed.');
    // And the run goes through.
    await cleanStart(bench.tools);
  });

  it('says all of it, not the first alone, and still changes nothing', async () => {
    const database = bench.project.split('/')[1] ?? '';
    await bench.admin.unsafe(`comment on database ${database} is 'another mark'`);
    await bench.admin.unsafe('create table public.notes_by_hand (id int)');
    await bench.admin.unsafe('create schema by_hand');
    bench.site.reply = () => ({ status: 200, body: '{}' });
    bench.tools.loginRoles = [...bench.spec.loginRoles, 'supabase_admin'];
    bench.tools.env = {
      ...bench.tools.env,
      BOS_ENVIRONMENT: 'production',
      QSTASH_TOKEN: 'made-up',
    };
    writeFileSync(join(bench.pgTools, 'version'), 'pg_restore (PostgreSQL) 16.9\n');
    bench.tools.files = () => ({ empty: '', left: () => Promise.reject(new Error('made-up')) });
    const before = await whole();
    expect(await look()).toEqual([
      'environment-named',
      'app-settings',
      'tools-missing',
      'work-failed',
      'other-mark',
      'stranger',
      'rights-missing',
      'site-serves',
    ]);
    expect(await whole()).toEqual(before);
    expect(spoken()).toContain('Reasons: 8.');
    // Everything unknown is named, not the first few.
    expect(spoken()).toMatch(/the schema by_hand.*public\.notes_by_hand/);
  });

  it('opens nothing without a person, and says what it could not look at', async () => {
    bench.tools.terminal.isPerson = false;
    bench.tools.env = { ...bench.tools.env, CI: 'true', DATABASE_URL_READER: 'made up' };
    expect(await look()).toEqual(['no-person', 'automated', 'address-unreadable']);
    expect(bench.questions).toEqual([]);
    expect(bench.site.asked).toBe(0);
    expect(spoken()).toContain('Not looked at, because of the above: the project, the database');
  });

  it('opens nothing when the project is not the one typed', async () => {
    bench.hooks.answer = () => 'another-project';
    expect(await look()).toEqual(['project-differs']);
    expect(bench.site.asked).toBe(0);
  });

  it("holds none of the run's locks and no transaction open while it asks the site", async () => {
    const held: unknown[] = [];
    const ask = bench.tools.fetch;
    bench.tools.fetch = async (...request) => {
      held.push(
        ...(await bench.admin`
          select a.state, (select count(*)::int from pg_locks l where l.pid = a.pid) as locks
            from pg_stat_activity a
           where a.application_name = 'shakti-clean-start' and a.datname = current_database()`),
      );
      return ask(...request);
    };
    expect(await look()).toEqual([]);
    expect(held[0]).toEqual({ state: 'idle', locks: 0 });
  });

  it('sees a run and a release that work now, and does not stop either', async () => {
    let seen: string[] = [];
    const answer = bench.hooks.answer;
    let looked = false;
    bench.hooks.answer = async (question) => {
      if (question.includes('remove') && !looked) {
        looked = true;
        await bench.admin`select pg_advisory_lock(hashtext('shakti.migrate'))`;
        seen = await look();
        await bench.admin`select pg_advisory_unlock(hashtext('shakti.migrate'))`;
      }
      return (await answer?.(question)) ?? '';
    };
    await cleanStart(bench.tools);
    expect(seen).toEqual(['someone-else', 'release-running']);
    expect((await bench.state()).mark).toBeNull();
  });

  it('says that an earlier run is still to be ended, and when records came back', async () => {
    bench.tools.work.migrate = () => Promise.reject(new Error('made-up'));
    await cleanStart(bench.tools).catch(() => undefined);
    bench.lines.length = 0;
    expect(await look()).toEqual([]);
    expect(spoken()).toContain('An earlier clean start was stopped in the middle');
    // Written since, by the owner's own login: the next run asks for its number.
    await bench.admin`create table accounts (id int, created_at timestamptz default now())`;
    await bench.admin`insert into accounts values (1)`;
    expect(await look()).toEqual([]);
    expect(spoken()).toMatch(/by the owner's own login[^]*public\.accounts: 1/);
    await bench.admin`update accounts set created_at = now() - interval '20 days'`;
    expect(await look()).toEqual(['records-came-back']);
  });

  it('refuses where the run would: no company, a hold, and what stands on the app from outside', async () => {
    await bench.admin.unsafe(
      'create schema auth; create view auth.by_hand as select id from public.accounts',
    );
    await bench.admin`insert into feature_flags values ('files.legal_hold', null, true)`;
    await bench.admin`delete from entities`;
    expect(await look()).toEqual(['stranger', 'legal-hold', 'not-the-app']);
    expect(spoken()).toContain('the view auth.by_hand');
  });

  it('ends in words, whatever times and dates the database holds', async () => {
    const database = bench.project.split('/')[1] ?? '';
    await bench.admin`insert into accounts (created_at) values ('infinity')`;
    await bench.admin.unsafe(`alter database ${database} set datestyle to 'SQL, DMY'`);
    expect(await look()).toEqual([]);
    expect(spoken()).toContain('Customers: 3, the last made by Demo Ravi');
  });

  it('says so when its connection is lost, once, and asks nothing more of the database', async () => {
    const proxy = await cuttingProxy(bench.spec.url, 'max_locks_per_transaction', 'begin');
    bench.tools.env = { ...bench.tools.env, DATABASE_URL_MIGRATOR: proxy.url };
    bench.project = `${new URL(proxy.url).host}${new URL(proxy.url).pathname}`;
    proxy.arm();
    const from = Date.now();
    expect(await look()).toEqual(['database-unreadable']);
    expect(Date.now() - from).toBeLessThan(10_000);
    expect(spoken()).toContain('Reasons: 1.');
    expect(spoken()).toContain('Not looked at, because of the above: whatever stands');
    await proxy.close();
  });

  it('opens a copy when one is named, one that goes after a day too, and says how old it is', async () => {
    await bench.makeCopy({ startedAgo: 9000, keptAgo: 8900 });
    bench.lookLine = bench.copyLine;
    expect(await look()).toEqual([]);
    expect(spoken()).toContain('The copy opens and is whole.');
    expect(spoken()).toContain('the clean start itself needs a new one');

    // Not yet kept for 30 days: a copy like any other, as it is a week before.
    const [, key = ''] = /Kept (\S+),/.exec(bench.copyLine) ?? [];
    const first = join(bench.spec.copies, key);
    mkdirSync(dirname(first), { recursive: true });
    renameSync(bench.copyFile, first);
    expect(await look()).toEqual([]);

    writeFileSync(join(bench.pgTools, 'whole'), '1');
    expect(await look()).toEqual(['copy-does-not-open']);
    writeFileSync(join(bench.pgTools, 'whole'), '0');
    unlinkSync(first);
    expect(await look()).toEqual(['copy-missing']);
    bench.lookLine = 'made up';
    expect(await look()).toEqual(['copy-not-named']);
    await bench.makeCopy({ otherProject: true });
    bench.lookLine = bench.copyLine;
    expect(await look()).toEqual(['copy-other-project']);
  });
});
