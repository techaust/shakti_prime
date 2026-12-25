import { ListChatsInput, type ChatDto, type ChatPageDto } from '@shakti/contracts';
import { describe, expect, it } from 'vitest';
import {
  refreshed,
  readAgain,
  WAITING_POLL_MS,
  withNextPage,
  without,
  type ChatList,
} from './waiting';

/** A chat whose customer last wrote at a minute of the day; its id follows the minute. */
const chat = (minute: number): ChatDto =>
  ({
    id: `01990000-0000-7000-8000-0000000${String(10_000 + minute)}`,
    lastInboundAt: new Date(Date.UTC(2026, 11, 22, 4, minute)).toISOString(),
  }) as ChatDto;
const page = (items: ChatDto[], nextCursor: string | null = null): ChatPageDto => ({
  items,
  nextCursor,
  waiting: null,
});
const minutes = (list: ChatList) =>
  list.items.map((t) => new Date(t.lastInboundAt ?? '').getUTCMinutes());

describe('the chats that wait, read again', () => {
  const shown: ChatList = { items: [chat(10), chat(20), chat(30)], cursor: null };

  it('drops an answered chat and takes in a new one, the longest wait first', () => {
    const next = refreshed('waiting', shown, page([chat(10), chat(30), chat(40)]));
    expect(minutes(next)).toEqual([10, 30, 40]);
    expect(next.cursor).toBeNull();
  });

  it('moves a chat down when its customer writes again', () => {
    const again = { ...chat(10), lastInboundAt: chat(45).lastInboundAt };
    const next = refreshed('waiting', shown, page([chat(20), chat(30), again]));
    expect(next.items.map((t) => t.id)).toEqual([chat(20).id, chat(30).id, chat(10).id]);
  });

  it('empties when every chat was answered', () => {
    expect(refreshed('waiting', shown, page([]))).toEqual({ items: [], cursor: null });
  });

  it('keeps the rows further down than a read reached, and where their next page starts', () => {
    const long: ChatList = { items: [chat(10), chat(20), chat(30)], cursor: 'after-30' };
    // The first was answered and one read answers two.
    const next = refreshed('waiting', long, page([chat(15), chat(20)], 'after-20'));
    expect(minutes(next)).toEqual([15, 20, 30]);
    expect(next.cursor).toBe('after-30');
    // An answered chat above the read's last row does not come back.
    expect(minutes(refreshed('waiting', long, page([chat(20), chat(30)], 'after-30')))).toEqual([
      20, 30,
    ]);
    // Nothing further on screen: the read's own place to go on from.
    expect(
      refreshed(
        'waiting',
        { items: [chat(10), chat(20)], cursor: 'after-20' },
        page([chat(10), chat(20)], 'after-20-again'),
      ).cursor,
    ).toBe('after-20-again');
  });
});

describe('the answered and all chats, read again', () => {
  it.each(['answered', 'all'] as const)('keeps the latest message first in %s', (view) => {
    const long: ChatList = { items: [chat(30), chat(20), chat(10)], cursor: 'after-10' };
    const next = refreshed(view, long, page([chat(40), chat(30), chat(20)], 'after-20'));
    expect(minutes(next)).toEqual([40, 30, 20, 10]);
    expect(next.cursor).toBe('after-10');
    // The oldest chat's customer wrote again: it moves up, and is not shown twice.
    const again = { ...chat(10), lastInboundAt: chat(45).lastInboundAt };
    const moved = refreshed(view, long, page([again, chat(30), chat(20)], 'after-20'));
    expect(moved.items.map((t) => t.id)).toEqual([chat(10).id, chat(30).id, chat(20).id]);
  });

  it('places a chat whose customer never wrote by when it began', () => {
    // Both ids begin in the first days of 2025, before every message above.
    const silent = { ...chat(5), lastInboundAt: null };
    const long: ChatList = { items: [chat(30), chat(20), silent], cursor: 'after-5' };
    const next = refreshed('all', long, page([chat(30), chat(20)], 'after-20'));
    expect(next.items.at(-1)).toBe(silent);
  });
});

describe('the pages of a list of chats', () => {
  it('adds a next page without a chat it already shows', () => {
    const next = withNextPage(
      { items: [chat(10), chat(20)], cursor: 'after-20' },
      page([chat(20), chat(30)]),
    );
    expect(minutes(next)).toEqual([10, 20, 30]);
    expect(next.cursor).toBeNull();
  });

  it('reads as many pages as cover the rows it shows, and at least its own page', async () => {
    const list = Array.from({ length: 130 }, (_, i) => ({ ...chat(1), id: String(i) }));
    const reads: { limit: number; cursor?: string }[] = [];
    const read = (failAt?: number) => (input: { limit: number; cursor?: string }) => {
      reads.push(input);
      if (reads.length === failAt) return Promise.resolve(undefined);
      const from = input.cursor === undefined ? 0 : Number(input.cursor) + 1;
      const items = list.slice(from, from + input.limit);
      return Promise.resolve(page(items, items.at(-1)?.id ?? null));
    };
    const of = (n: number): ChatList => ({ items: list.slice(0, n), cursor: null });
    for (const [shown, limits] of [
      [0, [25]],
      [40, [40]],
      [120, [50, 50, 20]],
    ] as const) {
      reads.length = 0;
      const again = await readAgain(of(shown), read());
      expect(reads.map((r) => r.limit)).toEqual(limits);
      expect(again?.items.map((t) => t.id)).toEqual(of(Math.max(shown, 25)).items.map((t) => t.id));
      for (const r of reads) {
        expect(ListChatsInput.safeParse({ view: 'all', ...r }).success).toBe(true);
      }
    }
    // A page that fails leaves what was read before it, and nothing when it is the first.
    reads.length = 0;
    expect(await readAgain(of(120), read(2))).toMatchObject({ nextCursor: '49' });
    reads.length = 0;
    expect(await readAgain(of(120), read(1))).toBeUndefined();
    expect(WAITING_POLL_MS).toBe(15_000);
  });

  it('is without a chat that was answered', () => {
    const list: ChatList = { items: [chat(10), chat(20)], cursor: 'after-20' };
    expect(minutes(without(list, chat(10).id))).toEqual([20]);
    expect(without(list, chat(10).id).cursor).toBe('after-20');
  });
});
