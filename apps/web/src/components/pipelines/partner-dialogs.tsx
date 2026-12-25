'use client';

import type { ReferralPartnerRowDto } from '@shakti/contracts';
import {
  Button,
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
  Field,
  Input,
  Select,
  toast,
  type ReturnFocusTo,
} from '@shakti/ui';
import { CheckField } from '@shakti/ui/checkbox';
import { useTranslations } from 'next-intl';
import type { SyntheticEvent } from 'react';
import { createReferralPartner, setReferralPartner } from '../../actions/crm-settings';
import { FailureMessage, useFieldFailure } from '../screens/failure';
import { formText } from '../screens/form-data';
import { useCommand } from '../screens/use-command';
import { FormFailure } from '../settings-work/form-failure';

const PARTNER_FIELDS = ['entityId', 'name', 'phone', 'businessName', 'code'] as const;

/** A referral partner made as a customer with no lead. */
export function AddPartnerDialog({
  companies,
  returnFocusTo,
  onAdded,
  onClose,
}: {
  companies: readonly { id: number; name: string }[];
  returnFocusTo: ReturnFocusTo;
  onAdded: (partner: ReferralPartnerRowDto) => void;
  onClose: () => void;
}) {
  const t = useTranslations('pipelineSettings');
  const common = useTranslations('common');
  const { run, pending, failure } = useCommand(createReferralPartner, 'add-partner');
  const { fieldError, formFailure } = useFieldFailure(failure, PARTNER_FIELDS);
  const only = companies.length === 1 ? companies[0] : undefined;

  function submit(e: SyntheticEvent<HTMLFormElement>) {
    e.preventDefault();
    if (pending) return;
    const data = new FormData(e.currentTarget);
    const businessName = formText(data, 'businessName');
    const code = formText(data, 'code');
    run(
      {
        entityId: Number(only?.id ?? formText(data, 'entityId')),
        name: formText(data, 'name'),
        phone: formText(data, 'phone'),
        ...(businessName === '' ? {} : { businessName }),
        ...(code === '' ? {} : { code }),
      },
      (added) => {
        onAdded(added);
        toast.success(t('partnerAdded', { name: added.name }));
      },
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
            <DialogTitle>{t('partnerDialogTitle')}</DialogTitle>
            <DialogDescription>{t('partnerDialogIntro')}</DialogDescription>
          </DialogHeader>
          {only === undefined ? (
            <Field id="partner-company" label={t('partnerCompany')} error={fieldError('entityId')}>
              <Select name="entityId" defaultValue={String(companies[0]?.id ?? '')}>
                {companies.map((c) => (
                  <option key={c.id} value={String(c.id)}>
                    {c.name}
                  </option>
                ))}
              </Select>
            </Field>
          ) : null}
          <Field
            id="partner-name"
            label={t('partnerName')}
            helper={t('partnerNameHelper')}
            error={fieldError('name')}
          >
            <Input name="name" required minLength={2} maxLength={120} autoComplete="off" />
          </Field>
          <Field id="partner-phone" label={t('partnerPhone')} error={fieldError('phone')}>
            <Input
              name="phone"
              type="tel"
              inputMode="tel"
              required
              maxLength={20}
              autoComplete="off"
            />
          </Field>
          <Field
            id="partner-business"
            label={t('partnerBusiness')}
            helper={t('partnerBusinessHelper')}
            error={fieldError('businessName')}
          >
            <Input name="businessName" maxLength={120} autoComplete="off" />
          </Field>
          <Field
            id="partner-code"
            label={t('partnerCode')}
            helper={t('partnerCodeHelper')}
            error={fieldError('code')}
          >
            <Input
              name="code"
              minLength={4}
              maxLength={12}
              autoComplete="off"
              autoCapitalize="characters"
              spellCheck={false}
            />
          </Field>
          <FailureMessage failure={formFailure} />
          <DialogFooter>
            <Button type="button" variant="secondary" onClick={onClose}>
              {common('cancel')}
            </Button>
            <Button type="submit" pending={pending}>
              {t('savePartner')}
            </Button>
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  );
}

/** Gives a partner its code, changes it, or stops it being accepted on new leads. */
export function CodeDialog({
  partner,
  closeLabel,
  returnFocusTo,
  onClose,
  onSaved,
}: {
  partner: ReferralPartnerRowDto;
  closeLabel: string;
  returnFocusTo: ReturnFocusTo;
  onClose: () => void;
  onSaved: (partner: ReferralPartnerRowDto) => void;
}) {
  const t = useTranslations('pipelineSettings');
  const common = useTranslations('common');
  const { run, pending, failure } = useCommand(setReferralPartner);
  const { fieldError, formFailure } = useFieldFailure(failure, ['code']);

  function submit(e: SyntheticEvent<HTMLFormElement>) {
    e.preventDefault();
    if (pending) return;
    const data = new FormData(e.currentTarget);
    run(
      {
        accountId: partner.accountId,
        opened: partner.code === null ? null : { code: partner.code, isActive: partner.isActive },
        code: formText(data, 'code'),
        isActive: data.get('isActive') === 'yes',
      },
      (saved) => {
        onSaved({ ...partner, code: saved.code, isActive: saved.isActive });
      },
    );
  }

  return (
    <Dialog
      open
      onOpenChange={(open) => {
        if (!open) onClose();
      }}
    >
      <DialogContent closeLabel={closeLabel} returnFocusTo={returnFocusTo}>
        <form onSubmit={submit} noValidate className="flex flex-col gap-5">
          <DialogHeader>
            <DialogTitle>{t('codeDialogTitle')}</DialogTitle>
            <DialogDescription>{t('codeDialogIntro', { name: partner.name })}</DialogDescription>
          </DialogHeader>
          <Field
            id={`${partner.accountId}-code`}
            label={t('codeLabel')}
            helper={t('codeHelper')}
            error={fieldError('code')}
          >
            <Input
              name="code"
              defaultValue={partner.code ?? ''}
              required
              minLength={4}
              maxLength={12}
              autoComplete="off"
              autoCapitalize="characters"
              spellCheck={false}
            />
          </Field>
          <CheckField
            name="isActive"
            value="yes"
            defaultChecked={partner.code === null || partner.isActive}
            label={t('codeActive')}
          />
          <FormFailure
            failure={formFailure}
            setting="partner"
            fieldName={(field) => t(`codeField.${field as 'code' | 'codeActive'}`)}
          />
          <DialogFooter>
            <Button type="button" variant="secondary" onClick={onClose}>
              {common('cancel')}
            </Button>
            <Button type="submit" pending={pending}>
              {t('saveCode')}
            </Button>
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  );
}
