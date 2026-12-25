'use client';

import { Button, EmptyState } from '@shakti/ui';
import { DoneIcon } from '@shakti/ui/icons';
import { useTranslations } from 'next-intl';
import Link from 'next/link';

/** A lead's page once the reader's result gave the lead to a colleague: their next call is there. */
export function HandedOn() {
  const t = useTranslations('leadPage.handedOn');
  return (
    <EmptyState
      icon={<DoneIcon />}
      title={t('title')}
      message={t('message')}
      action={
        <Button asChild>
          <Link href="/calling">{t('openCalls')}</Link>
        </Button>
      }
    />
  );
}
