'use client';

import {
  Button,
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
  DialogTrigger,
  Field,
  Input,
  toast,
} from '@shakti/ui';
import { useTranslations } from 'next-intl';
import { useId, useState, type SyntheticEvent } from 'react';
import { readTallyCompanyAgain } from '../../actions/tally-read-again';
import { FailureMessage, useFieldFailure } from '../screens/failure';
import { formText } from '../screens/form-data';
import { useCommand } from '../screens/use-command';

/**
 * G5 Tally restored from a backup (docs/runs/phase5/g5-phase5-exit.md, question a; INCIDENTS §25):
 * the button beside one linked Tally company that reads it again from its first record, after a
 * confirmation that says what happens and asks why. An Executive's (`admin.integrations.write` at
 * every company); the command refuses everyone else.
 */
export function ReadAgainDialog({
  connectorId,
  entityId,
  tallyCompany,
  companyName,
}: {
  connectorId: string;
  entityId: number;
  tallyCompany: string;
  companyName: string;
}) {
  const t = useTranslations('tallyConnectors.readAgain');
  const common = useTranslations('common');
  const id = useId();
  const [open, setOpen] = useState(false);
  const { run, pending, failure } = useCommand(
    readTallyCompanyAgain,
    `tally:read-again:${connectorId}:${String(entityId)}:${tallyCompany}`,
  );
  const { fieldError, formFailure } = useFieldFailure(failure, ['reason']);

  function submit(e: SyntheticEvent<HTMLFormElement>) {
    e.preventDefault();
    if (pending) return;
    const reason = formText(new FormData(e.currentTarget), 'reason');
    run({ connectorId, entityId, tallyCompany, reason }, () => {
      setOpen(false);
      toast.success(t('done', { tally: tallyCompany }));
    });
  }

  return (
    <Dialog open={open} onOpenChange={setOpen}>
      <DialogTrigger asChild>
        <Button
          variant="ghost"
          size="sm"
          aria-label={t('openLabel', { tally: tallyCompany, company: companyName })}
        >
          {t('open')}
        </Button>
      </DialogTrigger>
      <DialogContent closeLabel={common('close')}>
        <form onSubmit={submit} className="flex flex-col gap-4" noValidate>
          <DialogHeader>
            <DialogTitle>{t('title', { tally: tallyCompany })}</DialogTitle>
            <DialogDescription>{t('intro')}</DialogDescription>
          </DialogHeader>
          <Field
            id={`${id}-reason`}
            label={t('reason')}
            helper={t('reasonHelper')}
            error={fieldError('reason')}
          >
            <Input name="reason" required minLength={3} maxLength={300} autoComplete="off" />
          </Field>
          <FailureMessage failure={formFailure} />
          <DialogFooter>
            <Button
              variant="secondary"
              onClick={() => {
                setOpen(false);
              }}
            >
              {common('cancel')}
            </Button>
            <Button type="submit" variant="danger" pending={pending}>
              {t('submit')}
            </Button>
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  );
}
