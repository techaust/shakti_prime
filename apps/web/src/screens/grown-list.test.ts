import { describe, expect, it, vi } from 'vitest';
import type { ActionResult } from '../actions/result';
import { LIST_STEPS_MAX, readGrown, searchParam, stepsParam, withQuery } from './grown-list';

interface Page {
  items: number[];
  nextCursor: string | null;
  count: number | null;
}

/** A list of so many rows, read as the queries page: by the number of the row after the last. */
function listOf(total: number) {
  return vi.fn(({ limit, cursor }: { limit: number; cursor?: string }) => {
    const from = Number(cursor ?? 0);
    const items = Array.from({ length: Math.min(limit, total - from) }, (_, i) => from + i);
    const end = from + items.length;
    const data = {
      items,
      nextCursor: end < total ? String(end) : null,
      count: cursor === undefined ? total : null,
    };
    return Promise.resolve<ActionResult<Page>>({ ok: true, data });
  });
}

describe('what an address searches for', () => {
  it('is trimmed, no longer than the lists take, and none when too short', () => {
    expect(searchParam('  asha ', 2)).toBe('asha');
    expect(searchParam(' a ', 2)).toBeUndefined();
    expect(searchParam(undefined, 2)).toBeUndefined();
    expect(searchParam(['asha', 'ravi'], 2)).toBeUndefined();
    expect(searchParam('x'.repeat(200), 2)).toHaveLength(80);
  });

  it('is searched without the character no record can hold', () => {
    expect(searchParam('as\u0000ha\u0000', 2)).toBe('asha');
    expect(searchParam('\u0000a', 2)).toBeUndefined();
  });
});

describe('a list that grows', () => {
  it('reads one step at first, and says there is more', async () => {
    const read = listOf(120);
    const answer = await readGrown<number, Page>(1, read);
    expect(answer).toMatchObject({ ok: true, data: { nextCursor: '50', count: 120 } });
    expect(answer.ok && answer.data.items).toHaveLength(50);
    expect(read).toHaveBeenCalledTimes(1);
  });

  it('reads what several steps hold once, in order, and stops at the end', async () => {
    const read = listOf(170);
    const answer = await readGrown<number, Page>(6, read);
    expect(answer.ok && answer.data).toEqual({
      items: Array.from({ length: 170 }, (_, i) => i),
      nextCursor: null,
      count: 170,
    });
    expect(read).toHaveBeenCalledTimes(2);
  });

  it('fails when one of its pages does', async () => {
    const read = listOf(170);
    read.mockImplementationOnce(listOf(170));
    read.mockResolvedValueOnce({ ok: false, error: 'internal' });
    expect(await readGrown<number, Page>(3, read)).toEqual({ ok: false, error: 'internal' });
  });

  it('takes a sensible number of steps from the address', () => {
    expect([undefined, '1', '3', '9', '0', '-2', 'x', ['2', '3']].map(stepsParam)).toEqual([
      1,
      1,
      3,
      LIST_STEPS_MAX,
      1,
      1,
      1,
      1,
    ]);
  });

  it('keeps what has a value in an address', () => {
    expect(withQuery('/a', { q: 'x y', hub: undefined, show: '' })).toBe('/a?q=x+y');
    expect(withQuery('/a', {})).toBe('/a');
  });
});
