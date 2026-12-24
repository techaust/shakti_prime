import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import type { QStashConfig } from '../workers/qstash';
import { READ_WAITING_BUDGET_MS, readWaiting, type ReadWaitingDeps } from './read-waiting';

vi.mock('../log', () => ({ logger: { log: vi.fn() } }));

const ids = (n: number) => Array.from({ length: n }, (_, i) => `m${String(i)}`);

beforeEach(() => {
  vi.useFakeTimers();
});
afterEach(() => {
  vi.useRealTimers();
});

/** Each message takes `ms` to read; `reads` notes the order they were taken in. */
function world(ms: number, qstash?: QStashConfig) {
  const reads: string[] = [];
  const later: (() => Promise<unknown>)[] = [];
  const publish = vi.fn(() => Promise.resolve([]));
  const deps: Partial<ReadWaitingDeps> = {
    qstash: () => qstash,
    publish: publish as unknown as ReadWaitingDeps['publish'],
    later: (task) => {
      later.push(task);
    },
    process: ((id: string) => {
      reads.push(id);
      if (id === 'bad') return Promise.reject(new Error('down'));
      return new Promise((resolve) => setTimeout(resolve, ms));
    }) as unknown as ReadWaitingDeps['process'],
  };
  return { reads, later, publish, deps };
}

describe('readWaiting', () => {
  it('reads every message once, oldest first, and one that fails does not hold back the rest', async () => {
    const w = world(10);
    const done = readWaiting(['bad', ...ids(12)], 'r1', w.deps);
    await vi.runAllTimersAsync();
    await done;
    expect(w.reads).toEqual(['bad', ...ids(12)]);
    expect(w.publish).not.toHaveBeenCalled();
  });

  it('answers when the time is up and sends the rest to the queue', async () => {
    const w = world(3_000, { token: 'phrase' } as unknown as QStashConfig);
    let answered = false;
    const done = readWaiting(ids(40), 'r1', w.deps).then(() => {
      answered = true;
    });
    await vi.advanceTimersByTimeAsync(READ_WAITING_BUDGET_MS - 1);
    expect(answered).toBe(false);
    await vi.advanceTimersByTimeAsync(1);
    await done;
    // Three rounds of five began within the time; none of the others was taken here.
    expect(w.reads).toEqual(ids(15));
    const [, jobs] = w.publish.mock.calls[0] as unknown as [unknown, { inboxId: string }[]];
    expect(jobs.map((j) => j.inboxId)).toEqual(ids(40).slice(15));
    expect(new Set([...w.reads, ...jobs.map((j) => j.inboxId)]).size).toBe(40);
  });

  it('reads the rest after the answer when there is no queue', async () => {
    const w = world(9_000);
    const done = readWaiting(ids(7), 'r1', w.deps);
    await vi.advanceTimersByTimeAsync(READ_WAITING_BUDGET_MS);
    await done;
    expect(w.reads).toEqual(ids(5));
    const rest = Promise.all(w.later.map((task) => task()));
    await vi.runAllTimersAsync();
    await rest;
    expect(w.reads).toEqual(ids(7));
  });
});
