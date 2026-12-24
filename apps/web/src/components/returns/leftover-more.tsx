'use client';

import { Input, toast } from '@shakti/ui';
import { MoreMenu, type MoreItem } from '@shakti/ui/more-menu';
import { Question } from '@shakti/ui/question';
import { useTranslations } from 'next-intl';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { useRef, useState, type ComponentProps } from 'react';
import { scrapSurplus } from '../../actions/returns';
import { plainQty } from '../../screens/dispatch';
import { lineQty } from '../../screens/returns';
import { FailureWords } from '../screens/failure';
import { useCommand } from '../screens/use-command';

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
  const router = useRouter();
  const button = useRef<HTMLButtonElement>(null);
  const [asking, setAsking] = useState(false);
  const [typed, setTyped] = useState(plainQty(lot.qty));
  const scrap = useCommand(scrapSurplus, String(asking));
  const amount = lineQty(typed, lot.qty);
  const items: MoreItem[] = [
    ...(source === undefined ? [] : [{ id: 'source', label: t('seeSource'), href: source }]),
    ...(canWriteOff
      ? [
          {
            id: 'write-off',
            label: t('writeOff'),
            serious: true,
            onSelect: () => {
              setTyped(plainQty(lot.qty));
              setAsking(true);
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
      {asking ? (
        <Question
          open
          onOpenChange={setAsking}
          title={t('writeOffTitle', { item: lot.itemName })}
          detail={t('writeOffNote', { qty: plainQty(lot.qty) })}
          confirmLabel={t('writeOff')}
          keepLabel={t('keep')}
          serious
          pending={scrap.pending}
          error={scrap.failure === undefined ? undefined : <FailureWords failure={scrap.failure} />}
          returnFocusTo={() => [button.current]}
          failed={t('writeOffFailed')}
          {...(lot.single
            ? {}
            : {
                field: {
                  label: t('howMuch'),
                  helper: t('most', { qty: plainQty(lot.qty) }),
                  control: (
                    <Input
                      inputMode="decimal"
                      autoComplete="off"
                      maxLength={13}
                      value={typed}
                      onChange={(event) => {
                        setTyped(event.target.value);
                      }}
                    />
                  ),
                  problem:
                    amount.kind === 'qty'
                      ? undefined
                      : amount.kind === 'wrong' && amount.why === 'over'
                        ? t('over', { qty: plainQty(lot.qty) })
                        : t('noNumber'),
                },
              })}
          reason={{
            label: t('why'),
            required: true,
            maxLength: 300,
            missingText: t('whyMissing'),
          }}
          onConfirm={(reason) => {
            scrap.run(
              {
                entityId: lot.entityId,
                lotId: lot.id,
                qty: lot.single ? lot.qty : amount.kind === 'qty' ? amount.qty : '',
                reason,
              },
              () => {
                toast.success(t('writtenOff', { item: lot.itemName }));
                setAsking(false);
                router.refresh();
              },
            );
          }}
        />
      ) : null}
    </>
  );
}
