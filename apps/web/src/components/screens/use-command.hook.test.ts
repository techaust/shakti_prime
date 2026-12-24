import { afterEach, describe, expect, it, vi } from 'vitest';
import type { ActionResult } from '../../actions/result';
import { mountHook } from './mount-hook';
import { useCommand } from './use-command';

afterEach(() => {
  vi.unstubAllGlobals();
});

describe('useCommand on a page', () => {
  it('hands on what changed since the page was read, as it came', async () => {
    const asRead = {
      changed: ['qty'],
      by: { kind: 'person' as const, name: 'Meera' },
      at: '2026-12-24T11:20:00.000Z',
      now: { qty: '60.000' },
    };
    const action = vi.fn(() =>
      Promise.resolve({ ok: false as const, error: 'changed_since_read' as const, asRead }),
    );
    const page = await mountHook(() => useCommand(action), undefined);
    await page.act(() => {
      page.current().run({}, vi.fn());
    });
    expect(page.current().failure).toEqual({ error: 'changed_since_read', asRead, attempt: 1 });
    await page.leave();
  });

  it('shows a refusal with its reason, field, reference and the number it counted', async () => {
    const refused: ActionResult<string> = {
      ok: false,
      error: 'team_has_leads',
      reference: 'AB12',
      field: 'teamId',
      count: 2,
    };
    const action = vi.fn(() => Promise.resolve(refused));
    const page = await mountHook(() => useCommand(action), undefined);
    const told = vi.fn();
    const done = vi.fn();
    await page.act(() => {
      page.current().run({ teamId: 'team' }, done, { onFailed: told });
    });
    const failure = {
      error: 'team_has_leads',
      reference: 'AB12',
      field: 'teamId',
      count: 2,
      attempt: 1,
    };
    expect(page.current().failure).toEqual(failure);
    expect(told).toHaveBeenCalledWith(failure);
    expect(done).not.toHaveBeenCalled();
    await page.leave();
  });

  it('sends one key with every press of the same details until they are saved, then a new one', async () => {
    const answers: ActionResult<string>[] = [
      // The server has it and its answer is lost; so is the second one.
      { ok: false, error: 'connection_lost' },
      { ok: false, error: 'connection_lost' },
      { ok: true, data: 'saved' },
      { ok: true, data: 'the next one' },
    ];
    const keys: unknown[] = [];
    const action = vi.fn((_input: unknown, key?: unknown): Promise<ActionResult<string>> => {
      keys.push(key);
      return Promise.resolve(answers[keys.length - 1] ?? { ok: true, data: 'more' });
    });
    const page = await mountHook(() => useCommand(action), undefined);
    const done = vi.fn();
    for (const press of answers) {
      expect(press).toBeDefined();
      await page.act(() => {
        page.current().run({ qty: '2.000' }, done);
      });
    }
    expect(typeof keys[0]).toBe('string');
    // A new key on a press would make the server save the same change again.
    expect(keys.slice(0, 3)).toEqual([keys[0], keys[0], keys[0]]);
    expect(keys[3]).not.toBe(keys[0]);
    expect(done).toHaveBeenCalledTimes(2);
    await page.leave();
  });

  it('sends one key when a button is pressed twice before the answer comes', async () => {
    const keys: unknown[] = [];
    let answer: (result: ActionResult<string>) => void = () => undefined;
    const action = vi.fn((_input: unknown, key?: unknown) => {
      keys.push(key);
      return new Promise<ActionResult<string>>((resolve) => {
        answer = resolve;
      });
    });
    const page = await mountHook(() => useCommand(action), undefined);
    await page.act(() => {
      page.current().run({ qty: '2.000' }, vi.fn());
      page.current().run({ qty: '2.000' }, vi.fn());
    });
    expect(keys).toHaveLength(2);
    expect(keys[1]).toBe(keys[0]);
    await page.act(() => {
      answer({ ok: true, data: 'saved' });
    });
    await page.leave();
  });
});
