'use client';

import { StatusBadge } from '@shakti/ui';
import { useTranslations } from 'next-intl';
import { formatDateTime } from '../../screens/format';

/** When a party was told, or by when they are to be, marked once that time has passed. */
export function ToldWhen({
  told,
  due,
  late,
  closed = false,
}: {
  told: string | null;
  due: string;
  late: boolean;
  /** The incident is closed, so nobody is told any more. */
  closed?: boolean;
}) {
  const t = useTranslations('privacy.incidents');
  if (told !== null) return <span>{t('toldAt', { at: formatDateTime(told) })}</span>;
  if (closed) return <span>{t('notTold')}</span>;
  return (
    <span className="flex flex-wrap items-center gap-2">
      {t('toldBy', { at: formatDateTime(due) })}
      {late ? <StatusBadge tone="danger">{t('late')}</StatusBadge> : null}
    </span>
  );
}
