import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { makeRoom } from '../../src/clean-start/back';
import { CleanStartRefused, type RefusalCode } from '../../src/clean-start/refusal';
import { cleanStart } from '../../src/clean-start/run';
import { openBench, type Bench } from './support/clean-start-bench';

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
    await refused('records-came-back');
    bench.hooks.answer = answer;
    bench.questions.length = 0;
    await refused('records-came-back');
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
