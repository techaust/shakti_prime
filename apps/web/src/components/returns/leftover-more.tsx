'use client';

import { MoreMenu, type MoreItem } from '@shakti/ui/more-menu';
import { useTranslations } from 'next-intl';
import Link from 'next/link';
import { useRef, type ComponentProps } from 'react';
import { usePartOnPress } from '../screens/use-part-on-press';

// Few leftovers are ever written off, so its question is fetched when it is asked.
const loadQuestion = () => import('./write-off-question');

/** The leftover a row stands for. */
export interface LeftoverLot {
  id: string;
  entityId: number;
  itemName: string;
  qty: string;
  /** One thing with a serial number, which goes as a whole. */
  single: boolean;
}

/**
 * What a person may do with a leftover: see where it came from, and write part or all of it off,
 * which asks how much and why, since it does not come back. Each command checks again.
 */
export function LeftoverMore({
  lot,
  canWriteOff,
  source,
}: {
  lot: LeftoverLot;
  canWriteOff: boolean;
  /** The page of what it came from, when it has one. */
  source: string | undefined;
}) {
  const t = useTranslations('returns.leftoverList');
  const shell = useTranslations('shell');
  const button = useRef<HTMLButtonElement>(null);
  const question = usePartOnPress(loadQuestion);
  const items: MoreItem[] = [
    ...(source === undefined ? [] : [{ id: 'source', label: t('seeSource'), href: source }]),
    ...(canWriteOff
      ? [
          {
            id: 'write-off',
            label: t('writeOff'),
            serious: true,
            onSelect: () => {
              if (button.current !== null) question.open(button.current);
            },
          },
        ]
      : []),
  ];
  return (
    <>
      <MoreMenu
        label={t('moreOf', { item: lot.itemName })}
        failed={shell('moreFailed')}
        linkAs={Link as NonNullable<ComponentProps<typeof MoreMenu>['linkAs']>}
        buttonRef={button}
        items={items}
      />
      {question.opened === undefined ? null : (
        <question.opened.part.WriteOffQuestion
          lot={lot}
          returnFocusTo={() => [button.current]}
          onClose={question.close}
        />
      )}
    </>
  );
}
