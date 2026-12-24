import { ListWaitingThreadsInput, type WaitingThreadDto } from '@shakti/contracts';
import { describe, expect, it } from 'vitest';
import {
  refreshed,
  refreshInput,
  WAITING_POLL_MS,
  withNextPage,
  type WaitingList,
} from './waiting';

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

  it('asks for as many as it shows, within what one read answers', () => {
    const of = (n: number): WaitingList => ({
      items: Array.from({ length: n }, () => chat(1)),
      cursor: null,
    });
    expect([0, 25, 40, 90].map((n) => refreshInput(of(n)).limit)).toEqual([25, 25, 40, 50]);
    for (const n of [0, 90]) {
      expect(ListWaitingThreadsInput.safeParse(refreshInput(of(n))).success).toBe(true);
    }
    expect(WAITING_POLL_MS).toBe(15_000);
  });
});
