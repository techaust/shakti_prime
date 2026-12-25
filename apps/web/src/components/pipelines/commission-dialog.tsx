'use client';

import type {
  CommissionRuleRowDto,
  OpenCommissionRuleAsRead,
  ReferralPartnerRowDto,
} from '@shakti/contracts';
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
import { ChangedFacts } from '@shakti/ui/changed-facts';
import { useTranslations } from 'next-intl';
import { useState, type SyntheticEvent } from 'react';
import { setCommissionRule } from '../../actions/crm-settings';
import { COMMISSION_BASES } from '../../screens/contract-values';
import { formatDate, formatRupees } from '../../screens/format';
import { FailureMessage, useFieldFailure } from '../screens/failure';
import { formText } from '../screens/form-data';
import { useAsRead } from '../screens/use-as-read';
import { useCommand } from '../screens/use-command';

const FIELDS = ['partnerId', 'basis', 'amount', 'effectiveFrom', 'lastDay'] as const;

/** The rule of a partner, or the default one, that counts until another is set. */
function openRuleOf(
  rules: readonly CommissionRuleRowDto[],
  partnerId: string | null,
): OpenCommissionRuleAsRead {
  const open = rules.find((rule) => rule.partnerId === partnerId && rule.lastDay === null);
  if (open === undefined) return { openRule: null };
  const { basis, amount, effectiveFrom } = open;
  return { openRule: { basis, amount, effectiveFrom } };
}

/**
 * A new rule from a date, to the last day it counts or until another starts. The one still going
 * counts for the last time on the day before; when a colleague set another meanwhile, the form says
 * so and saves nothing yet.
 */
export function CommissionDialog({
  coded,
  rules,
  returnFocusTo,
  onClose,
  onSaved,
}: {
  coded: readonly ReferralPartnerRowDto[];
  /** The live rules, as the page behind the form shows them. */
  rules: readonly CommissionRuleRowDto[];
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
  const [partner, setPartner] = useState('');
  // Whom the last press was for: what it was told is of that partner's rule alone.
  const [pressedFor, setPressedFor] = useState('');
  const partnerId = partner === '' ? null : partner;
  const failure =
    save.failure?.asRead !== undefined && pressedFor !== partner ? undefined : save.failure;
  const { seen, changed, otherFailure } = useAsRead(openRuleOf(rules, partnerId), failure, {
    openRule: {
      label: t('ruleGoing'),
      show: (rule) =>
        rule &&
        t('ruleGoingWords', {
          basis: basisName(rule.basis),
          amount:
            rule.basis === 'percent'
              ? t('percentValue', { value: rule.amount })
              : formatRupees(rule.amount),
          from: formatDate(rule.effectiveFrom),
        }),
    },
  });
  const { fieldError, formFailure } = useFieldFailure(otherFailure, FIELDS);
  const fromInvalid = from.text !== '' && from.iso === undefined;
  const toInvalid = to.text !== '' && to.iso === undefined;

  function submit(e: SyntheticEvent<HTMLFormElement>) {
    e.preventDefault();
    if (save.pending || fromInvalid || toInvalid) return;
    const data = new FormData(e.currentTarget);
    setPressedFor(partner);
    save.run(
      {
        partnerId,
        basis: formText(data, 'basis'),
        amount: formText(data, 'amount'),
        effectiveFrom: from.iso ?? '',
        ...(to.iso === undefined ? {} : { lastDay: to.iso }),
        seen,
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
            <Select
              name="partnerId"
              value={partner}
              onChange={(event) => {
                setPartner(event.target.value);
              }}
            >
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
          {changed === undefined ? null : <ChangedFacts {...changed} />}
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
