import { useTranslations } from 'next-intl';

/** How near a case's day is, in words: a day late, today, tomorrow, in some days. */
export function DueWords({ days }: { days: number }) {
  const t = useTranslations('privacy.due');
  if (days < 0) {
    return <span className="text-danger font-medium">{t('late', { count: -days })}</span>;
  }
  return (
    <span className={days <= 1 ? 'text-warning font-medium' : undefined}>
      {days === 0 ? t('today') : days === 1 ? t('tomorrow') : t('inDays', { count: days })}
    </span>
  );
}
