import { ListWaitingThreadsInput, type WaitingThreadDto } from '@shakti/contracts';
import { describe, expect, it } from 'vitest';
import { readAgain, refreshed, WAITING_POLL_MS, withNextPage, type WaitingList } from './waiting';

/** A waiting chat whose last message came at a minute of the day; its id follows the minute. */
const chat = (minute: number): WaitingThreadDto =>
  ({
    id: `01990000-0000-7000-8000-0000000${String(10_000 + minute)}`,
    lastInboundAt: new Date(Date.UTC(2026, 11, 22, 4, minute)).toISOString(),
  }) as WaitingThreadDto;
const minutes = (list: WaitingList) =>
  list.items.map((t) => new Date(t.lastInboundAt ?? '').getUTCMinutes());

describe('the waiting list read again', () => {
  const shown: WaitingList = { items: [chat(30), chat(20), chat(10)], cursor: null };

  it('drops an answered chat and takes in a new one, newest first', () => {
    const next = refreshed(shown, { items: [chat(40), chat(30), chat(10)], nextCursor: null });
    expect(minutes(next)).toEqual([40, 30, 10]);
    expect(next.cursor).toBeNull();
  });

  it('moves a chat up when its customer writes again', () => {
    const again = { ...chat(10), lastInboundAt: chat(45).lastInboundAt };
    const next = refreshed(shown, { items: [again, chat(30), chat(20)], nextCursor: null });
    expect(next.items.map((t) => t.id)).toEqual([chat(10).id, chat(30).id, chat(20).id]);
  });

  it('empties when every chat was answered', () => {
    expect(refreshed(shown, { items: [], nextCursor: null })).toEqual({ items: [], cursor: null });
  });

  it('keeps the older rows a read did not reach, and where their next page starts', () => {
    const long: WaitingList = { items: [chat(30), chat(20), chat(10)], cursor: 'after-10' };
    // One came in and one read answers three: the oldest row is past it and stays.
    const next = refreshed(long, { items: [chat(40), chat(30), chat(20)], nextCursor: 'after-20' });
    expect(minutes(next)).toEqual([40, 30, 20, 10]);
    expect(next.cursor).toBe('after-10');
    // The oldest chat's customer wrote again: it moves up, and is not shown twice.
    const again = { ...chat(10), lastInboundAt: chat(45).lastInboundAt };
    const moved = refreshed(long, { items: [again, chat(30), chat(20)], nextCursor: 'after-20' });
    expect(moved.items.map((t) => t.id)).toEqual([chat(10).id, chat(30).id, chat(20).id]);
    // Nothing older on screen: the read's own place to continue from.
    expect(
      refreshed(
        { items: [chat(30), chat(20)], cursor: 'after-20' },
        { items: [chat(30), chat(20)], nextCursor: 'after-20-again' },
      ).cursor,
    ).toBe('after-20-again');
  });

  it('adds a next page without a chat it already shows', () => {
    const next = withNextPage(
      { items: [chat(30), chat(20)], cursor: 'after-20' },
      { items: [chat(20), chat(10)], nextCursor: null },
    );
    expect(minutes(next)).toEqual([30, 20, 10]);
    expect(next.cursor).toBeNull();
  });

  it('reads as many pages as cover the rows it shows, and at least its own page', async () => {
    const list = Array.from({ length: 130 }, (_, i) => ({ ...chat(1), id: String(i) }));
    const reads: { limit?: number | undefined; cursor?: string | undefined }[] = [];
    const read = (failAt?: number) => (input: ListWaitingThreadsInput) => {
      reads.push(input);
      if (reads.length === failAt) return Promise.resolve(undefined);
      const from = input.cursor === undefined ? 0 : Number(input.cursor) + 1;
      const items = list.slice(from, from + (input.limit ?? 0));
      return Promise.resolve({ items, nextCursor: items.at(-1)?.id ?? null });
    };
    const of = (n: number): WaitingList => ({ items: list.slice(0, n), cursor: null });
    for (const [shown, limits] of [
      [0, [25]],
      [40, [40]],
      [120, [50, 50, 20]],
    ] as const) {
      reads.length = 0;
      const page = await readAgain(of(shown), read());
      expect(reads.map((r) => r.limit)).toEqual(limits);
      expect(page?.items.map((t) => t.id)).toEqual(of(Math.max(shown, 25)).items.map((t) => t.id));
      for (const r of reads) expect(ListWaitingThreadsInput.safeParse(r).success).toBe(true);
    }
    // A page that fails leaves what was read before it, and nothing when it is the first.
    reads.length = 0;
    expect(await readAgain(of(120), read(2))).toMatchObject({ nextCursor: '49' });
    reads.length = 0;
    expect(await readAgain(of(120), read(1))).toBeUndefined();
    expect(WAITING_POLL_MS).toBe(15_000);
  });
});
