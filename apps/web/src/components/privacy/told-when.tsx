'use client';

import { StatusBadge } from '@shakti/ui';
import { useTranslations } from 'next-intl';
import { formatDateTime } from '../../screens/format';

/** When a party was told, or by when they are to be, marked once that time has passed. */
export function ToldWhen({ told, due, late }: { told: string | null; due: string; late: boolean }) {
  const t = useTranslations('privacy.incidents');
  if (told !== null) return <span>{t('toldAt', { at: formatDateTime(told) })}</span>;
  return (
    <span className="flex flex-wrap items-center gap-2">
      {t('toldBy', { at: formatDateTime(due) })}
      {late ? <StatusBadge tone="danger">{t('late')}</StatusBadge> : null}
    </span>
  );
}
