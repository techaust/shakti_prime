import type { PressOutcomeDto } from '@shakti/contracts';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import type { ActionResult } from '../../actions/result';
import { createElement } from 'react';
import { mountHook } from './mount-hook';
import { SignedInPerson } from './person';

const { pressOutcome } = vi.hoisted(() => ({
  pressOutcome: vi.fn<(input: { key: string }) => Promise<ActionResult<PressOutcomeDto>>>(),
}));
vi.mock('../../actions/press', () => ({ pressOutcome }));
const { usePress } = await import('./use-press');

type Answer = ActionResult<string>;
const lost: (input: string, key?: unknown) => Promise<Answer> = () =>
  Promise.reject(new TypeError('Failed to fetch'));
const place = 'order:2:dealer';
const outcome = (data: PressOutcomeDto) => Promise.resolve({ ok: true as const, data });

let kept: Map<string, string>;
beforeEach(() => {
  pressOutcome.mockReset();
  kept = new Map();
  vi.stubGlobal('sessionStorage', {
    getItem: (name: string) => kept.get(name) ?? null,
    setItem: (name: string, value: string) => kept.set(name, value),
    removeItem: (name: string) => kept.delete(name),
  });
  // Each look waits for the one before: here they come at once.
  vi.stubGlobal('setTimeout', (then: () => void) => setImmediate(then));
});
afterEach(() => {
  vi.unstubAllGlobals();
});

async function form(
  action: (input: string, key?: unknown) => Promise<Answer>,
  options: Parameters<typeof usePress<string, string>>[1] = {},
  person = 'meera',
) {
  const page = await mountHook(
    () => usePress<string, string>(action, options),
    undefined,
    (part) => createElement(SignedInPerson, { id: person }, part),
  );
  const done = vi.fn<(data: string) => void>();
  const earlier: boolean[] = [];
  const drawn = async (what: () => void) => {
    await page.act(what);
    // The looks after it, each a turn of its own.
    for (let n = 0; n < 12; n += 1) await page.act(() => undefined);
  };
  return {
    page,
    done,
    earlier,
    press: (input = 'order') =>
      drawn(() => {
        page.current().run(input, (data, opened) => {
          done(data);
          earlier.push(opened);
        });
      }),
    look: () =>
      drawn(() => {
        page.current().lookAgain((data) => {
          done(data);
        });
      }),
  };
}

describe('a press whose answer was lost', () => {
  it('goes on as if the answer had come when it was saved after all', async () => {
    const action = vi.fn(lost);
    pressOutcome.mockImplementation(() => outcome({ state: 'saved', answer: 'SO-1' }));
    const { page, press, done } = await form(action);
    await press();
    expect(done).toHaveBeenCalledExactlyOnceWith('SO-1');
    expect(page.current().failure).toBeUndefined();
    expect(pressOutcome).toHaveBeenCalledExactlyOnceWith({ key: action.mock.lastCall?.[1] });
    await page.leave();
  });

  it('says that nothing was saved only when it looked twice, and sends a document under the same key', async () => {
    const action = vi.fn<(input: string, key?: unknown) => Promise<Answer>>(lost);
    pressOutcome.mockImplementation(() => outcome({ state: 'none' }));
    const { page, press, done } = await form(action, { place });
    await press();
    expect(pressOutcome).toHaveBeenCalledTimes(2);
    expect(page.current().failure?.error).toBe('answer_not_saved');
    expect(page.current().unsure).toBe(false);
    action.mockResolvedValue({ ok: true, data: 'SO-1' });
    await press();
    expect(done).toHaveBeenCalledExactlyOnceWith('SO-1');
    expect(action.mock.calls[1]?.[1]).toBe(action.mock.calls[0]?.[1]);
    await page.leave();
  });

  it('never says so of a press that was still on its way at the first look', async () => {
    pressOutcome
      .mockImplementationOnce(() => outcome({ state: 'none' }))
      .mockImplementation(() => outcome({ state: 'saved', answer: 'SO-1' }));
    const { page, press, done, earlier } = await form(vi.fn(lost), { place });
    await press();
    expect(page.current().failure).toBeUndefined();
    expect(done).toHaveBeenCalledExactlyOnceWith('SO-1');
    expect(earlier).toEqual([false]);
    await page.leave();
  });

  it('is spent when nothing was saved and it makes no document: the next press has its own key', async () => {
    const action = vi.fn<(input: string, key?: unknown) => Promise<Answer>>(lost);
    pressOutcome.mockImplementation(() => outcome({ state: 'none' }));
    const { page, press, done } = await form(action);
    await press();
    expect(page.current().failure?.error).toBe('answer_not_saved');
    expect(page.current().unsure).toBe(false);
    action.mockResolvedValue({ ok: true, data: 'SO-1' });
    await press();
    expect(done).toHaveBeenCalledExactlyOnceWith('SO-1');
    expect(action.mock.calls[1]?.[1]).not.toBe(action.mock.calls[0]?.[1]);
    await page.leave();
  });

  it('claims neither while nobody can say, and then only looks and never sends', async () => {
    const action = vi.fn(lost);
    pressOutcome.mockImplementation(() => Promise.reject(new TypeError('Failed to fetch')));
    const { page, press, look, done } = await form(action);
    await press();
    expect(page.current()).toMatchObject({ unsure: true, failure: { error: 'answer_unknown' } });
    await press('another order');
    await look();
    expect(action).toHaveBeenCalledTimes(1);
    pressOutcome.mockImplementation(() => outcome({ state: 'saved', answer: 'SO-1' }));
    await look();
    expect(done).toHaveBeenCalledExactlyOnceWith('SO-1');
    expect(page.current().unsure).toBe(false);
    await page.leave();
  });

  it('waits for one that is still running before it says anything', async () => {
    pressOutcome
      .mockImplementationOnce(() => outcome({ state: 'running' }))
      .mockImplementation(() => outcome({ state: 'saved', answer: 'SO-1' }));
    const { page, press, done } = await form(vi.fn(lost));
    await press();
    expect(pressOutcome).toHaveBeenCalledTimes(2);
    expect(done).toHaveBeenCalledExactlyOnceWith('SO-1');
    await page.leave();
  });

  it('opens what an earlier press made in place of its own, and tells the page so', async () => {
    const used = () => Promise.resolve<Answer>({ ok: false, error: 'idempotency_mismatch' });
    pressOutcome.mockImplementation(() => outcome({ state: 'saved', answer: 'SO-1' }));
    const { page, press, done, earlier } = await form(vi.fn(used));
    await press();
    expect(done).toHaveBeenCalledExactlyOnceWith('SO-1');
    expect(earlier).toEqual([true]);
    await page.leave();
  });

  it('leaves a refusal as it is, and looks for nothing', async () => {
    const { page, press } = await form(() =>
      Promise.resolve<Answer>({ ok: false, error: 'internal', reference: 'AB12' }),
    );
    await press();
    expect(page.current().failure).toMatchObject({ error: 'internal', reference: 'AB12' });
    expect(pressOutcome).not.toHaveBeenCalled();
    expect(kept.size).toBe(0);
    await page.leave();
  });
});

describe('a page loaded anew after a press whose answer was lost', () => {
  it('asks by the kept key and tells of what it made, sending nothing', async () => {
    pressOutcome.mockImplementation(() => Promise.reject(new TypeError('Failed to fetch')));
    const first = await form(vi.fn(lost), { place });
    await first.press();
    await first.page.leave();
    expect(kept.size).toBe(1);

    pressOutcome.mockImplementation(() => outcome({ state: 'saved', answer: 'SO-1' }));
    const action = vi.fn(lost);
    const onEarlier = vi.fn();
    const second = await form(action, { place, onEarlier });
    await second.page.act(() => undefined);
    expect(onEarlier).toHaveBeenCalledExactlyOnceWith('SO-1');
    expect(action).not.toHaveBeenCalled();
    expect(kept.size).toBe(0);
    await second.page.leave();
  });

  it('says once that nothing was saved, and its next press uses the kept key', async () => {
    pressOutcome.mockImplementation(() => outcome({ state: 'none' }));
    const lostOnce = vi.fn(lost);
    const first = await form(lostOnce, { place });
    await first.press();
    await first.page.leave();

    const action = vi.fn<(input: string, key?: unknown) => Promise<Answer>>(() =>
      Promise.resolve({ ok: true, data: 'SO-2' }),
    );
    const second = await form(action, { place });
    await second.page.act(() => undefined);
    // It was told before the page was loaded anew.
    expect(second.page.current().failure).toBeUndefined();
    await second.press();
    expect(action.mock.lastCall?.[1]).toBe(lostOnce.mock.lastCall?.[1]);
    expect(kept.size).toBe(0);
    await second.page.leave();
  });

  it('asks for nothing of the person who was signed in before', async () => {
    pressOutcome.mockImplementation(() => Promise.reject(new TypeError('Failed to fetch')));
    const theirs = await form(vi.fn(lost), { place });
    await theirs.press();
    await theirs.page.leave();
    expect([...kept.keys()]).toEqual([`press:meera:${place}`]);

    pressOutcome.mockClear();
    const onEarlier = vi.fn();
    const action = vi.fn<(input: string, key?: unknown) => Promise<Answer>>(() =>
      Promise.resolve({ ok: true, data: 'SO-3' }),
    );
    const mine = await form(action, { place, onEarlier }, 'ravi');
    await mine.press();
    expect(pressOutcome).not.toHaveBeenCalled();
    expect(onEarlier).not.toHaveBeenCalled();
    expect(mine.done).toHaveBeenCalledExactlyOnceWith('SO-3');
    await mine.page.leave();
  });
});
