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
  Textarea,
  toast,
  type ReturnFocusTo,
} from '@shakti/ui';
import { useTranslations } from 'next-intl';
import { useState, type SyntheticEvent } from 'react';
import { cancelStockCount } from '../../../actions/stock-counts';
import { useFieldFailure } from '../../screens/failure';
import { SaveFailure } from '../../screens/save-failure';
import { formText } from '../../screens/form-data';
import { useCommand } from '../../screens/use-command';

/**
 * Cancel a count, with why; nothing moves (`inventory.stock.adjust`). On the counts list for one not
 * yet started, and on the review of any other live one.
 */
export function CancelCountDialog({
  entityId,
  countId,
  returnFocusTo,
  onClose,
  onCancelled,
}: {
  entityId: number;
  countId: string;
  returnFocusTo: ReturnFocusTo;
  onClose: () => void;
  /** After the count is cancelled and the dialog closed: the screen shows it so. */
  onCancelled: () => void;
}) {
  const t = useTranslations('inventory.counts.review.cancel');
  const common = useTranslations('common');
  const { run, pending, failure } = useCommand(cancelStockCount);
  const { fieldError, formFailure } = useFieldFailure(failure, ['cancelReason']);
  const [problem, setProblem] = useState(false);

  function submit(e: SyntheticEvent<HTMLFormElement>) {
    e.preventDefault();
    if (pending) return;
    const cancelReason = formText(new FormData(e.currentTarget), 'cancelReason');
    if (cancelReason.length < 3 || cancelReason.length > 300) {
      setProblem(true);
      return;
    }
    setProblem(false);
    run({ entityId, countId, cancelReason }, () => {
      toast.success(t('cancelled'));
      onClose();
      onCancelled();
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
          <Field
            id="count-cancel-reason"
            label={t('reason')}
            helper={t('reasonHelper')}
            error={problem ? t('reasonInvalid') : fieldError('cancelReason')}
          >
            <Textarea name="cancelReason" rows={3} maxLength={300} />
          </Field>
          <SaveFailure failure={formFailure} />
          <DialogFooter>
            <Button variant="secondary" onClick={onClose}>
              {common('notNow')}
            </Button>
            <Button type="submit" variant="danger" pending={pending}>
              {t('submit')}
            </Button>
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  );
}
