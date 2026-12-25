'use client';

import type { PrivacyCopyChatAsRead } from '@shakti/contracts';
import { ChangedFacts } from '@shakti/ui/changed-facts';
import { useTranslations } from 'next-intl';
import { useAsRead } from '../screens/use-as-read';
import type { CommandFailure } from '../screens/use-command';

/**
 * That a message came in a chat since the case was read, so nothing was said of it. The message is
 * read by opening the case again, which draws the chat anew. Loaded when a choice meets it.
 */
export function CopyChatChanged({
  page,
  failure,
  openAgain,
}: {
  page: PrivacyCopyChatAsRead;
  failure: CommandFailure;
  openAgain: () => void;
}) {
  const t = useTranslations('privacy.copy.chats');
  const { changed } = useAsRead(page, failure, { at: { label: t('lastMessage') } }, openAgain);
  return changed === undefined ? null : <ChangedFacts {...changed} />;
}
