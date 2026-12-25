'use client';

import { MoreMenu, type MoreItem } from '@shakti/ui/more-menu';
import { useTranslations } from 'next-intl';
import Link from 'next/link';
import type { Ref } from 'react';

/**
 * What a page offers beside its buttons, for the header's `more` (docs/08-design-system.md §5): the
 * kit's More menu with the app's own link. Apart from the header, so that a page without one does
 * not download it.
 */
export function PageMore({
  label,
  items,
  buttonRef,
  pending = false,
}: {
  /** The button's name: "More actions for SO-1184". */
  label: string;
  items: readonly MoreItem[];
  /** The button, for the `returnFocusTo` of a question or a dialog that an item opens. */
  buttonRef?: Ref<HTMLButtonElement>;
  /** What an item opens is on its way: the button waits. */
  pending?: boolean;
}) {
  const t = useTranslations('shell');
  return (
    <MoreMenu
      label={label}
      items={items}
      pending={pending}
      {...(buttonRef === undefined ? {} : { buttonRef })}
      failed={t('moreFailed')}
      linkAs={Link as NonNullable<Parameters<typeof MoreMenu>[0]['linkAs']>}
    />
  );
}
