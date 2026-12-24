import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import type { ActionResult } from '../../actions/result';
import { runningTotal, TOTAL_REST_MS, type RunningTotal } from './running-total';

/** Answers that come when the test says so. */
function server() {
  const asked: { of: string; give: (value: string) => Promise<void>; fail: () => Promise<void> }[] =
    [];
  const ask = (of: string) => () =>
    new Promise<ActionResult<string>>((resolve) => {
      const settled = async (end: () => void) => {
        end();
        await vi.advanceTimersByTimeAsync(0);
      };
      asked.push({
        of,
        give: (value) =>
          settled(() => {
            resolve({ ok: true, data: value });
          }),
        fail: () =>
          settled(() => {
            resolve({ ok: false, error: 'internal' });
          }),
      });
    });
  return { asked, ask };
}

let shown: RunningTotal<string> | undefined;
const show = (total: RunningTotal<string>) => {
  shown = total;
};

beforeEach(() => {
  vi.useFakeTimers();
  shown = undefined;
});
afterEach(() => {
  vi.useRealTimers();
});

describe('the running total', () => {
  it('is asked for once the changes rest, and keeps the last one while a new one is on its way', async () => {
    const { asked, ask } = server();
    const total = runningTotal<string>(show);
    total.start();
    total.changed('a', ask('a'));
    total.changed('ab', ask('ab'));
    expect(shown).toMatchObject({ working: true, answer: undefined });
    vi.advanceTimersByTime(TOTAL_REST_MS);
    expect(asked.map((q) => q.of)).toEqual(['ab']);
    await asked[0]?.give('300');
    expect(shown).toEqual({
      answer: { of: 'ab', value: '300' },
      working: false,
      failure: undefined,
    });

    total.changed('abc', ask('abc'));
    expect(shown).toMatchObject({ working: true, answer: { value: '300' } });
  });

  it('asks one thing at a time, and never shows the answer to older lines', async () => {
    const { asked, ask } = server();
    const total = runningTotal<string>(show);
    total.start();
    total.changed('a', ask('a'));
    vi.advanceTimersByTime(TOTAL_REST_MS);
    total.changed('b', ask('b'));
    vi.advanceTimersByTime(TOTAL_REST_MS);
    total.changed('c', ask('c'));
    vi.advanceTimersByTime(TOTAL_REST_MS);
    expect(asked.map((q) => q.of)).toEqual(['a']);
    await asked[0]?.give('100');
    expect(shown).toMatchObject({ answer: undefined, working: true });
    expect(asked.map((q) => q.of)).toEqual(['a', 'c']);
    await asked[1]?.give('300');
    expect(shown).toMatchObject({ answer: { of: 'c', value: '300' }, working: false });
  });

  it('keeps the last total when the server gives none, and can be asked again', async () => {
    const { asked, ask } = server();
    const total = runningTotal<string>(show);
    total.start();
    total.changed('a', ask('a'));
    vi.advanceTimersByTime(TOTAL_REST_MS);
    await asked[0]?.give('100');
    total.changed('b', ask('b'));
    vi.advanceTimersByTime(TOTAL_REST_MS);
    await asked[1]?.fail();
    expect(shown).toMatchObject({
      answer: { value: '100' },
      failure: { error: 'internal' },
      working: false,
    });
    total.again();
    expect(shown).toMatchObject({ working: true, failure: undefined });
    await asked[2]?.give('200');
    expect(shown).toMatchObject({ answer: { of: 'b', value: '200' } });
  });

  it('is gone with the last line, and says nothing once the form is closed', async () => {
    const { asked, ask } = server();
    const total = runningTotal<string>(show);
    total.start();
    total.changed('a', ask('a'));
    vi.advanceTimersByTime(TOTAL_REST_MS);
    await asked[0]?.give('100');
    total.changed(undefined, ask(''));
    expect(shown).toEqual({ answer: undefined, working: false, failure: undefined });
    total.changed('b', ask('b'));
    vi.advanceTimersByTime(TOTAL_REST_MS);
    total.stop();
    const last = shown;
    await asked[1]?.give('200');
    expect(shown).toBe(last);

    // The same form back on the page (React takes a page away and puts it back while it is built).
    total.changed('c', ask('c'));
    total.stop();
    total.start();
    expect(asked.at(-1)?.of).toBe('c');
    await asked.at(-1)?.give('300');
    expect(shown).toMatchObject({ answer: { of: 'c', value: '300' }, working: false });
  });
});
