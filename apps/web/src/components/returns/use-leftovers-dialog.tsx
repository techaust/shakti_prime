'use client';

import type { SurplusSuggestionsDto } from '@shakti/contracts';
import { Field, Input, toast } from '@shakti/ui';
import { useTranslations } from 'next-intl';
import { useRouter } from 'next/navigation';
import { reuseSurplus } from '../../actions/returns';
import { plainQty } from '../../screens/dispatch';
import { typedQty } from '../../screens/returns';
import { FormDialog } from '../dispatch/dispatch-actions';
import { formText } from '../screens/form-data';
import { useCommand } from '../screens/use-command';
import type { LeftoverLine } from './leftover-stock';

/**
 * Use leftover stock on a draft dispatch's line (R2): the leftover lots of the line's item in the
 * dispatch's hub, a quantity for each lot or a tick for each serial. Loaded on first use by
 * `LeftoverStock`, so the picking screen carries the dialog's code only once it is opened.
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
        const taken = lots.flatMap((lot) => {
          const qty =
            lot.serialNo === null
              ? typedQty(formText(data, `lot-${lot.lotId}`))
              : data.get(`lot-${lot.lotId}`) === 'on'
                ? '1'
                : undefined;
          return qty === undefined ? [] : [{ lotId: lot.lotId, qty }];
        });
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
              id={`leftover-lot-${lot.lotId}`}
              label={t('lotQty', { qty: plainQty(lot.qty) })}
            >
              <Input name={`lot-${lot.lotId}`} inputMode="decimal" autoComplete="off" />
            </Field>
          ) : (
            <label key={lot.lotId} className="flex items-center gap-2 text-sm">
              <input type="checkbox" name={`lot-${lot.lotId}`} className="accent-accent size-4" />
              {lot.serialNo}
            </label>
          ),
        )}
      </div>
    </FormDialog>
  );
}
