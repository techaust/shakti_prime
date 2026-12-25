import type { ThreadViewDto } from '@shakti/contracts';
import { describe, expect, it } from 'vitest';
import { isAnswered, lastOf, readAgain, withEarlier, type ShownChat } from './shown-chat';

/** A page of a chat whose messages are named by a number, newest first. */
const page = (ids: number[], nextCursor: string | null = null, lastInboundAt = 't1') =>
  ({
    thread: { lastInboundAt },
    messages: ids.map((id) => ({ id: String(id) })),
    nextCursor,
  }) as unknown as ThreadViewDto;
const ids = (chat: ShownChat | undefined) =>
  [...(chat?.view.messages ?? []), ...(chat?.earlier ?? [])].map((message) => Number(message.id));

describe('an open chat read again', () => {
  it('shows the newest page, and where the earlier ones start', () => {
    const chat = readAgain(undefined, page([5, 4, 3], 'before 3'));
    expect(ids(chat)).toEqual([5, 4, 3]);
    expect(chat.cursor).toBe('before 3');
    expect(ids(readAgain(chat, page([6, 5, 4], 'before 4')))).toEqual([6, 5, 4]);
  });

  it('keeps the earlier messages a person opened, each once and none left out', () => {
    const opened = withEarlier(
      readAgain(undefined, page([5, 4, 3], 'before 3')),
      page([2, 1], 'before 1'),
    );
    const chat = readAgain(opened, page([7, 6, 5], 'before 5'));
    expect(ids(chat)).toEqual([7, 6, 5, 4, 3, 2, 1]);
    expect(chat.cursor).toBe('before 1');
  });

  it('starts again from the newest page when more came than it holds', () => {
    const opened = withEarlier(
      readAgain(undefined, page([5, 4, 3], 'before 3')),
      page([2, 1], null),
    );
    const chat = readAgain(opened, page([9, 8, 7], 'before 7'));
    expect(ids(chat)).toEqual([9, 8, 7]);
    expect(chat.cursor).toBe('before 7');
  });

  it('drops the earlier messages when the customer’s records were erased meanwhile', () => {
    const numbered = (number: string | null, chat: ThreadViewDto): ThreadViewDto => ({
      ...chat,
      thread: { ...chat.thread, number },
    });
    const opened = withEarlier(
      readAgain(undefined, numbered('+919876540051', page([5, 4, 3], 'before 3'))),
      page([2, 1], null),
    );
    const chat = readAgain(opened, numbered(null, page([5, 4, 3], 'before 3')));
    expect(ids(chat)).toEqual([5, 4, 3]);
    expect(chat.cursor).toBe('before 3');
    // Opened again after it, they hold no words, so they stay.
    const emptied = withEarlier(chat, page([2, 1], null));
    expect(ids(readAgain(emptied, numbered(null, page([5, 4, 3], 'before 3'))))).toEqual([
      5, 4, 3, 2, 1,
    ]);
  });

  it('puts a message that moved to the next page on the screen once', () => {
    const chat = readAgain(undefined, page([5, 4, 3], 'before 3'));
    expect(ids(withEarlier(chat, page([3, 2])))).toEqual([5, 4, 3, 2]);
    expect(withEarlier(undefined, page([3, 2]))).toBeUndefined();
  });

  it('tells a new message, or a customer who wrote, from a read with nothing new', () => {
    expect(lastOf(page([5]))).toBe(lastOf(page([5])));
    expect(lastOf(page([6]))).not.toBe(lastOf(page([5])));
    expect(lastOf(page([5], null, 't2'))).not.toBe(lastOf(page([5])));
  });
});

describe('whether the customer’s last words are answered', () => {
  const said = { direction: 'inbound', sentBy: null };
  const ours = { direction: 'outbound', sentBy: 'a person', isOffer: false, status: 'sent' };
  const of = (...messages: object[]) => ({ messages }) as unknown as ThreadViewDto;

  it('is so once one of our people wrote after them', () => {
    expect(isAnswered(of(ours, said))).toBe(true);
    expect(isAnswered(of(said, ours))).toBe(false);
    expect(isAnswered(of(said))).toBe(false);
    expect(isAnswered(of())).toBe(false);
  });

  it('is so of a draft from before our reply, though the customer has written again', () => {
    const replied = { ...ours, createdAt: '2030-03-05T10:02:00.000Z' };
    const view = of(said, replied, said);
    expect(isAnswered(view, { createdAt: '2030-03-05T10:01:59.000Z' })).toBe(true);
    expect(isAnswered(view, { createdAt: '2030-03-05T10:03:20.000Z' })).toBe(false);
    expect(isAnswered(view, null)).toBe(false);
  });

  it('is not so by an offer sent to many, by the system or by a reply that did not go out', () => {
    for (const over of [
      { isOffer: true },
      { sentBy: null },
      { status: 'failed' },
      { status: 'refused' },
    ]) {
      expect(isAnswered(of({ ...ours, ...over }, said))).toBe(false);
    }
  });
});
