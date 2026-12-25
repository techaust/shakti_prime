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
    expect(page.current().failure).toEqual({
      ok: false,
      error: 'changed_since_read',
      asRead,
      attempt: 1,
    });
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
      ok: false,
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
});
