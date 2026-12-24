import type { PressOutcomeDto } from '@shakti/contracts';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import type { ActionResult } from '../../actions/result';
import { mountHook } from './mount-hook';

const { pressOutcome } = vi.hoisted(() => ({
  pressOutcome: vi.fn<(input: { key: string }) => Promise<ActionResult<PressOutcomeDto>>>(),
}));
vi.mock('../../actions/press', () => ({ pressOutcome }));
const { usePress } = await import('./use-press');

type Answer = ActionResult<string>;
const lost: (input: string, key?: unknown) => Promise<Answer> = () =>
  Promise.reject(new TypeError('Failed to fetch'));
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
) {
  const page = await mountHook(() => usePress<string, string>(action, options), undefined);
  const done = vi.fn<(data: string) => void>();
  const drawn = async (what: () => void) => {
    await page.act(what);
    // The looks after it, each a turn of its own.
    for (let n = 0; n < 12; n += 1) await page.act(() => undefined);
  };
  return {
    page,
    done,
    press: (input = 'order') =>
      drawn(() => {
        page.current().run(input, done);
      }),
    look: () =>
      drawn(() => {
        page.current().lookAgain(done);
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

  it('says that nothing was saved only when it looked, and presses again under the same key', async () => {
    const action = vi.fn<(input: string, key?: unknown) => Promise<Answer>>(lost);
    pressOutcome.mockImplementation(() => outcome({ state: 'none' }));
    const { page, press, done } = await form(action);
    await press();
    expect(page.current().failure?.error).toBe('answer_not_saved');
    expect(page.current().unsure).toBe(false);
    action.mockResolvedValue({ ok: true, data: 'SO-1' });
    await press();
    expect(done).toHaveBeenCalledExactlyOnceWith('SO-1');
    expect(action.mock.calls[1]?.[1]).toBe(action.mock.calls[0]?.[1]);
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

  it('opens what its key made when another press lands under it', async () => {
    const used = () => Promise.resolve<Answer>({ ok: false, error: 'idempotency_mismatch' });
    pressOutcome.mockImplementation(() => outcome({ state: 'saved', answer: 'SO-1' }));
    const { page, press, done } = await form(vi.fn(used));
    await press();
    expect(done).toHaveBeenCalledExactlyOnceWith('SO-1');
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
  const place = 'order:2:dealer';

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
});
