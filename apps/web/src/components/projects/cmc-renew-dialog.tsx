'use client';

import type { CmcRenewedDto } from '@shakti/contracts';
import {
  Button,
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
  Field,
  Select,
} from '@shakti/ui';
import { useTranslations } from 'next-intl';
import type { SyntheticEvent } from 'react';
import { renewCmc } from '../../actions/project-handover';
import { CMC_RENEW_YEARS_MAX, CMC_RENEW_YEARS_MIN } from '../../screens/contract-values';
import { formatDate } from '../../screens/format';
import { FailureMessage } from '../screens/failure';
import { formText } from '../screens/form-data';
import { useCommand } from '../screens/use-command';

const YEARS = Array.from(
  { length: CMC_RENEW_YEARS_MAX - CMC_RENEW_YEARS_MIN + 1 },
  (_, i) => CMC_RENEW_YEARS_MIN + i,
);

/**
 * Renew a CMC term that is due or has expired (`projects.cmc.renew`), for 1 to 5 years: the next
 * term starts the day after this one ends when it is due, or on the renewal day once it has
 * expired. No price is recorded; a CMC's value is agreed with the customer as a sale.
 */
export function CmcRenewDialog({
  entityId,
  cmcId,
  projectNo,
  endsOn,
  expired,
  onClose,
  onDone,
}: {
  entityId: number;
  cmcId: string;
  projectNo: string;
  endsOn: string;
  expired: boolean;
  onClose: () => void;
  onDone: (renewed: CmcRenewedDto) => void;
}) {
  const t = useTranslations('projects.cmc.renew');
  const common = useTranslations('common');
  const { run, pending, failure } = useCommand(renewCmc);

  function submit(e: SyntheticEvent<HTMLFormElement>) {
    e.preventDefault();
    if (pending) return;
    const years = Number(formText(new FormData(e.currentTarget), 'years'));
    run({ entityId, cmcId, years }, onDone);
  }

  return (
    <Dialog
      open
      onOpenChange={(open) => {
        if (!open) onClose();
      }}
    >
      <DialogContent closeLabel={common('close')}>
        <form onSubmit={submit} className="flex flex-col gap-4" noValidate>
          <DialogHeader>
            <DialogTitle>{t('title', { projectNo })}</DialogTitle>
            <DialogDescription>
              {expired
                ? t('introExpired', { date: formatDate(endsOn) })
                : t('introDue', { date: formatDate(endsOn) })}
            </DialogDescription>
          </DialogHeader>
          <Field id="cmc-renew-years" label={t('years')} helper={t('yearsHelper')}>
            <Select name="years" defaultValue="1">
              {YEARS.map((n) => (
                <option key={n} value={String(n)}>
                  {t('yearsOption', { count: n })}
                </option>
              ))}
            </Select>
          </Field>
          <FailureMessage failure={failure} />
          <DialogFooter>
            <Button variant="secondary" onClick={onClose}>
              {t('keep')}
            </Button>
            <Button type="submit" pending={pending}>
              {t('submit')}
            </Button>
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  );
}
