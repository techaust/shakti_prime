import { NoticeBand } from '@shakti/ui/notice-band';
import { getTranslations } from 'next-intl/server';
import type { CatalogueWrite } from '../../actions/catalogue';

/**
 * Items and kits belong to every company, so who may change them does so for all at once: said only
 * to a person whose role changes them and who cannot now, with what to do.
 */
export async function GroupNote({ write }: { write: CatalogueWrite }) {
  if (write !== 'all_companies' && write !== 'executive') return null;
  const t = await getTranslations('catalogue');
  return (
    <NoticeBand
      tone="plain"
      title={t(write === 'all_companies' ? 'groupNote.title' : 'groupNote.titleAsk')}
      detail={t(write === 'all_companies' ? 'groupNote.detail' : 'groupNote.detailAsk')}
    />
  );
}
