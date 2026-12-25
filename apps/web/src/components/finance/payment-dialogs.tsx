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
import { ChangedFacts, type ChangedFactsProps } from '@shakti/ui/changed-facts';
import { useTranslations } from 'next-intl';
import type { SyntheticEvent } from 'react';
import { cancelProforma, letGoMilestone, waiveMilestone } from '../../actions/finance';
import { MILESTONE_REASON_MAX } from '../../screens/contract-values';
import { formatRupees } from '../../screens/format';
import { moreButton } from '../sales-lists/use-refusal';
import { FailureMessage, useFieldFailure } from '../screens/failure';
import { formText } from '../screens/form-data';
import { useRecordCommand } from '../screens/record-watch';
import { useAsRead } from '../screens/use-as-read';
import type { CommandFailure } from '../screens/use-command';

interface PaymentTarget {
  kind: 'waive' | 'letGo';
  milestone: PaymentMilestoneDto;
}
interface ProformaTarget {
  kind: 'cancel';
  proforma: ProformaDto;
}
/** What a reason dialog acts on: a payment to waive or let the goods go before, or a proforma to cancel. */
export type PaymentDialogTarget = PaymentTarget | ProformaTarget;

interface DialogProps<T> {
  target: T;
  onClose: () => void;
  /** Called with the sentence the toast shows once the move is saved. */
  onDone: (saved: string) => void;
}

/** The Payments tab's moves that need a reason. */
export function PaymentDialog({ target, ...on }: DialogProps<PaymentDialogTarget>) {
  return target.kind === 'cancel' ? (
    <CancelProforma target={target} {...on} />
  ) : (
    <DecidePayment target={target} {...on} />
  );
}

/**
 * The Executive waives a payment (`finance.milestone.waive`), or lets the goods go before it is in
 * (`finance.milestone.let_go`), deciding on the sum the page shows.
 */
function DecidePayment({ target, onClose, onDone }: DialogProps<PaymentTarget>) {
  const { kind, milestone } = target;
  const t = useTranslations(`finance.${kind}`);
  const tab = useTranslations('finance.tab.columns');
  const states = useTranslations('finance.state');
  const on = { onUnsure: onClose, reasonFor: `${kind}:${milestone.id}` };
  const waive = useRecordCommand(waiveMilestone, on);
  const letGo = useRecordCommand(letGoMilestone, on);
  const command = kind === 'waive' ? waive : letGo;
  const { state, amount, paidAmount } = milestone;
  const { seen, changed, otherFailure } = useAsRead(
    { state, amount, paidAmount },
    command.failure,
    {
      state: { label: tab('status'), show: (value) => states(value) },
      amount: { label: tab('amount'), show: formatRupees },
      paidAmount: { label: tab('paid'), show: formatRupees },
    },
  );
  return (
    <ReasonDialog
      kind={kind}
      intro={t('intro', { payment: milestone.label, amount: formatRupees(seen.amount) })}
      serious={kind === 'waive'}
      command={command}
      failure={otherFailure}
      changed={changed}
      onClose={onClose}
      onSubmit={(reason) => {
        command.run(
          { entityId: milestone.entityId, milestoneId: milestone.id, reason, seen },
          () => {
            onDone(t('done'));
          },
        );
      }}
    />
  );
}

/** Accounts cancel a proforma (`finance.proforma.cancel`). */
function CancelProforma({ target: { proforma }, onClose, onDone }: DialogProps<ProformaTarget>) {
  const t = useTranslations('finance.cancel');
  const tab = useTranslations('finance.tab');
  const command = useRecordCommand(cancelProforma, {
    onUnsure: onClose,
    reasonFor: `cancel:${proforma.id}`,
  });
  return (
    <ReasonDialog
      kind="cancel"
      intro={`${t('intro')} ${proforma.proformaNo}`}
      serious
      command={command}
      failure={command.failure}
      onClose={onClose}
      returnFocusTo={moreButton(tab('moreProforma', { number: proforma.proformaNo }))}
      onSubmit={(reason) => {
        command.run({ entityId: proforma.entityId, proformaId: proforma.id, reason }, () => {
          onDone(t('done'));
        });
      }}
    />
  );
}

/** The question and its reason, the same for every move. */
function ReasonDialog({
  kind,
  intro,
  serious,
  command,
  failure,
  changed,
  onClose,
  onSubmit,
  returnFocusTo,
}: {
  kind: PaymentDialogTarget['kind'];
  intro: string;
  /** What it does cannot be taken back. */
  serious: boolean;
  command: { pending: boolean; typed?: string | undefined };
  failure: CommandFailure | undefined;
  changed?: ChangedFactsProps | undefined;
  onClose: () => void;
  onSubmit: (reason: string) => void;
  returnFocusTo?: ReturnType<typeof moreButton>;
}) {
  const t = useTranslations(`finance.${kind}`);
  const common = useTranslations('common');
  const { fieldError, formFailure } = useFieldFailure(failure, ['reason']);

  function submit(e: SyntheticEvent<HTMLFormElement>) {
    e.preventDefault();
    if (command.pending) return;
    onSubmit(formText(new FormData(e.currentTarget), 'reason').trim());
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
        {...(returnFocusTo === undefined ? {} : { returnFocusTo })}
      >
        <form onSubmit={submit} className="flex flex-col gap-4" noValidate>
          <DialogHeader>
            <DialogTitle>{t('title')}</DialogTitle>
            <DialogDescription>{intro}</DialogDescription>
          </DialogHeader>
          {changed === undefined ? null : <ChangedFacts {...changed} />}
          <Field id={`payment-${kind}-reason`} label={t('reason')} error={fieldError('reason')}>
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
            <Button
              type="submit"
              variant={serious ? 'danger' : 'primary'}
              pending={command.pending}
            >
              {t('submit')}
            </Button>
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  );
}
