'use client';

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
} from '@shakti/ui';
import { useTranslations } from 'next-intl';
import { useRouter } from 'next/navigation';
import { useId, type SyntheticEvent } from 'react';
import { mapTallyCompany } from '../../actions/tally';
import type { AskedBy } from '../integrations/ask';
import { FailureMessage, useFieldFailure } from '../screens/failure';
import { formText } from '../screens/form-data';
import { useCommand } from '../screens/use-command';
import type { LinkChoices } from './tally-asks';

/** Links a Tally company to one of ours, on the computer that reads it. */
export function LinkCompanyDialog({
  computers,
  companies,
  onOpenChange,
  returnFocusTo,
}: AskedBy & LinkChoices) {
  const t = useTranslations('tallyConnectors');
  const common = useTranslations('common');
  const router = useRouter();
  const id = useId();
  const { run, pending, failure } = useCommand(mapTallyCompany, 'tally:map');
  const { fieldError, formFailure } = useFieldFailure(failure, ['tallyCompany']);

  function submit(e: SyntheticEvent<HTMLFormElement>) {
    e.preventDefault();
    if (pending) return;
    const data = new FormData(e.currentTarget);
    run(
      {
        connectorId: formText(data, 'connectorId'),
        tallyCompany: formText(data, 'tallyCompany'),
        entityId: Number(formText(data, 'entityId')),
      },
      () => {
        onOpenChange(false);
        toast.success(t('linked'));
        router.refresh();
      },
    );
  }

  return (
    <Dialog open onOpenChange={onOpenChange}>
      <DialogContent
        closeLabel={common('close')}
        {...(returnFocusTo === undefined ? {} : { returnFocusTo })}
      >
        <form onSubmit={submit} className="flex flex-col gap-4" noValidate>
          <DialogHeader>
            <DialogTitle>{t('linkOpen')}</DialogTitle>
            <DialogDescription>{t('linkIntro')}</DialogDescription>
          </DialogHeader>
          <Field id={`${id}-computer`} label={t('computer')}>
            <Select name="connectorId" defaultValue={computers[0]?.id}>
              {computers.map((c) => (
                <option key={c.id} value={c.id}>
                  {c.name}
                </option>
              ))}
            </Select>
          </Field>
          <Field id={`${id}-company`} label={t('company')}>
            <Select name="entityId" defaultValue={String(companies[0]?.id ?? '')}>
              {companies.map((c) => (
                <option key={c.id} value={c.id}>
                  {c.name}
                </option>
              ))}
            </Select>
          </Field>
          <Field
            id={`${id}-tally`}
            label={t('tallyCompany')}
            helper={t('tallyCompanyHelper')}
            error={fieldError('tallyCompany')}
          >
            <Input name="tallyCompany" required maxLength={120} autoComplete="off" />
          </Field>
          <FailureMessage failure={formFailure} />
          <DialogFooter>
            <Button
              variant="secondary"
              onClick={() => {
                onOpenChange(false);
              }}
            >
              {common('cancel')}
            </Button>
            <Button type="submit" pending={pending}>
              {t('link')}
            </Button>
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  );
}
