import { NoticeBand } from '@shakti/ui/notice-band';
import { useTranslations } from 'next-intl';

/**
 * On a customer's page while an erasure of one of its people waits for an open order
 * (fu-erase-own): nothing new is written about them but what the order needs. It names no one, as
 * the name is erased already, and takes nothing, so that a page puts it where it needs it.
 */
export function ErasureWaitsLine() {
  const t = useTranslations('privacy.customerWaits');
  return <NoticeBand tone="plain" title={t('title')} detail={t('detail')} />;
}
