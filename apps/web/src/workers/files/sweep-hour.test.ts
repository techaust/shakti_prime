import { memoryKeyValue, type KeyValue } from '@shakti/domain';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { runSweepSteps, SWEEPS_UNTIL_MS, type SweepStep } from './sweep-hour';

vi.mock('../../auth/deps', () => ({ defaultAuthDeps: vi.fn() }));
vi.mock('../../log', () => ({ logger: { log: vi.fn() } }));

/** Steps that take all the time they are given and more, as over a store that answers nothing. */
function stepsOf(budgets: Record<string, number>, overrun = 0) {
  const ran: string[] = [];
  const steps: Record<string, SweepStep<string>> = {};
  for (const [name, budgetMs] of Object.entries(budgets)) {
    steps[name] = {
      budgetMs,
      run: (given) => {
        ran.push(name);
        vi.advanceTimersByTime(given + overrun);
        return Promise.resolve(`${name} in ${String(given)}`);
      },
    };
  }
  return { steps, ran };
}
const hour = (keyValue: KeyValue) => ({ requestId: 'r', started: Date.now(), keyValue });

describe('the steps of the hourly files sweep', () => {
  beforeEach(() => {
    vi.useFakeTimers({ toFake: ['Date', 'performance', 'setTimeout'] });
  });
  afterEach(() => {
    vi.useRealTimers();
  });

  it('all end 45 seconds after the route began, whatever the store does', async () => {
    const keyValue = memoryKeyValue();
    // Eight seconds over each time: the call of the store that was under way.
    const { steps, ran } = stepsOf({ a: 5_000, b: 30_000, c: 10_000, d: 10_000, e: 5_000 }, 8_000);
    const started = Date.now();
    const results = await runSweepSteps(steps, hour(keyValue));
    expect(Date.now() - started).toBeLessThanOrEqual(SWEEPS_UNTIL_MS + 8_000);
    expect(ran).toEqual(['a', 'b']);
    expect(results).toMatchObject({ a: 'a in 5000', c: 'no_time', d: 'no_time', e: 'no_time' });
  });

  it('begin the next hour with those that had no turn, or less than their time', async () => {
    const keyValue = memoryKeyValue();
    const { steps, ran } = stepsOf({ a: 5_000, b: 30_000, c: 20_000, d: 10_000 });
    await runSweepSteps(steps, hour(keyValue));
    expect(ran).toEqual(['a', 'b', 'c']);
    ran.length = 0;
    const second = await runSweepSteps(steps, hour(keyValue));
    expect(ran).toEqual(['c', 'd', 'a', 'b']);
    expect(second).toMatchObject({ c: 'c in 20000', d: 'd in 10000', b: 'b in 10000' });
    ran.length = 0;
    await runSweepSteps(steps, hour(keyValue));
    expect(ran).toEqual(['b', 'a', 'c']);
  });

  it('are gone on from after a run that was stopped in the middle', async () => {
    const keyValue = memoryKeyValue();
    const { steps, ran } = stepsOf({ a: 1_000, b: 1_000, c: 1_000 });
    const stopped = {
      ...steps,
      b: { budgetMs: 1_000, run: () => new Promise<string>(() => undefined) },
    };
    void runSweepSteps(stopped, hour(keyValue));
    await vi.waitFor(async () => {
      expect(await keyValue.get('files:sweep:first')).toBe('c');
    });
    ran.length = 0;
    await runSweepSteps(steps, hour(keyValue));
    expect(ran).toEqual(['c', 'a', 'b']);
  });

  it('cost each other nothing when one fails, and run in their order without the key-value store', async () => {
    const gone = () => Promise.reject(new Error('no answer'));
    const { steps, ran } = stepsOf({ a: 1_000, b: 1_000 });
    const results = await runSweepSteps(
      { broken: { budgetMs: 1_000, run: () => Promise.reject(new Error('failed')) }, ...steps },
      hour({ get: gone, set: gone, del: gone } as unknown as KeyValue),
    );
    expect(results).toEqual({ broken: 'failed', a: 'a in 1000', b: 'b in 1000' });
    expect(ran).toEqual(['a', 'b']);
  });
});
