'use client';

import type { CommissionRuleRowDto, ReferralPartnerRowDto } from '@shakti/contracts';
import {
  Button,
  DateInput,
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
  EmptyState,
  Field,
  Input,
  Select,
  toast,
  useFocusTargets,
  type ReturnFocusTo,
} from '@shakti/ui';
import { AddIcon } from '@shakti/ui/icons';
import { PlainTable } from '@shakti/ui/plain-table';
import { useTranslations } from 'next-intl';
import { useRouter } from 'next/navigation';
import { useState, type ReactNode, type SyntheticEvent } from 'react';
import { setCommissionRule } from '../../actions/crm-settings';
import { COMMISSION_BASES } from '../../screens/contract-values';
import { formatDate, formatRupees } from '../../screens/format';
import { FailureMessage, useFieldFailure } from '../screens/failure';
import { formText } from '../screens/form-data';
import { useCommand } from '../screens/use-command';
import { Page } from '../shell/page';

const ADD = 'add';
const FIELDS = ['partnerId', 'basis', 'amount', 'effectiveFrom', 'effectiveTo'] as const;

/**
 * What a referral partner earns (workshop CRM-5): the live rules, the default's and each partner's,
 * and a new one from a date (`crm.commission_rule.set`), which every company shares.
 */
export function CommissionScreen({
  rules,
  coded,
  note,
  tabs,
}: {
  rules: readonly CommissionRuleRowDto[];
  /** Every partner with a code, one of whom a rule may be for. */
  coded: readonly ReferralPartnerRowDto[];
  /** Why no rule can be added from here; undefined when one can. */
  note: ReactNode;
  tabs: ReactNode;
}) {
  const t = useTranslations('pipelineSettings');
  const basisName = useTranslations('pipelineSettings.basis');
  const router = useRouter();
  const [adding, setAdding] = useState(false);
  const buttons = useFocusTargets<string>();
  const addButton =
    note === undefined ? (
      <Button
        ref={buttons.ref(ADD)}
        onClick={() => {
          setAdding(true);
        }}
      >
        <AddIcon aria-hidden />
        {t('addCommissionRule')}
      </Button>
    ) : null;

  return (
    <Page
      title={t('referrals')}
      description={t('commissionIntro')}
      width="detail"
      primary={rules.length > 0 ? addButton : null}
      tabs={tabs}
    >
      {note}
      {rules.length === 0 ? (
        <EmptyState
          title={t('commissionNone')}
          message={t('commissionEmpty')}
          action={addButton}
        />
      ) : (
        <PlainTable<CommissionRuleRowDto>
          caption={t('commission')}
          rows={rules}
          rowKey={(r) => r.id}
          columns={[
            {
              id: 'partner',
              header: t('rulePartner'),
              primary: true,
              cell: (r) => (
                <span className="font-medium">
                  {r.partnerId === null
                    ? t('defaultPartner')
                    : (r.partnerName ?? t('partnerHidden'))}
                </span>
              ),
            },
            { id: 'basis', header: t('ruleBasis'), cell: (r) => basisName(r.basis) },
            {
              id: 'amount',
              header: t('ruleAmount'),
              align: 'end',
              numeric: true,
              cell: (r) =>
                r.basis === 'percent'
                  ? t('percentValue', { value: r.amount })
                  : formatRupees(r.amount),
            },
            {
              id: 'dates',
              header: t('ruleDates'),
              cell: (r) => (
                <span className="text-text-muted">
                  {r.effectiveTo === null
                    ? t('datesFrom', { from: formatDate(r.effectiveFrom) })
                    : t('datesBetween', {
                        from: formatDate(r.effectiveFrom),
                        to: formatDate(r.effectiveTo),
                      })}
                </span>
              ),
            },
          ]}
        />
      )}
      {adding ? (
        <CommissionDialog
          coded={coded}
          returnFocusTo={() => [buttons.get(ADD)]}
          onClose={() => {
            setAdding(false);
          }}
          onSaved={() => {
            setAdding(false);
            toast.success(t('commissionSaved'));
            router.refresh();
          }}
        />
      ) : null}
    </Page>
  );
}

/** A new rule from a date, which ends the one before it on that date. */
function CommissionDialog({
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
        ...(to.iso === undefined ? {} : { effectiveTo: to.iso }),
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
              error={toInvalid ? t('dateInvalid') : fieldError('effectiveTo')}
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
