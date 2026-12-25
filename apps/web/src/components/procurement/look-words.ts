import { useTranslations } from 'next-intl';

/** What a search in the order's form says while it looks and when it could not. */
export function useLookWords() {
  const t = useTranslations('procurement.orderForm');
  return { waiting: t('looking'), failed: t('lookFailed'), again: t('tryAgain') };
}
