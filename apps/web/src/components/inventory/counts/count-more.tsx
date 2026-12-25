'use client';

import { MoreMenu, type MoreItem } from '@shakti/ui/more-menu';
import { useTranslations } from 'next-intl';
import Link from 'next/link';
import { use, useRef, type ComponentProps } from 'react';
import { CountTasksContext } from './count-tasks';

/** The rest of what a person may do with the count: other pages of it, and cancelling it last. */
export function CountMore({
  label,
  links,
  cancels,
}: {
  label: string;
  links: readonly { id: string; label: string; href: string }[];
  /** The person may cancel it, and it is not finished. */
  cancels: boolean;
}) {
  const t = useTranslations('inventory.counts');
  const shell = useTranslations('shell');
  const { cancel } = use(CountTasksContext);
  const button = useRef<HTMLButtonElement>(null);
  if (links.length === 0 && !cancels) return null;
  return (
    <MoreMenu
      label={label}
      failed={shell('moreFailed')}
      linkAs={Link as NonNullable<ComponentProps<typeof MoreMenu>['linkAs']>}
      buttonRef={button}
      items={[
        ...links,
        ...(cancels
          ? [
              {
                id: 'cancel',
                label: t('cancelCount'),
                serious: true,
                onSelect: () => {
                  if (button.current !== null) cancel(button.current);
                },
              } satisfies MoreItem,
            ]
          : []),
      ]}
    />
  );
}
