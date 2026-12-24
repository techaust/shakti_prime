'use client';

import type { CustomerSiteDto, WarrantyClaimChangedDto } from '@shakti/contracts';
import { Field, Select, Textarea, toast, type ReturnFocusTo } from '@shakti/ui';
import { useTranslations } from 'next-intl';
import { useState } from 'react';
import { raiseWarrantyClaim } from '../../actions/warranty';
import { FormDialog } from '../dispatch/dispatch-actions';
import { useFieldFailure } from '../screens/failure';
import { formText } from '../screens/form-data';
import { useCommand } from '../screens/use-command';

/** Who or what a claim is started on: a customer, with the site when they have one, or a serial. */
export type RaiseClaimOn =
  | { kind: 'customer'; accountId: string; sites: readonly CustomerSiteDto[] }
  | { kind: 'serial'; serialId: string; serialNo: string };

/**
 * Start a claim from Account 360 on the customer, or from a serial's page on that serial, whose
 * customer and site the claim takes and whose warranty is judged at once.
 */
export function RaiseClaimDialog({
  entityId,
  on,
  returnFocusTo,
  onClose,
  onSaved,
}: {
  entityId: number;
  on: RaiseClaimOn;
  returnFocusTo: ReturnFocusTo;
  onClose: () => void;
  onSaved: (claim: WarrantyClaimChangedDto) => void;
}) {
  const t = useTranslations('warranty.begin');
  const { run, pending, failure } = useCommand(raiseWarrantyClaim);
  const { fieldError, formFailure } = useFieldFailure(failure, ['reportedFault', 'siteId']);
  const [short, setShort] = useState(false);
  return (
    <FormDialog
      id="claim-raise"
      title={t('title')}
      intro={
        on.kind === 'serial' ? t('serialNote', { serial: on.serialNo }) : t('customerNote')
      }
      confirm={t('submit')}
      pending={pending}
      failure={formFailure}
      returnFocusTo={returnFocusTo}
      onClose={onClose}
      onSubmit={(data) => {
        if (pending) return;
        const reportedFault = formText(data, 'reportedFault');
        setShort(reportedFault.length < 3);
        if (reportedFault.length < 3) return;
        const site = formText(data, 'siteId');
        run(
          on.kind === 'customer'
            ? {
                entityId,
                accountId: on.accountId,
                siteId: site === '' ? null : site,
                reportedFault,
              }
            : { entityId, serialId: on.serialId, reportedFault },
          (claim) => {
            toast.success(t('started', { claim: claim.claimNo }));
            onSaved(claim);
          },
        );
      }}
    >
      {on.kind === 'customer' && on.sites.length > 0 ? (
        <Field id="claim-site" label={t('site')} error={fieldError('siteId')}>
          <Select name="siteId" defaultValue={on.sites.length === 1 ? on.sites[0]?.id : ''}>
            <option value="">{t('noSite')}</option>
            {on.sites.map((site) => (
              <option key={site.id} value={site.id}>
                {site.village ?? t('siteWithoutVillage')}
              </option>
            ))}
          </Select>
        </Field>
      ) : null}
      <Field
        id="claim-fault"
        label={t('fault')}
        helper={t('faultNote')}
        error={short ? t('faultMissing') : fieldError('reportedFault')}
      >
        <Textarea name="reportedFault" rows={4} maxLength={1000} />
      </Field>
    </FormDialog>
  );
}
