import { afterEach, describe, expect, it, vi } from 'vitest';
import type { ActionResult } from '../../actions/result';
import { mountHook } from '../screens/mount-hook';
import { usePagedRows, type ListPage } from './use-paged-rows';

afterEach(() => {
  vi.unstubAllGlobals();
});

describe('a list that grows on Load more', () => {
  it('keeps the rows before the ones that come, also when none come', async () => {
    const answers: ActionResult<ListPage<string>>[] = [
      { ok: false, error: 'internal', reference: 'AB12' },
      { ok: true, data: { items: ['c'], nextCursor: '2' } },
      { ok: true, data: { items: ['d'], nextCursor: null } },
    ];
    const more = vi.fn<(cursor: string) => Promise<ActionResult<ListPage<string>>>>(() =>
      Promise.resolve(answers.shift() ?? { ok: false as const, error: 'internal' as const }),
    );
    const list = await mountHook(
      () => usePagedRows({ items: ['a', 'b'], nextCursor: '1' }, more),
      undefined,
    );
    const press = () => list.act(() => list.current().loadMore?.());
    await press();
    expect(list.current()).toMatchObject({ rows: ['a', 'b'], failure: { reference: 'AB12' } });
    await press();
    expect(list.current()).toMatchObject({ rows: ['a', 'b', 'c'], failure: undefined });
    await press();
    expect(list.current().rows).toEqual(['a', 'b', 'c', 'd']);
    expect(list.current().loadMore).toBeUndefined();
    expect(more.mock.calls).toEqual([['1'], ['1'], ['2']]);
    await list.leave();
  });
});
