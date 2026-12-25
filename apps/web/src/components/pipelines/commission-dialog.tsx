'use client';

import type { ReferralPartnerRowDto } from '@shakti/contracts';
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
  Select,
  type ReturnFocusTo,
} from '@shakti/ui';
import { useTranslations } from 'next-intl';
import { useState, type SyntheticEvent } from 'react';
import { setCommissionRule } from '../../actions/crm-settings';
import { COMMISSION_BASES } from '../../screens/contract-values';
import { FailureMessage, useFieldFailure } from '../screens/failure';
import { formText } from '../screens/form-data';
import { useCommand } from '../screens/use-command';

const FIELDS = ['partnerId', 'basis', 'amount', 'effectiveFrom', 'lastDay'] as const;

/**
 * A new rule from a date, to the last day it counts or until another starts. The one still going
 * counts for the last time on the day before.
 */
export function CommissionDialog({
  coded,
  returnFocusTo,
  onClose,
  onSaved,
}: {
  coded: readonly ReferralPartnerRowDto[];
  returnFocusTo: ReturnFocusTo;
  onClose: () => void;
  onSaved: () => void;
}) {
  const t = useTranslations('pipelineSettings');
  const basisName = useTranslations('pipelineSettings.basis');
  const common = useTranslations('common');
  const [from, setFrom] = useState<{ iso: string | undefined; text: string }>({
    iso: undefined,
    text: '',
  });
  const [to, setTo] = useState<{ iso: string | undefined; text: string }>({
    iso: undefined,
    text: '',
  });
  const save = useCommand(setCommissionRule);
  const { fieldError, formFailure } = useFieldFailure(save.failure, FIELDS);
  const fromInvalid = from.text !== '' && from.iso === undefined;
  const toInvalid = to.text !== '' && to.iso === undefined;

  function submit(e: SyntheticEvent<HTMLFormElement>) {
    e.preventDefault();
    if (save.pending || fromInvalid || toInvalid) return;
    const data = new FormData(e.currentTarget);
    const partnerId = formText(data, 'partnerId');
    save.run(
      {
        partnerId: partnerId === '' ? null : partnerId,
        basis: formText(data, 'basis'),
        amount: formText(data, 'amount'),
        effectiveFrom: from.iso ?? '',
        ...(to.iso === undefined ? {} : { lastDay: to.iso }),
      },
      onSaved,
    );
  }

  return (
    <Dialog
      open
      onOpenChange={(open) => {
        if (!open) onClose();
      }}
    >
      <DialogContent closeLabel={common('close')} returnFocusTo={returnFocusTo}>
        <form onSubmit={submit} noValidate className="flex flex-col gap-5">
          <DialogHeader>
            <DialogTitle>{t('commissionDialogTitle')}</DialogTitle>
            <DialogDescription>{t('commissionDialogIntro')}</DialogDescription>
          </DialogHeader>
          <Field id="commission-partner" label={t('rulePartner')} error={fieldError('partnerId')}>
            <Select name="partnerId" defaultValue="">
              <option value="">{t('defaultPartner')}</option>
              {coded.map((p) => (
                <option key={p.accountId} value={p.accountId}>
                  {p.name}
                </option>
              ))}
            </Select>
          </Field>
          <div className="grid items-start gap-4 sm:grid-cols-2">
            <Field id="commission-basis" label={t('ruleBasis')} error={fieldError('basis')}>
              <Select name="basis" defaultValue="fixed">
                {COMMISSION_BASES.map((b) => (
                  <option key={b} value={b}>
                    {basisName(b)}
                  </option>
                ))}
              </Select>
            </Field>
            <Field
              id="commission-amount"
              label={t('ruleAmount')}
              helper={t('ruleAmountHelper')}
              error={fieldError('amount')}
            >
              <Input name="amount" inputMode="decimal" autoComplete="off" maxLength={15} required />
            </Field>
            <Field
              id="commission-from"
              label={t('ruleFrom')}
              helper={t('dateHelper')}
              error={fromInvalid ? t('dateInvalid') : fieldError('effectiveFrom')}
            >
              <DateInput
                onValueChange={(iso, text) => {
                  setFrom({ iso, text });
                }}
                required
              />
            </Field>
            <Field
              id="commission-to"
              label={t('ruleUntil')}
              helper={t('ruleUntilHelper')}
              error={toInvalid ? t('dateInvalid') : fieldError('lastDay')}
            >
              <DateInput
                onValueChange={(iso, text) => {
                  setTo({ iso, text });
                }}
              />
            </Field>
          </div>
          <FailureMessage failure={formFailure} />
          <DialogFooter>
            <Button variant="secondary" onClick={onClose}>
              {common('cancel')}
            </Button>
            <Button type="submit" pending={save.pending}>
              {t('saveCommissionRule')}
            </Button>
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  );
}
