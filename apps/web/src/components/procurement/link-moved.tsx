'use client';

import type { ItemLinkAsRead } from '@shakti/contracts';
import { ChangedFacts } from '@shakti/ui/changed-facts';
import { useTranslations } from 'next-intl';
import { useAsRead } from '../screens/use-as-read';
import type { CommandFailure } from '../screens/use-command';

/**
 * What a colleague changed of an item on the vendor's list between the page and the press that adds
 * it or takes it off. Fetched only once such a press was refused. The page is read again beside it,
 * so the next press is of the row as it is now.
 */
export function LinkMoved({
  itemName,
  seen,
  failure,
}: {
  itemName: string;
  /** What the refused press sent. */
  seen: ItemLinkAsRead;
  failure: CommandFailure;
}) {
  const t = useTranslations('procurement.itemForm');
  const page = useTranslations('procurement.vendorPage');
  const common = useTranslations('common');
  const yes = (is: boolean) => common(is ? 'yes' : 'no');
  const { changed } = useAsRead(seen, failure, {
    supplies: { label: t('supplies'), show: yes },
    vendorItemCode: { label: t('code'), show: (code) => code },
    isPreferred: { label: t('preferred'), show: yes },
  });
  return changed === undefined ? null : (
    <ChangedFacts {...changed} title={page('changed', { item: itemName })} />
  );
}
