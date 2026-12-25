import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { cleanStart } from '../../src/clean-start/run';
import { PRE_LAUNCH_MARK } from '../../src/database-marks';
import {
  assertGroupNotStarted,
  assertMadeUpDataOnly,
  NotForMadeUpData,
} from '../../src/made-up-data';
import { openBench, type Bench } from './support/clean-start-bench';

// The demo data, the stock audit's rehearsal and the load seed ask the database itself.

let bench: Bench;
beforeEach(async () => {
  bench = await openBench();
});
afterEach(async () => {
  await bench.close();
});

const refused = async (url = bench.spec.url) => {
  const error: unknown = await assertMadeUpDataOnly(url).then(
    () => undefined,
    (e: unknown) => e,
  );
  expect(error).toBeInstanceOf(NotForMadeUpData);
  return (error as Error).message;
};
const mark = (text: string | null) =>
  bench.admin.unsafe(
    `comment on database ${bench.project.split('/')[1] ?? ''} is ${text === null ? 'null' : `'${text}'`}`,
  );

describe('a database asked whether it takes made-up data', () => {
  it('says yes with the mark, to the app’s own login too', async () => {
    await assertMadeUpDataOnly(bench.spec.url);
    const asApp = new URL(bench.spec.url);
    asApp.username = bench.spec.loginRoles[0] ?? '';
    asApp.password = 'bench-login-password';
    await assertMadeUpDataOnly(asApp.href);
  });

  it('says no without it, with another, and beside a mark of go-live', async () => {
    for (const text of [null, `${PRE_LAUNCH_MARK}.`, PRE_LAUNCH_MARK.toUpperCase()]) {
      await mark(text);
      expect(await refused()).toContain('does not say');
    }
    await mark(PRE_LAUNCH_MARK);
    await bench.admin.unsafe(`comment on schema public is 'shakti live: the group works here'`);
    await refused();
  });

  it('says no from the clean start on, whatever is marked again by hand', async () => {
    await cleanStart(bench.tools);
    await refused();
    await mark(PRE_LAUNCH_MARK);
    await refused();
  });

  it('is refused when it cannot be asked, with no address in the words', async () => {
    const wrong = new URL(bench.spec.url);
    wrong.password = 'a-wrong-made-up-password';
    const message = await refused(wrong.href);
    expect(message).toContain('could not be asked');
    expect(message).not.toMatch(/made-up-password|127\.0\.0\.1/);
  });
});

// A database at an address of this machine carries no pre-launch mark; a tunnel to production, or a
// copy of it, carries the mark of go-live.
describe('a database asked whether the group works in it', () => {
  const asked = () => assertGroupNotStarted(bench.spec.url);

  it('says no with the pre-launch mark, with none and with other words', async () => {
    for (const text of [PRE_LAUNCH_MARK, null, 'the slot of a slice']) {
      await mark(text);
      await asked();
    }
  });

  it('says yes from the mark of go-live on, whatever else is marked', async () => {
    await bench.admin.unsafe(`comment on schema public is 'shakti live: the group works here'`);
    await expect(asked()).rejects.toThrow(NotForMadeUpData);
    await mark(null);
    await expect(asked()).rejects.toThrow(/the group works in it/);
  });

  it('says yes from the clean start on', async () => {
    await cleanStart(bench.tools);
    await expect(asked()).rejects.toThrow(NotForMadeUpData);
  });

  it('is refused when it cannot be asked', async () => {
    const wrong = new URL(bench.spec.url);
    wrong.password = 'a-wrong-made-up-password';
    await expect(assertGroupNotStarted(wrong.href)).rejects.toThrow(/could not be asked/);
  });
});
