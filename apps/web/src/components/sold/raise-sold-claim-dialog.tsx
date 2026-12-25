'use client';

import { Field, Select, Textarea, toast, type ReturnFocusTo } from '@shakti/ui';
import { useTranslations } from 'next-intl';
import { useState } from 'react';
import { raiseWarrantyClaim } from '../../actions/warranty';
import { formatDate } from '../../screens/format';
import { FormDialog } from '../dispatch/dispatch-actions';
import { useFieldFailure } from '../screens/failure';
import { formText } from '../screens/form-data';
import { useCommand } from '../screens/use-command';
import type { SoldGoods } from './raise-sold-claim-button';

const keyOf = (g: SoldGoods) => `${g.orderId}:${g.itemId}`;

/** The product that failed and what the customer says of it; the order names the customer. */
export function RaiseSoldClaimDialog({
  entityId,
  goods,
  showOrder,
  returnFocusTo,
  onClose,
  onSaved,
}: {
  entityId: number;
  goods: readonly SoldGoods[];
  showOrder: boolean;
  returnFocusTo: ReturnFocusTo;
  onClose: () => void;
  onSaved: () => void;
}) {
  const t = useTranslations('soldOrders.warranty.dialog');
  const { run, pending, failure } = useCommand(raiseWarrantyClaim);
  const { fieldError, formFailure } = useFieldFailure(failure, ['reportedFault']);
  const [problem, setProblem] = useState(false);

  function submit(data: FormData) {
    if (pending) return;
    const chosen = goods.find((g) => keyOf(g) === formText(data, 'product'));
    const reportedFault = formText(data, 'reportedFault').trim();
    const wrong = reportedFault.length < 3 || reportedFault.length > 1000;
    setProblem(wrong);
    if (wrong || chosen === undefined) return;
    run({ entityId, orderId: chosen.orderId, itemId: chosen.itemId, reportedFault }, (claim) => {
      toast.success(t('raised', { claim: claim.claimNo }));
      onSaved();
    });
  }

  return (
    <FormDialog
      id="sold-claim"
      title={t('title')}
      intro={t('intro')}
      confirm={t('submit')}
      pending={pending}
      failure={formFailure}
      returnFocusTo={returnFocusTo}
      onClose={onClose}
      onSubmit={submit}
    >
      <Field id="sold-claim-product" label={t('product')}>
        <Select name="product">
          {goods.map((g) => {
            const words = { product: g.name, date: formatDate(g.deliveredOn) };
            return (
              <option key={keyOf(g)} value={keyOf(g)}>
                {showOrder
                  ? t('productOfOrder', { ...words, soNo: g.soNo })
                  : t('productOption', words)}
              </option>
            );
          })}
        </Select>
      </Field>
      <Field
        id="sold-claim-fault"
        label={t('fault')}
        helper={t('faultHelper')}
        error={problem ? t('faultInvalid') : fieldError('reportedFault')}
      >
        <Textarea name="reportedFault" rows={4} maxLength={1000} />
      </Field>
    </FormDialog>
  );
}
