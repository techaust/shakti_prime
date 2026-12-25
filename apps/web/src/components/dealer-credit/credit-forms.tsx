'use client';

import type { DealerStandingRowDto, DealerTermsAsRead } from '@shakti/contracts';
import {
  Button,
  DateInput,
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
  Field,
  Input,
  toast,
  type ReturnFocusTo,
} from '@shakti/ui';
import { ChangedFacts } from '@shakti/ui/changed-facts';
import { useTranslations } from 'next-intl';
import { useState, type SyntheticEvent } from 'react';
import { readDealerStanding } from '../../actions/dealer-credit';
import { recordDealerOutstanding, setDealerTerms } from '../../actions/orders';
import { creditDaysFromTyped } from '../../screens/dealer-credit';
import { formatRupees } from '../../screens/format';
import { moneyFromTyped } from '../../screens/typed-money';
import { FollowingInput } from '../catalogue/following';
import { useSetsWhatStands } from '../sales-lists/after-lost';
import { FailureMessage, useFieldFailure } from '../screens/failure';
import { formText } from '../screens/form-data';
import { useAsRead } from '../screens/use-as-read';
import { useLeaveGuard } from '../screens/use-leave-guard';
import { useSentCommas } from '../screens/use-sent-commas';

export type CreditFormKind = 'terms' | 'dues';

/**
 * The two forms of Dealer credit, loaded when one is opened: the credit limit and days, or what
 * the dealer owes on one day. An entry replaces none before it, and closing asks before what was
 * typed is lost.
 */
export function CreditFormDialog({
  kind,
  dealer,
  company,
  returnFocusTo,
  onClose,
  onSaved,
  onMaybeSaved,
}: {
  kind: CreditFormKind;
  dealer: DealerStandingRowDto;
  /** The company the figures are for, by name. */
  company: string;
  returnFocusTo: ReturnFocusTo;
  onClose: () => void;
  onSaved: () => void;
  /** The answer never came: what the page behind shows is read again, and the form stays. */
  onMaybeSaved: () => void;
}) {
  const common = useTranslations('common');
  const [typed, setTyped] = useState(false);
  const guard = useLeaveGuard(typed);
  const close = () => {
    guard.ask(onClose);
  };
  const Form = kind === 'terms' ? TermsForm : DuesForm;
  return (
    <Dialog
      open
      onOpenChange={(open) => {
        if (!open) close();
      }}
    >
      <DialogContent closeLabel={common('close')} returnFocusTo={returnFocusTo}>
        <Form
          dealer={dealer}
          company={company}
          onType={() => {
            setTyped(true);
          }}
          onClose={close}
          onSaved={onSaved}
          onMaybeSaved={onMaybeSaved}
        />
        {guard.question}
      </DialogContent>
    </Dialog>
  );
}

interface FormProps {
  dealer: DealerStandingRowDto;
  company: string;
  onType: () => void;
  onClose: () => void;
  onSaved: () => void;
  onMaybeSaved: () => void;
}

/** The credit limit and the days to pay; a field left empty is one not agreed. */
function TermsForm({ dealer, company, onType, onClose, onSaved, onMaybeSaved }: FormProps) {
  const t = useTranslations('dealerCredit.terms');
  const common = useTranslations('common');
  const { run, pending, failure } = useSetsWhatStands(setDealerTerms);
  // The terms as the form was opened, or as a refused save was told since: a box nobody typed in
  // follows them, since both are saved together.
  const [opened] = useState<DealerTermsAsRead>(() => ({
    creditLimit: dealer.creditLimit,
    creditDays: dealer.creditDays,
  }));
  const { seen, changed, otherFailure } = useAsRead(opened, failure, {
    creditLimit: {
      label: t('limit'),
      show: (limit) => (limit === null ? common('notSet') : formatRupees(limit)),
    },
    creditDays: { label: t('days'), show: (days) => days },
  });
  const { fieldError, formFailure } = useFieldFailure(otherFailure, ['creditLimit', 'creditDays']);
  const [problem, setProblem] = useState<'limit' | 'days' | undefined>();
  const commas = useSentCommas();

  function submit(e: SyntheticEvent<HTMLFormElement>) {
    e.preventDefault();
    if (pending) return;
    const data = new FormData(e.currentTarget);
    const limitText = formText(data, 'creditLimit');
    const daysText = formText(data, 'creditDays');
    commas.keep(e.currentTarget, ['creditLimit', 'creditDays']);
    const creditLimit = limitText === '' ? null : moneyFromTyped(limitText);
    if (creditLimit === undefined) {
      setProblem('limit');
      return;
    }
    const creditDays = daysText === '' ? null : creditDaysFromTyped(daysText);
    if (creditDays === undefined) {
      setProblem('days');
      return;
    }
    setProblem(undefined);
    const input = {
      entityId: dealer.entityId,
      accountId: dealer.accountId,
      creditLimit,
      creditDays,
      seen,
    };
    run(input, {
      onDone: () => {
        toast.success(t('saved'));
        onSaved();
      },
      readAgain: onMaybeSaved,
      read: () => readDealerStanding({ entityId: dealer.entityId, accountId: dealer.accountId }),
      stands: (now, saved) =>
        now.creditLimit === saved.creditLimit && now.creditDays === saved.creditDays,
    });
  }

  return (
    <form onSubmit={submit} onChange={onType} className="flex flex-col gap-4" noValidate>
      <DialogHeader>
        <DialogTitle>{t('title', { name: dealer.name })}</DialogTitle>
        <DialogDescription>{t('intro', { company })}</DialogDescription>
      </DialogHeader>
      <Field
        id="dealer-credit-limit"
        label={t('limit')}
        helper={t('limitHelper')}
        error={
          problem === 'limit'
            ? (commas.said('creditLimit') ?? t('limitInvalid'))
            : fieldError('creditLimit')
        }
      >
        <FollowingInput
          name="creditLimit"
          inputMode="decimal"
          autoComplete="off"
          maxLength={20}
          stands={seen.creditLimit ?? ''}
        />
      </Field>
      <Field
        id="dealer-credit-days"
        label={t('days')}
        helper={t('daysHelper')}
        error={
          problem === 'days'
            ? (commas.said('creditDays', true) ?? t('daysInvalid'))
            : fieldError('creditDays')
        }
      >
        <FollowingInput
          name="creditDays"
          inputMode="numeric"
          autoComplete="off"
          maxLength={5}
          stands={seen.creditDays === null ? '' : String(seen.creditDays)}
        />
      </Field>
      {changed === undefined ? null : <ChangedFacts {...changed} />}
      <FailureMessage failure={formFailure} />
      <DialogFooter>
        <Button variant="secondary" onClick={onClose}>
          {common('cancel')}
        </Button>
        <Button type="submit" pending={pending}>
          {t('submit')}
        </Button>
      </DialogFooter>
    </form>
  );
}

/** What the dealer owes on one day, and the oldest invoice of it. */
function DuesForm({ dealer, company, onType, onClose, onSaved, onMaybeSaved }: FormProps) {
  const t = useTranslations('dealerCredit.outstanding');
  const common = useTranslations('common');
  const { run, pending, failure } = useSetsWhatStands(recordDealerOutstanding);
  const { fieldError, formFailure } = useFieldFailure(failure, [
    'outstanding',
    'oldestUnpaidInvoiceDate',
    'oldestUnpaidInvoiceNo',
    'asOf',
  ]);
  const [problem, setProblem] = useState<
    'amount' | 'date' | 'invoiceDate' | 'invoice' | undefined
  >();
  const commas = useSentCommas();

  function submit(e: SyntheticEvent<HTMLFormElement>) {
    e.preventDefault();
    if (pending) return;
    const data = new FormData(e.currentTarget);
    const outstanding = moneyFromTyped(formText(data, 'outstanding'));
    commas.keep(e.currentTarget, ['outstanding']);
    const asOf = formText(data, 'asOf');
    const invoiceDate = formText(data, 'oldestUnpaidInvoiceDate');
    const invoice = formText(data, 'oldestUnpaidInvoiceNo');
    const wrong =
      outstanding === undefined
        ? 'amount'
        : asOf === ''
          ? 'date'
          : (invoiceDate === '') !== (invoice === '')
            ? 'invoice'
            : invoiceDate !== '' && invoiceDate > asOf
              ? 'invoiceDate'
              : undefined;
    setProblem(wrong);
    if (wrong !== undefined || outstanding === undefined) return;
    const input = {
      entityId: dealer.entityId,
      accountId: dealer.accountId,
      outstanding,
      asOf,
      oldestUnpaidInvoiceDate: invoiceDate === '' ? null : invoiceDate,
      oldestUnpaidInvoiceNo: invoice === '' ? null : invoice,
    };
    run(input, {
      onDone: () => {
        toast.success(t('saved'));
        onSaved();
      },
      readAgain: onMaybeSaved,
      read: () => readDealerStanding({ entityId: dealer.entityId, accountId: dealer.accountId }),
      stands: (now, saved) =>
        now.asOf !== null &&
        // The newest day counts; an entry for a day before it is kept, and never stood.
        (now.asOf > saved.asOf ||
          (now.asOf === saved.asOf &&
            now.outstanding === saved.outstanding &&
            now.oldestUnpaidInvoiceNo === saved.oldestUnpaidInvoiceNo &&
            now.oldestUnpaidInvoiceDate === saved.oldestUnpaidInvoiceDate)),
    });
  }

  return (
    <form onSubmit={submit} onChange={onType} className="flex flex-col gap-4" noValidate>
      <DialogHeader>
        <DialogTitle>{t('title', { name: dealer.name })}</DialogTitle>
        <DialogDescription>{t('intro', { company })}</DialogDescription>
      </DialogHeader>
      <Field
        id="dealer-outstanding-amount"
        label={t('amount')}
        error={
          problem === 'amount'
            ? (commas.said('outstanding') ?? t('amountInvalid'))
            : fieldError('outstanding')
        }
      >
        <Input name="outstanding" inputMode="decimal" autoComplete="off" maxLength={20} />
      </Field>
      <Field
        id="dealer-outstanding-as-of"
        label={t('asOf')}
        helper={t('asOfHelper')}
        error={problem === 'date' ? t('asOfInvalid') : fieldError('asOf')}
      >
        <DateInput name="asOf" />
      </Field>
      <Field
        id="dealer-outstanding-invoice"
        label={t('invoice')}
        helper={t('invoiceHelper')}
        error={problem === 'invoice' ? t('invoiceMissing') : fieldError('oldestUnpaidInvoiceNo')}
      >
        <Input name="oldestUnpaidInvoiceNo" autoComplete="off" maxLength={60} />
      </Field>
      <Field
        id="dealer-outstanding-invoice-date"
        label={t('invoiceDate')}
        helper={t('invoiceDateHelper')}
        error={
          problem === 'invoiceDate'
            ? t('invoiceDateInvalid')
            : fieldError('oldestUnpaidInvoiceDate')
        }
      >
        <DateInput name="oldestUnpaidInvoiceDate" />
      </Field>
      <FailureMessage failure={formFailure} />
      <DialogFooter>
        <Button variant="secondary" onClick={onClose}>
          {common('cancel')}
        </Button>
        <Button type="submit" pending={pending}>
          {t('submit')}
        </Button>
      </DialogFooter>
    </form>
  );
}
