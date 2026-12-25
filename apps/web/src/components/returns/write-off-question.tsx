'use client';

import { Input, toast, type ReturnFocusTo } from '@shakti/ui';
import { Question } from '@shakti/ui/question';
import { useTranslations } from 'next-intl';
import { useRouter } from 'next/navigation';
import { useState } from 'react';
import { scrapSurplus } from '../../actions/returns';
import { plainQty } from '../../screens/dispatch';
import { lineQty, QTY_WORDS } from '../../screens/returns';
import { FailureWords } from '../screens/save-failure';
import { useCommand } from '../screens/use-command';
import type { LeftoverLot } from './leftover-more';

/** Part or all of a leftover leaves for good: how much, and why. */
export function WriteOffQuestion({
  lot,
  returnFocusTo,
  onClose,
}: {
  lot: LeftoverLot;
  returnFocusTo: ReturnFocusTo;
  onClose: () => void;
}) {
  const t = useTranslations('returns.leftoverList');
  const router = useRouter();
  const [typed, setTyped] = useState(plainQty(lot.qty));
  const scrap = useCommand(scrapSurplus);
  const amount = lineQty(typed, lot.qty);
  return (
    <Question
      open
      onOpenChange={onClose}
      title={t('writeOffTitle', { item: lot.itemName })}
      detail={t('writeOffNote', { qty: plainQty(lot.qty) })}
      confirmLabel={t('writeOff')}
      keepLabel={t('keep')}
      serious
      pending={scrap.pending}
      error={scrap.failure === undefined ? undefined : <FailureWords failure={scrap.failure} />}
      returnFocusTo={returnFocusTo}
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
                  : t(amount.kind === 'wrong' ? QTY_WORDS[amount.why] : 'noNumber', {
                      qty: plainQty(lot.qty),
                    }),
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
            onClose();
            router.refresh();
          },
        );
      }}
    />
  );
}
