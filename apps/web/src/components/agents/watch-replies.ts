'use client';

import type { InboxItemDto } from '@shakti/contracts';
import { useEffect, useEffectEvent } from 'react';
import { recheckAnsweredMessages } from '../../actions/agents';
import { WAITING_POLL_MS } from '../../screens/messaging/waiting';
import { settle } from '../screens/settle';

type Answers = InboxItemDto['answers'];

/** What a reply answers after another read of it: an older read never takes back a newer time. */
function newer(shown: Answers, read: Answers): Answers {
  if (shown === null || read === null) return read;
  const at = (answers: NonNullable<Answers>) => Date.parse(answers.wroteAgainAt ?? '') || 0;
  return at(read) > at(shown) ? read : shown;
}

type Recheck = Pick<InboxItemDto, 'id' | 'answers' | 'visitEnded'>;

/**
 * The items with what each drafted reply answers now, and whether the visit it is about has ended,
 * which no later read undoes; the same list when nothing has changed.
 */
function withAnswers(items: InboxItemDto[], read: ReadonlyMap<string, Recheck>): InboxItemDto[] {
  const next = items.map((item) => {
    const now = read.get(item.id);
    if (now === undefined) return item;
    const answers = newer(item.answers, now.answers);
    const visitEnded = item.visitEnded || now.visitEnded;
    return answers === item.answers && visitEnded === item.visitEnded
      ? item
      : { ...item, answers, visitEnded };
  });
  return next.some((item, at) => item !== items[at]) ? next : items;
}

/**
 * Keeps what the listed replies say of their chats and visits true while they wait: read again as
 * the waiting chats are, while the page is in view, on coming back to it, when the signal returns,
 * and at once when a question or an edit of one opens (`opened`). No card comes or goes by it, and a missed read waits for the next.
 */
export function WatchReplies({
  items,
  opened,
  update,
}: {
  items: readonly InboxItemDto[];
  opened: InboxItemDto | undefined;
  update: (change: (items: InboxItemDto[]) => InboxItemDto[]) => void;
}): null {
  const waiting = items.some((item) => item.answers !== null);
  const again = useEffectEvent(async () => {
    if (!waiting || document.visibilityState !== 'visible') return;
    const result = await settle(() => recheckAnsweredMessages());
    if (!result.ok) return;
    const read = new Map(result.data.map((r) => [r.id, r]));
    update((shown) => withAnswers(shown, read));
  });
  useEffect(() => {
    if (!waiting) return;
    const ask = () => void again();
    const timer = window.setInterval(ask, WAITING_POLL_MS);
    document.addEventListener('visibilitychange', ask);
    window.addEventListener('online', ask);
    return () => {
      window.clearInterval(timer);
      window.removeEventListener('online', ask);
      document.removeEventListener('visibilitychange', ask);
    };
  }, [waiting]);
  const replying = opened === undefined || opened.answers === null ? undefined : opened.id;
  useEffect(() => {
    if (replying !== undefined) void again();
  }, [replying]);
  return null;
}
