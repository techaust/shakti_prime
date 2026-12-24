'use client';

import { MoreMenu, type MoreItem } from '@shakti/ui/more-menu';
import { useTranslations } from 'next-intl';
import Link from 'next/link';

/**
 * What a page offers beside its buttons, for the header's `more` (docs/08-design-system.md §5): the
 * kit's More menu with the app's own link. Apart from the header, so that a page without one does
 * not download it.
 */
export function PageMore({
  label,
  items,
}: {
  /** The button's name: "More actions for SO-1184". */
  label: string;
  items: readonly MoreItem[];
}) {
  const t = useTranslations('shell');
  return (
    <MoreMenu
      label={label}
      items={items}
      failed={t('moreFailed')}
      linkAs={Link as NonNullable<Parameters<typeof MoreMenu>[0]['linkAs']>}
    />
  );
}
