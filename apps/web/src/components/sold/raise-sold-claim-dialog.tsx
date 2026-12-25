'use client';

import {
  Button,
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
  Field,
  Select,
  Textarea,
  toast,
  type ReturnFocusTo,
} from '@shakti/ui';
import { useTranslations } from 'next-intl';
import { useState, type SyntheticEvent } from 'react';
import { raiseWarrantyClaim } from '../../actions/warranty';
import { formatDate } from '../../screens/format';
import { FailureMessage, useFieldFailure } from '../screens/failure';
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
  const common = useTranslations('common');
  const { run, pending, failure } = useCommand(raiseWarrantyClaim);
  const { fieldError, formFailure } = useFieldFailure(failure, ['reportedFault']);
  const [problem, setProblem] = useState(false);

  function submit(e: SyntheticEvent<HTMLFormElement>) {
    e.preventDefault();
    if (pending) return;
    const data = new FormData(e.currentTarget);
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
    <Dialog
      open
      onOpenChange={(isOpen) => {
        if (!isOpen) onClose();
      }}
    >
      <DialogContent closeLabel={common('close')} returnFocusTo={returnFocusTo}>
        <form onSubmit={submit} className="flex flex-col gap-4" noValidate>
          <DialogHeader>
            <DialogTitle>{t('title')}</DialogTitle>
            <DialogDescription>{t('intro')}</DialogDescription>
          </DialogHeader>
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
          <FailureMessage failure={formFailure} />
          <DialogFooter>
            <Button variant="secondary" onClick={onClose}>
              {common('notNow')}
            </Button>
            <Button type="submit" pending={pending}>
              {t('submit')}
            </Button>
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  );
}
