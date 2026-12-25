'use client';

import { useTranslations } from 'next-intl';
import { useLeaveGuard } from '../screens/use-leave-guard';

/**
 * Asks before a page is left while one of its new keys has not been copied. In a file of its own:
 * a page of keys fetches it with the first key somebody makes (`loadKeyGuard()`).
 */
export function KeyGuard({ waiting }: { waiting: boolean }) {
  const t = useTranslations('leadSources');
  return useLeaveGuard(waiting, {
    words: { title: t('keyLeaveTitle'), body: t('keyLeaveBody') },
  }).question;
}
