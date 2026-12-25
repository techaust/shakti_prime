import { spawn } from 'node:child_process';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import postgres from 'postgres';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { CleanStartRefused } from '../../src/clean-start/refusal';
import { cleanStart } from '../../src/clean-start/run';
import { PRE_LAUNCH_MARK } from '../../src/database-marks';
import { agree, openBench, type Bench } from './support/clean-start-bench';

// The clean start stopped between any two of its steps, by ending its process at that point as a
// closed window or a power cut does, so nothing it would do on the way out runs. After it the site
// must stay shut (the app's logins cannot sign in, whatever the site answers), the pre-launch mark
// must not be there for the demo data or the load test, and a second run must end it.

const here = dirname(fileURLToPath(import.meta.url));
const child = join(here, 'support/clean-start-child.ts');

let bench: Bench;
beforeEach(async () => {
  bench = await openBench();
});
afterEach(async () => {
  await bench.close();
});

async function runAndKill(at: string): Promise<void> {
  // Not `spawnSync`: the stand-in for the site answers from this process.
  const run = spawn(process.execPath, ['--import', 'tsx', child], {
    cwd: join(here, '../..'),
    stdio: ['ignore', 'inherit', 'pipe'],
    env: {
      ...process.env,
      BENCH: JSON.stringify({
        spec: bench.spec,
        project: bench.project,
        copyLine: bench.copyLine,
        at,
      }),
    },
  });
  let stderr = '';
  run.stderr.on('data', (chunk: Buffer) => (stderr += chunk.toString()));
  const signal = await new Promise((done) =>
    run.on('close', (_code, by) => {
      done(by);
    }),
  );
  expect({ signal, stderr }).toEqual({ signal: 'SIGKILL', stderr: '' });
}

const refused = async () => {
  try {
    await cleanStart(bench.tools);
  } catch (error) {
    if (error instanceof CleanStartRefused) return error;
    throw error;
  }
  throw new Error('no refusal');
};

describe('stopped before the emptying is kept', () => {
  it.each(['asked', 'empty'])('changes nothing (%s), and a new run starts over', async (at) => {
    await runAndKill(at);
    expect(await bench.state()).toEqual({ mark: PRE_LAUNCH_MARK, rows: 2, signIn: [true, true] });
    await cleanStart(bench.tools);
    expect(bench.questions).toHaveLength(4);
    expect(await bench.state()).toEqual({ mark: null, rows: 0, signIn: [true, true] });
  });
});

describe('stopped after it', () => {
  it.each(['emptied', 'signed-out', 'clear', 'migrate', 'seed', 'files', 'problems', 'last'])(
    'leaves the site shut (%s), and a second run ends it',
    async (at) => {
      await runAndKill(at);
      const left = await bench.state();
      expect(left.signIn).toEqual([false, false]);
      expect(left.mark).toMatch(/^shakti clean start under way: /);
      expect(left.rows ?? 0).toBe(0);

      await cleanStart(bench.tools);
      // The project and the agreement; no copy is asked for, since nothing is left to copy.
      const asked = bench.questions.filter((q) => !q.includes('files are gone'));
      expect(asked).toHaveLength(2);
      expect(asked.join()).not.toContain('copy');
      expect(await bench.state()).toEqual({ mark: null, rows: 0, signIn: [true, true] });
    },
  );

  it('refuses the second run while the site serves, with another project typed, or a mark of go-live', async () => {
    await runAndKill('migrate');
    const left = await bench.state();
    const closed = bench.site.reply;
    bench.site.reply = () => ({ status: 200, body: '{}' });
    const serving = await refused();
    expect(serving.code).toBe('site-serves');
    // It says what stands: nothing removed by this run, and the earlier one still to be ended.
    expect(serving.message).toContain('An earlier clean start is still to be ended');
    bench.site.reply = closed;

    const answer = bench.hooks.answer;
    bench.hooks.answer = () => 'another-project';
    expect((await refused()).code).toBe('project-differs');
    bench.hooks.answer = answer;

    await bench.admin.unsafe(`comment on schema public is 'shakti live'`);
    const early = await refused();
    expect(early.code).toBe('live-too-early');
    expect(early.message).toContain('comment on schema public is null');
    expect(early.message).toContain('An earlier clean start is still to be ended');
    expect(bench.steps).toEqual([]);
    expect(await bench.state()).toEqual(left);

    // What it says to do ends it.
    await bench.admin.unsafe('comment on schema public is null');
    await cleanStart(bench.tools);
    expect((await bench.state()).signIn).toEqual([true, true]);
  });

  it('refuses the second run from another release than the first', async () => {
    await runAndKill('seed');
    const database = bench.project.split('/')[1] ?? '';
    const [row] = await bench.admin<{ note: string }[]>`
      select shobj_description(oid, 'pg_database') as note from pg_database
       where datname = current_database()`;
    const other = row?.note.replace(/migrations \w{4}/, 'migrations 0000') ?? '';
    await bench.admin.unsafe(`comment on database ${database} is '${other}'`);
    expect((await refused()).code).toBe('other-migrations');
    expect(bench.steps).toEqual([]);
  });

  /** What a copy that was put back brings: companies that are older than the emptying. */
  const copyPutBack = async () => {
    await bench.admin`update entities set created_at = now() - interval '20 days'`;
    await bench.admin`insert into accounts default values`;
  };

  it('refuses the second run when records are there again: a copy was put back', async () => {
    await runAndKill('seed');
    await copyPutBack();
    expect((await refused()).code).toBe('records-came-back');
    // Before it asks for anything but the project.
    expect(bench.questions).toHaveLength(1);
    expect(bench.steps).toEqual([]);
    expect((await bench.state()).rows).toBe(1);
    // A record alone that is older says the same: a copy without its companies.
    await bench.admin`update entities set created_at = now()`;
    await bench.admin`update accounts set created_at = now() - interval '2 days'`;
    expect((await refused()).code).toBe('records-came-back');
  });

  it("names what the owner's own login wrote since, asks for its number, and ends it", async () => {
    await runAndKill('seed');
    await bench.admin`insert into users default values`;
    await bench.admin`insert into stock_movements values (9, 1, 'x'), (10, 1, 'y')`;
    const answer = bench.hooks.answer;
    bench.hooks.answer = (question) =>
      question.includes('remove') ? 'remove 2 records' : (answer?.(question) ?? '');
    expect((await refused()).code).toBe('not-agreed');
    expect(bench.lines.join('\n')).toMatch(
      /by the owner's own login[^]*public\.stock_movements: 2\n {2}public\.users: 1\n {2}All records together: 3/,
    );
    expect(bench.steps).toEqual([]);
    bench.hooks.answer = answer;
    await cleanStart(bench.tools);
    expect(bench.questions.join()).toContain('type: remove 3 records');
    expect(await bench.state()).toEqual({ mark: null, rows: 0, signIn: [true, true] });
  });

  it('says where its copy is kept for 30 days, not where it goes after a day', async () => {
    await runAndKill('seed');
    await cleanStart(bench.tools);
    expect(bench.lines.join('\n')).toMatch(/Its copy is clean-start\/local\/\S+\.dump\./);
  });

  it('is ended by the run it asks for when somebody was invited before its end', async () => {
    const worked = bench.hooks.worked;
    bench.hooks.worked = async (step) => {
      if (step === 'seed') await bench.admin`insert into users default values`;
      await worked?.(step);
    };
    expect((await refused()).code).toBe('not-first-day');
    bench.hooks.worked = worked;
    // It said to start again, and that ends it.
    await cleanStart(bench.tools);
    expect((await bench.state()).signIn).toEqual([true, true]);
  });

  it.each(['the mark set over it', 'no comment', 'the go-live words'])(
    'says that the note is gone when it was written over or taken off: %s',
    async (how) => {
      await runAndKill('migrate');
      const database = bench.project.split('/')[1] ?? '';
      await bench.admin.unsafe(
        `comment on database ${database} is ${how === 'the mark set over it' ? `'${PRE_LAUNCH_MARK}'` : 'null'}`,
      );
      if (how === 'the go-live words') {
        await bench.admin.unsafe(`comment on schema public is 'shakti live'`);
      }
      const error = await refused();
      expect(error.code).toBe('note-gone');
      expect(error.message).toContain('a clean start was stopped in the middle');
      expect(bench.steps).toEqual([]);
    },
  );

  it('is ended after a migration that failed, whose empty table the migrator leaves behind', async () => {
    const migrate = bench.tools.work.migrate;
    bench.tools.work.migrate = async () => {
      await bench.admin.unsafe(`create schema drizzle;
        create table drizzle.__drizzle_migrations (id serial primary key, hash text not null, created_at bigint)`);
      throw new Error('a migration failed');
    };
    expect((await refused()).code).toBe('work-failed');
    bench.tools.work.migrate = migrate;
    await cleanStart(bench.tools);
    expect(await bench.state()).toEqual({ mark: null, rows: 0, signIn: [true, true] });
  });

  it('says that a run is still open when a release, or the last statement of a dead run, holds it', async () => {
    await runAndKill('migrate');
    await bench.admin`select pg_advisory_lock(hashtext('shakti.migrate'))`;
    const error = await refused();
    await bench.admin`select pg_advisory_unlock(hashtext('shakti.migrate'))`;
    expect(error.code).toBe('release-running');
    expect(error.message).toContain('An earlier clean start is still to be ended');
  });

  it('refuses the second run for any work at all, in a table that is not shown by name', async () => {
    await runAndKill('seed');
    await bench.admin`update entities set created_at = now() - interval '20 days'`;
    await bench.admin`insert into stock_movements values (9, 1, 'x')`;
    const error = await refused();
    expect(error.code).toBe('records-came-back');
    expect(error.message).toContain('public.stock_movements');
  });

  it('refuses the second run when a record or the site comes back while its question stands', async () => {
    await runAndKill('seed');
    const answer = bench.hooks.answer;
    const closed = bench.site.reply;
    const meanwhile = (happens: () => unknown) => {
      bench.hooks.answer = async (question) => {
        if (question.includes('finish')) await happens();
        return (await answer?.(question)) ?? '';
      };
    };
    meanwhile(() => (bench.site.reply = () => ({ status: 200, body: '{}' })));
    expect((await refused()).code).toBe('site-serves');
    expect(bench.steps).toEqual([]);
    bench.site.reply = closed;
    meanwhile(() => bench.admin`insert into accounts default values`);
    expect((await refused()).code).toBe('written-behind');
    expect(bench.steps).toEqual([]);
    expect((await bench.state()).rows).toBe(1);
    meanwhile(copyPutBack);
    expect((await refused()).code).toBe('records-came-back');
    expect(bench.steps).toEqual([]);
  });

  it('refuses the second run when the note is not whole', async () => {
    await runAndKill('migrate');
    await bench.admin.unsafe(
      `comment on database ${bench.project.split('/')[1] ?? ''} is 'shakti clean start under way: '`,
    );
    expect((await refused()).code).toBe('other-mark');
  });
});

describe('the end of the run', () => {
  it('stays shut, the note standing, when the database is not as on the first day', async () => {
    bench.hooks.problems = () => ['the seed is not whole'];
    const error = await refused();
    expect(error.code).toBe('not-first-day');
    expect(error.message).toContain('the seed is not whole');
    // The files, which no copy holds, are not asked for before the database is good.
    expect(bench.questions.join()).not.toContain('files are gone');
    expect(error.message).toContain('The database is emptied, and the site must stay shut');
    expect((await bench.state()).signIn).toEqual([false, false]);
    bench.hooks.problems = () => [];
    await cleanStart(bench.tools);
    expect(await bench.state()).toEqual({ mark: null, rows: 0, signIn: [true, true] });
  });

  it('stays shut when the site was opened before the end', async () => {
    const worked = bench.hooks.worked;
    const closed = bench.site.reply;
    bench.hooks.worked = (step) => {
      if (step === 'seed') bench.site.reply = () => ({ status: 200, body: '{}' });
      return worked?.(step);
    };
    expect((await refused()).code).toBe('site-serves');
    expect((await bench.state()).signIn).toEqual([false, false]);
    bench.site.reply = closed;
    bench.hooks.worked = worked;
    await cleanStart(bench.tools);
    expect((await bench.state()).mark).toBeNull();
  });

  it('stays shut while a file is left, asks three times, and a second run ends it', async () => {
    const answer = bench.hooks.answer;
    let asked = 0;
    const asks: string[] = [];
    bench.hooks.answer = (question) => {
      if (!question.includes('files are gone')) return answer?.(question) ?? '';
      asked += 1;
      asks.push(question);
      return agree(question);
    };
    const error = await refused();
    expect(error.code).toBe('files-left');
    expect(error.message).toContain('The database is emptied, and the site must stay shut');
    expect(asked).toBe(3);
    // A rehearsal names its own folder, never the group's bucket.
    expect(`${asks.join()}${error.message}`).toContain(bench.spec.files);
    expect(`${asks.join()}${error.message}`).not.toMatch(/S3|shakti-prime-production/);
    expect(bench.lines.join('\n')).toContain('Files in the store: 1.');
    expect((await bench.state()).signIn).toEqual([false, false]);
    bench.hooks.answer = answer;
    await cleanStart(bench.tools);
    expect((await bench.state()).mark).toBeNull();
  });

  it('stays shut when a mark of go-live or a record appears before the end', async () => {
    const worked = bench.hooks.worked;
    const afterSeed = (statement: string) => {
      bench.hooks.worked = async (step) => {
        if (step === 'seed') await bench.admin.unsafe(statement);
        await worked?.(step);
      };
    };
    afterSeed('insert into accounts default values');
    const error = await refused();
    expect(error.code).toBe('not-first-day');
    expect(error.message).toContain('it holds records already');
    await bench.admin`delete from accounts`;
    afterSeed(`comment on schema public is 'shakti live'`);
    expect((await refused()).code).toBe('live-too-early');
    expect((await bench.state()).signIn).toEqual([false, false]);
  });

  // While the run waits for the files to go, which can take long.
  it.each([
    ['a table', 'create table public.by_hand (id int)', 'stranger'],
    ['a function', "create function by_hand() returns int language sql as 'select 1'", 'stranger'],
    ['a schema', 'create schema by_hand', 'stranger'],
    [
      'a migration of another release',
      `insert into drizzle.__drizzle_migrations (hash) values ('another')`,
      'other-migrations',
    ],
    [
      'a migration that is missing',
      'delete from drizzle.__drizzle_migrations where id = 1',
      'other-migrations',
    ],
  ])('does not end as a first day with %s in it', async (_what, statement, code) => {
    const answer = bench.hooks.answer;
    bench.hooks.answer = async (question) => {
      if (question.includes('files are gone')) await bench.admin.unsafe(statement);
      return (await answer?.(question)) ?? '';
    };
    const error = await refused();
    expect(error.code).toBe(code);
    expect(error.message).toContain('The database is emptied, and the site must stay shut');
    expect((await bench.state()).signIn).toEqual([false, false]);
  });

  it('holds every table from the last count to the emptying, so nobody can write in between', async () => {
    const empty = bench.tools.work.empty;
    let written: unknown;
    bench.tools.work.empty = async (tx) => {
      written = await bench.admin
        .begin(async (other) => {
          await other`set local lock_timeout = '200ms'`;
          await other`insert into accounts default values`;
          return 'written';
        })
        .catch((error: unknown) => (error as { code?: unknown }).code);
      await empty(tx);
    };
    await cleanStart(bench.tools);
    expect(written).toBe('55P03');
  });

  it("ends the app's open sessions before it starts again", async () => {
    const [role = ''] = bench.spec.loginRoles;
    const url = new URL(bench.spec.url);
    url.username = role;
    url.password = 'bench-login-password';
    const session = postgres(url.href, { max: 1, idle_timeout: 0 });
    await session`select 1`;
    await cleanStart(bench.tools);
    const [left] = await bench.admin<{ n: number }[]>`
      select count(*)::int as n from pg_stat_activity where usename = ${role}`;
    expect(left?.n).toBe(0);
    await session.end();
  });

  it.each(['clear', 'migrate', 'seed'] as const)(
    'stays shut when a step fails (%s), says so without its words, and a second run ends it',
    async (step) => {
      const work = { ...bench.tools.work };
      bench.tools.work[step] = () => Promise.reject(new Error('made-up words with a secret'));
      const error = await refused();
      expect(error.code).toBe('work-failed');
      expect(error.message).not.toContain('secret');
      expect(error.message).toContain('The database is emptied, and the site must stay shut');
      expect((await bench.state()).signIn).toEqual([false, false]);
      bench.tools.work = work;
      await cleanStart(bench.tools);
      expect(await bench.state()).toEqual({ mark: null, rows: 0, signIn: [true, true] });
    },
  );

  it('goes no further once its session is lost, and says so when another run ended it', async () => {
    const lose = async () => {
      await bench.admin`select pg_terminate_backend(pid) from pg_stat_activity
         where datname = current_database() and application_name = 'shakti-clean-start'`;
      await new Promise((done) => setTimeout(done, 200));
    };
    const other = { ...bench.tools, work: { ...bench.tools.work } };
    const migrate = bench.tools.work.migrate;
    bench.tools.work.migrate = async () => {
      await migrate();
      await lose();
      await cleanStart(other);
    };
    const error = await refused();
    expect(['connection-changed', 'database-unreadable']).toContain(error.code);
    expect(error.message).toContain('Whether another run has ended this since is not known');
    // The other run's five steps alone, after this one's two: this one did not seed.
    expect(bench.steps).toEqual([
      ...['empty', 'clear', 'migrate'],
      ...['empty', 'clear', 'migrate', 'seed', 'problems', 'problems'],
    ]);
    expect((await bench.state()).signIn).toEqual([true, true]);
  });

  it('does not start the migrations once its session is lost', async () => {
    const clear = bench.tools.work.clear;
    bench.tools.work.clear = async (transaction) => {
      await clear(transaction);
      await bench.admin`select pg_terminate_backend(pid) from pg_stat_activity
         where datname = current_database() and application_name = 'shakti-clean-start'`;
      await new Promise((done) => setTimeout(done, 200));
    };
    expect(['connection-changed', 'database-unreadable']).toContain((await refused()).code);
    expect(bench.steps).toEqual(['empty', 'clear']);
  });

  it('says that nothing is left to do when another run took the note off', async () => {
    const worked = bench.hooks.worked;
    bench.hooks.worked = async (step) => {
      if (step === 'seed') {
        const database = bench.project.split('/')[1] ?? '';
        await bench.admin.unsafe(`comment on database ${database} is null`);
        await bench.admin.unsafe(
          `comment on schema public is 'shakti: started fresh on 01-01-2026'`,
        );
      }
      await worked?.(step);
    };
    expect((await refused()).message).toContain('nothing is left to do');
  });

  it('does not take a note that is gone for an end', async () => {
    const worked = bench.hooks.worked;
    bench.hooks.worked = async (step) => {
      if (step === 'seed') {
        await bench.admin.unsafe(
          `comment on database ${bench.project.split('/')[1] ?? ''} is null`,
        );
      }
      await worked?.(step);
    };
    const error = await refused();
    expect(error.code).toBe('no-mark');
    expect(error.message).toContain("this run's note was taken off by hand");
    expect(error.message).not.toContain('nothing is left to do');
    expect((await bench.state()).signIn).toEqual([false, false]);
  });

  it('changes nothing when the emptying itself fails', async () => {
    bench.tools.work.empty = async (tx) => {
      await tx`drop table payments`;
      throw new Error('made-up');
    };
    expect((await refused()).message).toContain('Nothing was changed.');
    expect(await bench.state()).toEqual({ mark: PRE_LAUNCH_MARK, rows: 2, signIn: [true, true] });
  });

  it('stops, all put back, when what empties leaves a record behind', async () => {
    bench.tools.work.empty = () => Promise.resolve();
    const error = await refused();
    expect(error.code).toBe('records-left');
    expect(await bench.state()).toEqual({ mark: PRE_LAUNCH_MARK, rows: 2, signIn: [true, true] });
  });
});
