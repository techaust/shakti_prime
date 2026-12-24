import { afterEach, describe, expect, it, vi } from 'vitest';
import type { ActionResult } from '../../actions/result';
import { mountHook } from './mount-hook';
import { useCommand } from './use-command';

afterEach(() => {
  vi.unstubAllGlobals();
});

describe('useCommand on a page', () => {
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
});
