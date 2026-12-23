'use client';

import type { InboxItemDto } from '@shakti/contracts';
import { useTranslations } from 'next-intl';
import Link from 'next/link';
import { useEffect, useEffectEvent } from 'react';
import { recheckAnsweredMessages } from '../../actions/agents';
import { messagesHref } from '../../screens/messaging/links';
import { WAITING_POLL_MS } from '../../screens/messaging/waiting';
import { momentValues } from '../date-time';
import { settle } from '../screens/settle';

type Answers = InboxItemDto['answers'];

/**
 * That the customer wrote again after a reply was drafted, and when, with the way to the chat: the
 * words may no longer answer what they ask. Nothing when they have not. In a dialog (`live`) it is
 * read out when it comes while the dialog is open; over words being written (`newTab`) the chat
 * opens beside them.
 */
export function WroteAgain({
  item,
  live = false,
  newTab = false,
}: {
  item: Pick<InboxItemDto, 'entityId' | 'answers'>;
  live?: boolean;
  newTab?: boolean;
}) {
  const t = useTranslations('agents.inbox');
  const { answers } = item;
  if (answers === null) return null;
  const note =
    answers.wroteAgainAt === null ? null : (
      <div
        role={live ? undefined : 'note'}
        className="border-border bg-surface-2 text-text flex flex-col items-start gap-1 rounded-md border p-3 text-sm"
      >
        <p>{t.rich('wroteAgain', momentValues(answers.wroteAgainAt))}</p>
        <Link
          href={messagesHref(item.entityId, answers.threadId)}
          className="text-accent-text underline-offset-4 hover:underline"
          {...(newTab ? { target: '_blank' } : {})}
        >
          {t('openChat')}
          {newTab ? <span className="sr-only">{t('newTab')}</span> : null}
        </Link>
      </div>
    );
  // The region stands before its words come: one added together with them is not read out.
  return live ? (
    <div role="status" className="empty:hidden">
      {note}
    </div>
  ) : (
    note
  );
}

/** What a reply answers after another read of it: an older read never takes back a newer time. */
function newer(shown: Answers, read: Answers): Answers {
  if (shown === null || read === null) return read;
  const at = (answers: NonNullable<Answers>) => Date.parse(answers.wroteAgainAt ?? '') || 0;
  return at(read) > at(shown) ? read : shown;
}

/** The items with what each drafted reply answers now; the same list when nothing has changed. */
function withAnswers(items: InboxItemDto[], read: ReadonlyMap<string, Answers>): InboxItemDto[] {
  const next = items.map((item) => {
    const now = read.get(item.id);
    if (now === undefined) return item;
    const answers = newer(item.answers, now);
    return answers === item.answers ? item : { ...item, answers };
  });
  return next.some((item, at) => item !== items[at]) ? next : items;
}

/**
 * Keeps what the listed replies say of their chats true while they wait: read again as the waiting
 * chats are, while the page is in view, on coming back to it, and at once when a question or an
 * edit of one opens (`opened`). No card comes or goes by it, and a missed read waits for the next.
 */
export function useWroteAgain(
  items: readonly InboxItemDto[],
  opened: InboxItemDto | undefined,
  update: (change: (items: InboxItemDto[]) => InboxItemDto[]) => void,
): void {
  const waiting = items.some((item) => item.answers !== null);
  const again = useEffectEvent(async () => {
    if (!waiting || document.visibilityState !== 'visible') return;
    const result = await settle(() => recheckAnsweredMessages());
    if (!result.ok) return;
    const read = new Map(result.data.map((r) => [r.id, r.answers]));
    update((shown) => withAnswers(shown, read));
  });
  useEffect(() => {
    if (!waiting) return;
    const ask = () => void again();
    const timer = window.setInterval(ask, WAITING_POLL_MS);
    document.addEventListener('visibilitychange', ask);
    return () => {
      window.clearInterval(timer);
      document.removeEventListener('visibilitychange', ask);
    };
  }, [waiting]);
  const replying = opened === undefined || opened.answers === null ? undefined : opened.id;
  useEffect(() => {
    if (replying !== undefined) void again();
  }, [replying]);
}
