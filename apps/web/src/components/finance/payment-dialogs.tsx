'use client';

import type { PaymentMilestoneDto, ProformaDto } from '@shakti/contracts';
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
} from '@shakti/ui';
import { useTranslations } from 'next-intl';
import type { SyntheticEvent } from 'react';
import { cancelProforma, waiveMilestone } from '../../actions/finance';
import { MILESTONE_REASON_MAX } from '../../screens/contract-values';
import { formatRupees } from '../../screens/format';
import { moreButton } from '../sales-lists/use-refusal';
import { FailureMessage, useFieldFailure } from '../screens/failure';
import { formText } from '../screens/form-data';
import { useRecordCommand } from '../screens/record-watch';

/** What a reason dialog acts on: a payment to waive, or a proforma to cancel. */
export type PaymentDialogTarget =
  { kind: 'waive'; milestone: PaymentMilestoneDto } | { kind: 'cancel'; proforma: ProformaDto };

/**
 * The Payments tab's two moves that need a reason: the Executive waives a payment
 * (`finance.milestone.waive`), Accounts cancel a proforma (`finance.proforma.cancel`).
 */
export function PaymentDialog({
  target,
  onClose,
  onDone,
}: {
  target: PaymentDialogTarget;
  onClose: () => void;
  /** Called with the sentence the toast shows once the move is saved. */
  onDone: (saved: string) => void;
}) {
  const t = useTranslations(`finance.${target.kind}`);
  const named = useTranslations('finance.waive');
  const tab = useTranslations('finance.tab');
  const common = useTranslations('common');
  const reasonFor = `${target.kind}:${target.kind === 'waive' ? target.milestone.id : target.proforma.id}`;
  const waive = useRecordCommand(waiveMilestone, { onUnsure: onClose, reasonFor });
  const cancel = useRecordCommand(cancelProforma, { onUnsure: onClose, reasonFor });
  const command = target.kind === 'waive' ? waive : cancel;
  const { fieldError, formFailure } = useFieldFailure(command.failure, ['reason']);

  function submit(e: SyntheticEvent<HTMLFormElement>) {
    e.preventDefault();
    if (command.pending) return;
    const reason = formText(new FormData(e.currentTarget), 'reason').trim();
    const done = () => {
      onDone(t('done'));
    };
    if (target.kind === 'waive') {
      waive.run(
        { entityId: target.milestone.entityId, milestoneId: target.milestone.id, reason },
        done,
      );
    } else {
      cancel.run(
        { entityId: target.proforma.entityId, proformaId: target.proforma.id, reason },
        done,
      );
    }
  }

  return (
    <Dialog
      open
      onOpenChange={(isOpen) => {
        if (!isOpen) onClose();
      }}
    >
      <DialogContent
        closeLabel={common('close')}
        {...(target.kind === 'cancel'
          ? {
              returnFocusTo: moreButton(
                tab('moreProforma', { number: target.proforma.proformaNo }),
              ),
            }
          : {})}
      >
        <form onSubmit={submit} className="flex flex-col gap-4" noValidate>
          <DialogHeader>
            <DialogTitle>{t('title')}</DialogTitle>
            <DialogDescription>
              {target.kind === 'waive'
                ? named('intro', {
                    payment: target.milestone.label,
                    amount: formatRupees(target.milestone.amount),
                  })
                : `${t('intro')} ${target.proforma.proformaNo}`}
            </DialogDescription>
          </DialogHeader>
          <Field
            id={`payment-${target.kind}-reason`}
            label={t('reason')}
            error={fieldError('reason')}
          >
            <Textarea
              name="reason"
              defaultValue={command.typed}
              maxLength={MILESTONE_REASON_MAX}
              rows={3}
              required
            />
          </Field>
          <FailureMessage failure={formFailure} />
          <DialogFooter>
            <Button variant="secondary" onClick={onClose}>
              {common('cancel')}
            </Button>
            <Button type="submit" variant="danger" pending={command.pending}>
              {t('submit')}
            </Button>
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  );
}
