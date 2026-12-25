'use client';

import type { BankDetails, BankSeen, EntityBankDetailsDto, EntityDto } from '@shakti/contracts';
import { Field, Input, type ReturnFocusTo } from '@shakti/ui';
import { ChangedFacts } from '@shakti/ui/changed-facts';
import { useTranslations } from 'next-intl';
import { useCallback, useEffect, useState } from 'react';
import { readCompanyBankDetails, updateEntity } from '../../actions/org';
import { BANK_FIELDS, bankDetailsFrom, type BankField } from '../../screens/companies';
import { FailureMessage } from '../screens/failure';
import { formText } from '../screens/form-data';
import { useAsRead } from '../screens/use-as-read';
import { useCommand, useQuery } from '../screens/use-command';
import { useEveryFieldFailure } from './every-field-failure';
import { FormDialog } from './form-dialog';

/** The boxes of the form, by the part of the account each holds. */
const BOXES: Record<BankField, string> = {
  bankName: 'bank-name',
  accountNumber: 'bank-account',
  ifsc: 'bank-ifsc',
  branch: 'bank-branch',
};

const NOTHING_SHOWN: BankSeen = { bankName: null, accountNumber: null, ifsc: null, branch: null };

/**
 * Settings › Companies: the dialog where an Executive records a company's bank account, loaded on
 * demand by the company's page. The account is read in clear only here, for the Executive
 * changing it, and is stored sealed (docs/07-security.md §5). An account that somebody else changed
 * meanwhile is not saved over: the form says which parts changed and who did it, and opened again
 * it takes the newer ones and keeps what was typed (AGENTS.md §5).
 */
export function BankDialog({
  company,
  returnFocusTo,
  onSaved,
  onClose,
}: {
  company: EntityDto;
  returnFocusTo: ReturnFocusTo;
  onSaved: (company: EntityDto) => void;
  onClose: () => void;
}) {
  const t = useTranslations('companies');
  const { load, failure: readFailure } = useQuery<EntityBankDetailsDto>();
  const [shown, setShown] = useState<EntityBankDetailsDto | undefined>();
  /** After the account was read again: what is recorded now, for a box that keeps what was typed. */
  const [recorded, setRecorded] = useState<Partial<BankDetails>>({});
  const { run, pending, failure } = useCommand(updateEntity);
  const read = useCallback(
    (onRead: (data: EntityBankDetailsDto) => void) => {
      load(() => readCompanyBankDetails({ entityId: company.id }), onRead);
    },
    [company.id, load],
  );
  useEffect(() => {
    read(setShown);
  }, [read]);

  // A part of the account is only named: a refusal has no figure of it, and the Executive reads
  // what it is now in the form, opened again.
  const { seen, changed, otherFailure } = useAsRead<BankSeen>(
    shown?.seen ?? NOTHING_SHOWN,
    failure,
    {
      bankName: { label: t('bankName') },
      accountNumber: { label: t('accountNumber') },
      ifsc: { label: t('ifsc') },
      branch: { label: t('branch') },
    },
    openAgain,
  );
  const failures = useEveryFieldFailure(
    otherFailure,
    BANK_FIELDS.map((field) => `bankDetails.${field}`),
  );
  const fieldError = (field: BankField) => failures.fieldError(`bankDetails.${field}`);

  /** Reads the account again: a box nobody changed takes the newer value, a typed one keeps its own. */
  function openAgain() {
    read((now) => {
      const was = shown?.bankDetails;
      const newer: Partial<BankDetails> = {};
      let first: HTMLInputElement | undefined;
      for (const field of BANK_FIELDS) {
        const box = document.getElementById(BOXES[field]);
        const value = now.bankDetails?.[field] ?? '';
        const before = was?.[field] ?? '';
        if (!(box instanceof HTMLInputElement)) continue;
        if (value !== before) first ??= box;
        if (box.value === before) box.value = value;
        // Told until it is saved, also when the account is read a third time.
        else if ((value !== before || field in recorded) && ![box.value, ''].includes(value)) {
          newer[field] = value;
        }
      }
      setShown(now);
      setRecorded(newer);
      first?.focus();
    });
  }

  function submit(data: FormData) {
    if (shown === undefined) return;
    const typed = Object.fromEntries(BANK_FIELDS.map((f) => [f, formText(data, f)]));
    const bankDetails = bankDetailsFrom(typed);
    const { bankDetails: current } = shown;
    // Nothing changed: close without writing an empty change to the Activity log.
    if (current !== null && BANK_FIELDS.every((field) => bankDetails[field] === current[field])) {
      onClose();
      return;
    }
    run({ entityId: company.id, bankDetails, seen }, onSaved);
  }

  /** What goes under a box: how it is written, and what is recorded now where that is another. */
  const helper = (field: BankField, words: string) =>
    recorded[field] === undefined ? words : `${words}. ${t('bankNow', { value: recorded[field] })}`;

  return (
    <FormDialog
      title={t('bankTitle', { name: company.legalName })}
      intro={t('bankIntro')}
      submitLabel={t('saveBank')}
      pending={pending}
      failure={failures.formFailure ?? (shown === undefined ? undefined : readFailure)}
      returnFocusTo={returnFocusTo}
      onSubmit={submit}
      onClose={onClose}
      canSubmit={shown !== undefined}
    >
      {shown !== undefined ? (
        <>
          <Field
            id={BOXES.bankName}
            label={t('bankName')}
            helper={helper('bankName', t('bankNameHelper'))}
            error={fieldError('bankName')}
          >
            <Input
              name="bankName"
              defaultValue={shown.bankDetails?.bankName ?? ''}
              required
              minLength={2}
              maxLength={80}
              autoComplete="off"
            />
          </Field>
          <Field
            id={BOXES.accountNumber}
            label={t('accountNumber')}
            helper={helper('accountNumber', t('accountNumberHelper'))}
            error={fieldError('accountNumber')}
          >
            <Input
              name="accountNumber"
              defaultValue={shown.bankDetails?.accountNumber ?? ''}
              required
              inputMode="numeric"
              maxLength={24}
              autoComplete="off"
              spellCheck={false}
            />
          </Field>
          <Field
            id={BOXES.ifsc}
            label={t('ifsc')}
            helper={helper('ifsc', t('ifscHelper'))}
            error={fieldError('ifsc')}
          >
            <Input
              name="ifsc"
              defaultValue={shown.bankDetails?.ifsc ?? ''}
              required
              maxLength={11}
              autoComplete="off"
              autoCapitalize="characters"
              spellCheck={false}
            />
          </Field>
          <Field
            id={BOXES.branch}
            label={t('branch')}
            helper={helper('branch', t('branchHelper'))}
            error={fieldError('branch')}
          >
            <Input
              name="branch"
              defaultValue={shown.bankDetails?.branch ?? ''}
              required
              minLength={2}
              maxLength={80}
              autoComplete="off"
            />
          </Field>
          {changed === undefined ? null : <ChangedFacts {...changed} />}
        </>
      ) : readFailure === undefined ? (
        <p className="text-text-muted" role="status">
          {t('bankLoading')}
        </p>
      ) : (
        <FailureMessage failure={readFailure} />
      )}
    </FormDialog>
  );
}
