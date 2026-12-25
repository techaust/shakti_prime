'use client';

import { useTranslations } from 'next-intl';

/** The total beside a form's button, dimmed while it is not of the lines as they stand. */
export function ShortTotal({
  amount,
  old,
  working,
}: {
  /** None while there is no line to total. */
  amount: string | undefined;
  /** It is of the lines before the last change. */
  old: boolean;
  working: boolean;
}) {
  const t = useTranslations('salesBuilder');
  return (
    <p className={`flex flex-col text-right max-md:text-left ${old ? 'text-text-muted' : ''}`}>
      <span className="text-text-muted text-caption">
        {/* Beside the button, which waits for it. */}
        {t(working ? 'workingOut' : 'withGst')}
      </span>
      <span className="text-h3 tabular-nums">{amount ?? t('noAmount')}</span>
    </p>
  );
}

/** Reads the total out, only once it is of the lines as they stand: nobody hears the old one as the new. */
export function SpokenTotal({ amount, old }: { amount: string | undefined; old: boolean }) {
  const t = useTranslations('salesBuilder');
  return (
    <p role="status" className="sr-only">
      {amount === undefined || old ? '' : t('announce', { amount })}
    </p>
  );
}
