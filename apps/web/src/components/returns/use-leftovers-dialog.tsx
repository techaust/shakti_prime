'use client';

import type { SurplusSuggestionsDto } from '@shakti/contracts';
import { Field, Input, toast } from '@shakti/ui';
import { ChoiceError } from '@shakti/ui/checkbox';
import { useTranslations } from 'next-intl';
import { useRouter } from 'next/navigation';
import { useState } from 'react';
import { reuseSurplus } from '../../actions/returns';
import { plainQty } from '../../screens/dispatch';
import { lineQty } from '../../screens/returns';
import { FormDialog } from '../dispatch/dispatch-actions';
import { formText } from '../screens/form-data';
import { useCommand } from '../screens/use-command';
import type { LeftoverLine } from './leftover-stock';

const boxName = (lotId: string) => `lot-${lotId}`;
const boxId = (lotId: string) => `leftover-lot-${lotId}`;

/**
 * Use leftover stock on a draft dispatch's line (R2): the leftover lots of the line's item in the
 * dispatch's hub, a quantity for each lot or a tick for each serial. A quantity that cannot be is
 * said at its box, and nothing is taken without it. Loaded on first use by `LeftoverStock`, so the
 * picking screen carries the dialog's code only once it is opened.
 */
export function UseLeftoversDialog({
  entityId,
  dispatchId,
  line,
  lots,
  onClose,
}: {
  entityId: number;
  dispatchId: string;
  line: LeftoverLine;
  lots: SurplusSuggestionsDto['items'][number]['lots'];
  onClose: () => void;
}) {
  const t = useTranslations('returns.leftovers');
  const router = useRouter();
  const reuse = useCommand(reuseSurplus);
  const [problems, setProblems] = useState<Readonly<Record<string, string>>>({});
  const [nothing, setNothing] = useState(false);
  return (
    <FormDialog
      id="leftover-use"
      title={t('useTitle', { item: line.itemName })}
      intro={t('useIntro', { open: plainQty(String(line.open)) })}
      confirm={t('useConfirm')}
      pending={reuse.pending}
      failure={reuse.failure}
      onClose={onClose}
      onSubmit={(data) => {
        const typed = lots.map((lot) => ({
          lot,
          qty:
            lot.serialNo === null
              ? lineQty(formText(data, boxName(lot.lotId)), lot.qty)
              : data.get(boxName(lot.lotId)) === 'on'
                ? ({ kind: 'qty', qty: '1' } as const)
                : ({ kind: 'none' } as const),
        }));
        const problems = Object.fromEntries(
          typed.flatMap(({ lot, qty }) =>
            qty.kind !== 'wrong'
              ? []
              : [
                  [
                    lot.lotId,
                    qty.why === 'over'
                      ? t('lotOver', { qty: plainQty(lot.qty) })
                      : t('lotNoNumber'),
                  ],
                ],
          ),
        );
        const taken = typed.flatMap(({ lot, qty }) =>
          qty.kind === 'qty' ? [{ lotId: lot.lotId, qty: qty.qty }] : [],
        );
        const wrong = lots.find((lot) => lot.lotId in problems);
        const nothing = wrong === undefined && taken.length === 0;
        setProblems(problems);
        setNothing(nothing);
        if (wrong !== undefined || nothing) {
          document.getElementById(boxId((wrong ?? lots[0])?.lotId ?? ''))?.focus();
          return;
        }
        reuse.run({ entityId, dispatchId, lineId: line.id, lots: taken }, (answer) => {
          toast.success(t('used', { qty: plainQty(answer.qty), item: line.itemName }));
          onClose();
          router.refresh();
        });
      }}
    >
      <div className="flex flex-col gap-3">
        {lots.map((lot) =>
          lot.serialNo === null ? (
            <Field
              key={lot.lotId}
              id={boxId(lot.lotId)}
              label={t('lotQty', { qty: plainQty(lot.qty) })}
              error={problems[lot.lotId]}
            >
              <Input name={boxName(lot.lotId)} inputMode="decimal" autoComplete="off" />
            </Field>
          ) : (
            <label key={lot.lotId} className="flex items-center gap-2 text-sm">
              <input
                id={boxId(lot.lotId)}
                type="checkbox"
                name={boxName(lot.lotId)}
                className="accent-accent size-4"
              />
              {lot.serialNo}
            </label>
          ),
        )}
      </div>
      {nothing ? (
        <div role="alert">
          <ChoiceError id="leftover-lots-error">
            {t(lots.some((lot) => lot.serialNo === null) ? 'lotNone' : 'serialNone')}
          </ChoiceError>
        </div>
      ) : null}
    </FormDialog>
  );
}
