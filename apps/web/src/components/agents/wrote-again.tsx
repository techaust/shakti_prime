'use client';

import type { InboxItemDto } from '@shakti/contracts';
import { useTranslations } from 'next-intl';
import Link from 'next/link';
import { messagesHref } from '../../screens/messaging/links';
import { momentValues } from '../date-time';

/**
 * That the customer wrote again after a reply was drafted, and when, with the way to the chat: the
 * words may no longer answer what they ask. Nothing when they have not. In a dialog (`live`) it is
 * read out when it comes while the dialog is open, and that the visit it is about has ended takes
 * its place, since the reply can no longer be sent (its card says so itself); over words being written (`newTab`) the chat
 * opens beside them.
 */
export function WroteAgain({
  item,
  live = false,
  newTab = false,
}: {
  item: Pick<InboxItemDto, 'entityId' | 'answers' | 'visitEnded'>;
  live?: boolean;
  newTab?: boolean;
}) {
  const t = useTranslations('agents.inbox');
  const { answers } = item;
  if (answers === null) return null;
  const note =
    live && item.visitEnded ? (
      <p className="border-border bg-surface-2 text-text rounded-md border p-3 text-sm">
        {t('visitEnded')}
      </p>
    ) : answers.wroteAgainAt === null ? null : (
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
  // The region stands before its words come: one added together with them is not read out, and one
  // that is not displayed is not there. Empty, it takes no room.
  return live ? (
    <div role="status" className={note === null ? 'sr-only' : undefined}>
      {note}
    </div>
  ) : (
    note
  );
}
