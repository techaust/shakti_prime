'use client';

import type { EntityDto } from '@shakti/contracts';
import { Button, Field, Input, toast } from '@shakti/ui';
import { useTranslations } from 'next-intl';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { useEffect, type SyntheticEvent } from 'react';
import { updateEntity } from '../../actions/org';
import { formatCompanyPhone } from '../../print/company-phone';
import {
  COMPANY_FIELDS,
  companyChanges,
  firstBoxOf,
  type CompanyField,
  type DetailsStart,
} from '../../screens/companies';
import { FailureMessage } from '../screens/failure';
import { formText } from '../screens/form-data';
import { useCommand } from '../screens/use-command';
import { useLeaveGuard } from '../screens/use-leave-guard';
import { FormPage } from '../shell/form-page';
import { useEveryFieldFailure } from './every-field-failure';
import { useFormChanges } from './form-changes';

const FORM = 'company-details';

/** Settings › Companies, one company, its details as a form saved as a whole. */
export function CompanyDetailsForm({
  company,
  start,
}: {
  company: EntityDto;
  /** Which part it opens at: what a person came to add. */
  start: DetailsStart;
}) {
  const t = useTranslations('companies');
  const common = useTranslations('common');
  const router = useRouter();
  const page = `/settings/companies/${String(company.id)}` as const;
  const { run, pending, failure } = useCommand(updateEntity);
  // The refusal that names the company which has the GSTIN is said with its name.
  const { fieldError, formFailure } = useEveryFieldFailure(
    failure?.error === 'gstin_taken' && failure.name !== undefined
      ? { ...failure, sentence: t('gstinTaken', { name: failure.name }) }
      : failure,
    COMPANY_FIELDS,
  );
  const { changes, ref, onInput } = useFormChanges();
  const guard = useLeaveGuard(changes > 0);

  useEffect(() => {
    if (start !== 'details') document.getElementById(`company-${firstBoxOf(start)}`)?.focus();
  }, [start]);

  function submit(e: SyntheticEvent<HTMLFormElement>) {
    e.preventDefault();
    if (pending) return;
    const data = new FormData(e.currentTarget);
    const typed = Object.fromEntries(COMPANY_FIELDS.map((f) => [f, formText(data, f)])) as Record<
      CompanyField,
      string
    >;
    const changed = companyChanges(company, typed);
    // Nothing changed: back to the page without writing an empty change to the Activity log.
    if (Object.keys(changed).length === 0) {
      router.push(page);
      return;
    }
    run({ entityId: company.id, ...changed }, (saved) => {
      toast.success(t('done', { name: saved.legalName }));
      router.push(page);
    });
  }

  return (
    <FormPage
      title={t('editTitle', { name: company.legalName })}
      description={t('editIntro')}
      back={{ href: page, label: company.legalName }}
      changes={changes}
      save={
        <Button type="submit" form={FORM} pending={pending}>
          {t('saveDetails')}
        </Button>
      }
      cancel={
        <Button variant="secondary" asChild>
          <Link href={page}>{common('cancel')}</Link>
        </Button>
      }
    >
      <form
        id={FORM}
        onSubmit={submit}
        className="flex flex-col gap-5"
        noValidate
        ref={ref}
        onInput={onInput}
      >
        <Field
          id="company-brandName"
          label={t('brandName')}
          helper={t('brandNameHelper')}
          error={fieldError('brandName')}
        >
          <Input
            name="brandName"
            defaultValue={company.brandName}
            required
            minLength={2}
            maxLength={80}
            autoComplete="off"
          />
        </Field>
        <Field
          id="company-upiId"
          label={t('upiId')}
          helper={t('upiHelper')}
          error={fieldError('upiId')}
        >
          <Input
            name="upiId"
            defaultValue={company.upiId ?? ''}
            maxLength={320}
            autoComplete="off"
            spellCheck={false}
          />
        </Field>
        <Field
          id="company-gstin"
          label={t('gstin')}
          helper={t('gstinHelper')}
          error={fieldError('gstin')}
        >
          <Input
            name="gstin"
            defaultValue={company.gstin ?? ''}
            maxLength={20}
            autoComplete="off"
            autoCapitalize="characters"
            spellCheck={false}
          />
        </Field>
        <Field
          id="company-stateCode"
          label={t('stateCode')}
          helper={t('stateCodeHelper')}
          error={fieldError('stateCode')}
        >
          <Input
            name="stateCode"
            defaultValue={company.stateCode}
            required
            inputMode="numeric"
            maxLength={2}
            autoComplete="off"
          />
        </Field>
        <fieldset className="flex flex-col gap-4">
          <legend className="text-h3 mb-2">{t('addressHeading')}</legend>
          <Field
            id="company-addressLine1"
            label={t('addressLine1')}
            helper={t('addressLine1Helper')}
            error={fieldError('addressLine1')}
          >
            <Input
              name="addressLine1"
              defaultValue={company.addressLine1 ?? ''}
              maxLength={120}
              autoComplete="address-line1"
            />
          </Field>
          <Field
            id="company-addressLine2"
            label={t('addressLine2')}
            helper={t('addressLine2Helper')}
            error={fieldError('addressLine2')}
          >
            <Input
              name="addressLine2"
              defaultValue={company.addressLine2 ?? ''}
              maxLength={120}
              autoComplete="address-line2"
            />
          </Field>
          <Field id="company-city" label={t('city')} error={fieldError('city')}>
            <Input
              name="city"
              defaultValue={company.city ?? ''}
              maxLength={60}
              autoComplete="address-level2"
            />
          </Field>
          <Field
            id="company-pin"
            label={t('pin')}
            helper={t('pinHelper')}
            error={fieldError('pin')}
          >
            <Input
              name="pin"
              defaultValue={company.pin ?? ''}
              inputMode="numeric"
              maxLength={6}
              autoComplete="postal-code"
            />
          </Field>
        </fieldset>
        <fieldset className="flex flex-col gap-4" aria-describedby="company-contact-intro">
          <legend className="text-h3 mb-2">{t('contactHeading')}</legend>
          <p id="company-contact-intro" className="text-text-muted text-body">
            {t('contactIntro')}
          </p>
          <Field
            id="company-phone"
            label={t('phone')}
            helper={t('phoneHelper')}
            error={fieldError('phone')}
          >
            <Input
              name="phone"
              type="tel"
              inputMode="tel"
              defaultValue={company.phone === null ? '' : formatCompanyPhone(company.phone)}
              maxLength={20}
              autoComplete="off"
            />
          </Field>
          <Field id="company-email" label={t('email')} error={fieldError('email')}>
            <Input
              name="email"
              type="email"
              defaultValue={company.email ?? ''}
              maxLength={254}
              autoComplete="off"
              spellCheck={false}
            />
          </Field>
          <Field
            id="company-website"
            label={t('website')}
            helper={t('websiteHelper')}
            error={fieldError('website')}
          >
            <Input
              name="website"
              inputMode="url"
              defaultValue={company.website ?? ''}
              maxLength={130}
              autoComplete="off"
              autoCapitalize="none"
              spellCheck={false}
            />
          </Field>
        </fieldset>
        <FailureMessage failure={formFailure} />
      </form>
      {guard.question}
    </FormPage>
  );
}
