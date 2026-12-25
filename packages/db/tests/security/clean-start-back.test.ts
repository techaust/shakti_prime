import { readFileSync, unlinkSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { makeRoom } from '../../src/clean-start/back';
import { CleanStartRefused, type RefusalCode } from '../../src/clean-start/refusal';
import { cleanStart } from '../../src/clean-start/run';
import { PRE_LAUNCH_MARK } from '../../src/database-marks';
import { openBench, type Bench } from './support/clean-start-bench';
import { cuttingProxy } from './support/cutting-proxy';

// The way back from a clean start: room is made for its copy, and only in a database that a clean
// start emptied and in which nobody has written since.

let bench: Bench;
beforeEach(async () => {
  bench = await openBench();
});
afterEach(async () => {
  await bench.close();
});

const refused = async (code: RefusalCode) => {
  const error: unknown = await makeRoom(bench.tools).then(
    () => undefined,
    (e: unknown) => e,
  );
  if (!(error instanceof CleanStartRefused)) throw new Error('no refusal', { cause: error });
  expect(error.code).toBe(code);
  return error;
};
const tables = async () => {
  const [row] = await bench.admin<{ n: number }[]>`
    select count(*)::int as n from pg_tables where schemaname = 'public'`;
  return row?.n;
};

describe('making room for the copy', () => {
  it('removes the empty tables after a clean start, bars the logins and says what comes next', async () => {
    await cleanStart(bench.tools);
    bench.steps.length = 0;
    await makeRoom(bench.tools);
    expect(bench.steps).toEqual(['clear']);
    expect(await tables()).toBe(0);
    expect((await bench.state()).signIn).toEqual([false, false]);
    expect(bench.lines.join('\n')).toContain('Put the copy back now');
    // Cut off in the middle, or started again, it goes on.
    await makeRoom(bench.tools);
  });

  it('does so for a clean start that was stopped, too', async () => {
    bench.tools.work.migrate = () => Promise.reject(new Error('made-up'));
    await cleanStart(bench.tools).catch(() => undefined);
    await makeRoom(bench.tools);
    expect(await tables()).toBe(0);
  });

  it('refuses a database that no clean start emptied, whatever its marks', async () => {
    const before = await bench.state();
    expect((await refused('not-emptied')).message).toContain('Nothing was changed.');
    await bench.admin.unsafe(`comment on schema public is 'shakti live: the group works here'`);
    await refused('live');
    await bench.admin.unsafe('comment on schema public is null');
    await bench.admin.unsafe(`comment on database ${bench.project.split('/')[1] ?? ''} is null`);
    await refused('no-mark');
    expect(bench.steps).toEqual([]);
    expect(await bench.state()).toEqual({ ...before, mark: null });
  });

  it('opens the copy first: without one that is there and whole, nothing is touched', async () => {
    await cleanStart(bench.tools);
    bench.steps.length = 0;
    const answer = bench.hooks.answer;
    const line = bench.copyLine;
    const naming = (typed: string) => {
      bench.hooks.answer = (question) =>
        question.includes('Paste') ? typed : (answer?.(question) ?? '');
    };
    naming('');
    await refused('copy-not-named');
    naming(line.replace(/SHA-256 \w{8}/, 'SHA-256 00000000'));
    await refused('copy-does-not-open');
    const whole = readFileSync(bench.copyFile);
    writeFileSync(bench.copyFile, 'other bytes');
    naming(line);
    await refused('copy-does-not-open');
    writeFileSync(bench.copyFile, whole);
    writeFileSync(join(bench.pgTools, 'whole'), '1');
    await refused('copy-does-not-open');
    writeFileSync(join(bench.pgTools, 'whole'), '0');
    unlinkSync(bench.copyFile);
    await refused('copy-missing');
    expect(bench.questions.join()).not.toContain('make room');
    expect(bench.steps).toEqual([]);
    expect((await bench.state()).signIn).toEqual([true, true]);
    expect(await tables()).toBeGreaterThan(5);
  });

  it('takes the copy of this clean start alone: the one the note names, or one of its day', async () => {
    const own = bench.copyLine;
    await bench.makeCopy({ keptAgo: 50 });
    const other = bench.copyLine;
    bench.copyLine = own;
    bench.tools.work.migrate = () => Promise.reject(new Error('made-up'));
    await cleanStart(bench.tools).catch(() => undefined);
    bench.copyLine = other;
    expect((await refused('copy-of-another-run')).message).toContain('clean-start/local/');
    bench.copyLine = own;
    await makeRoom(bench.tools);

    // After an end only the day is left to tell.
    await bench.admin.unsafe(`comment on database ${bench.project.split('/')[1] ?? ''} is null`);
    await bench.admin.unsafe(`comment on schema public is 'shakti: started fresh on 01-01-2026'`);
    bench.copyLine = other;
    await refused('copy-of-another-run');
  });

  it('takes a copy that is older than an hour: weeks may lie between', async () => {
    await bench.makeCopy();
    await cleanStart(bench.tools);
    await bench.makeCopy({ startedAgo: 9000, keptAgo: 8900 });
    await makeRoom(bench.tools);
    expect(bench.lines.join('\n')).toContain('The copy opens and is whole.');
  });

  it('says that somebody has begun to work once a record is there after an ended clean start', async () => {
    await cleanStart(bench.tools);
    await bench.admin`insert into users default values`;
    const error = await refused('work-begun');
    expect(error.message).toContain('public.users');
    expect(error.message).not.toContain('a copy was put back');
    // A copy that was put back already is called so.
    await bench.admin`update entities set created_at = now() - interval '20 days'`;
    await refused('records-came-back');
  });

  it("removes what the owner's own login wrote behind the note, once its number is typed", async () => {
    bench.tools.work.seed = () => Promise.reject(new Error('made-up'));
    await cleanStart(bench.tools).catch(() => undefined);
    await bench.admin`insert into users default values`;
    bench.steps.length = 0;
    const answer = bench.hooks.answer;
    bench.hooks.answer = (question) =>
      question.includes('remove') ? 'yes' : (answer?.(question) ?? '');
    await refused('not-agreed');
    expect(bench.steps).toEqual([]);
    // One more behind the question is not removed under the old number.
    bench.hooks.answer = async (question) => {
      if (question.includes('make room')) await bench.admin`insert into users default values`;
      return (await answer?.(question)) ?? '';
    };
    await refused('written-behind');
    expect(bench.steps).toEqual([]);
    bench.hooks.answer = answer;
    await makeRoom(bench.tools);
    expect(bench.questions.join()).toContain('type: remove 2 records');
    expect(await tables()).toBe(0);
  });

  it('refuses what nobody here knows, and names it', async () => {
    await cleanStart(bench.tools);
    bench.steps.length = 0;
    await bench.admin.unsafe('create table public.by_hand (id int)');
    expect((await refused('stranger')).message).toContain('public.by_hand');
    expect(bench.steps).toEqual([]);
    expect((await bench.state()).signIn).toEqual([true, true]);
  });

  it('asks the marks and the site again behind the question', async () => {
    await cleanStart(bench.tools);
    bench.steps.length = 0;
    const answer = bench.hooks.answer;
    const meanwhile = (happens: () => unknown) => {
      bench.hooks.answer = async (question) => {
        if (question.includes('make room')) await happens();
        return (await answer?.(question)) ?? '';
      };
    };
    const closed = bench.site.reply;
    meanwhile(() => (bench.site.reply = () => ({ status: 200, body: '{}' })));
    await refused('site-serves');
    bench.site.reply = closed;
    meanwhile(() =>
      bench.admin.unsafe(`comment on schema public is 'shakti live: the group works here'`),
    );
    await refused('live');
    expect(bench.steps).toEqual([]);
    expect((await bench.state()).signIn).toEqual([true, true]);
  });

  it('does not say that nothing was changed when the answer to its first change is lost', async () => {
    await cleanStart(bench.tools);
    bench.steps.length = 0;
    // The connection goes as the logins are barred: kept or not, nobody here can tell.
    const proxy = await cuttingProxy(bench.spec.url, 'COMMIT', 'nologin');
    bench.tools.env = { ...bench.tools.env, DATABASE_URL_MIGRATOR: proxy.url };
    bench.project = `${new URL(proxy.url).host}${new URL(proxy.url).pathname}`;
    const answer = bench.hooks.answer;
    bench.hooks.answer = (question) => {
      if (question.includes('make room')) proxy.arm();
      return answer?.(question) ?? '';
    };
    const error = await refused('database-unreadable');
    await proxy.close();
    expect((await bench.state()).signIn).toEqual([false, false]);
    expect(error.message).not.toContain('Nothing was changed.');
    expect(error.message).toContain("Whether the app's logins are barred now is not known");
  });

  it('says that the note is gone when a stopped run lost it', async () => {
    bench.tools.work.seed = () => Promise.reject(new Error('made-up'));
    await cleanStart(bench.tools).catch(() => undefined);
    const database = bench.project.split('/')[1] ?? '';
    await bench.admin.unsafe(`comment on database ${database} is '${PRE_LAUNCH_MARK}'`);
    expect((await refused('note-gone')).message).not.toContain('a database that is whole');
  });

  it('refuses as soon as one record of anybody’s is there, before the question and behind it', async () => {
    await cleanStart(bench.tools);
    bench.steps.length = 0;
    const answer = bench.hooks.answer;
    bench.hooks.answer = async (question) => {
      if (question.includes('make room')) {
        await bench.admin`insert into stock_movements values (1, 1, 'x')`;
      }
      return (await answer?.(question)) ?? '';
    };
    await refused('work-begun');
    bench.hooks.answer = answer;
    bench.questions.length = 0;
    await refused('work-begun');
    // Before it asks for more than the project.
    expect(bench.questions).toHaveLength(1);
    expect(bench.steps).toEqual([]);
    expect((await bench.state()).signIn).toEqual([true, true]);
  });

  it('refuses while the site serves, without a person, with another project or other words', async () => {
    await cleanStart(bench.tools);
    bench.steps.length = 0;
    const closed = bench.site.reply;
    bench.site.reply = () => ({ status: 200, body: '{}' });
    await refused('site-serves');
    bench.site.reply = closed;
    const answer = bench.hooks.answer;
    bench.hooks.answer = (question) =>
      question.includes('make room') ? 'yes' : (answer?.(question) ?? '');
    await refused('not-agreed');
    bench.hooks.answer = () => 'another-project';
    await refused('project-differs');
    bench.tools.terminal.isPerson = false;
    await refused('no-person');
    expect(bench.steps).toEqual([]);
    expect(await tables()).toBeGreaterThan(5);
  });
});
