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
  toast,
  type ReturnFocusTo,
} from '@shakti/ui';
import { useTranslations } from 'next-intl';
import { useId, type SyntheticEvent } from 'react';
import { readTallyCompanyAgain } from '../../actions/tally-read-again';
import { FailureMessage, useFieldFailure } from '../screens/failure';
import { formText } from '../screens/form-data';
import { useCommand } from '../screens/use-command';

/**
 * G5 Tally restored from a backup (docs/runs/phase5/g5-phase5-exit.md, question a; INCIDENTS §40):
 * the confirmation that reads one linked Tally company again from its first record, saying what
 * happens and asking why. An Executive's (`admin.integrations.write` at every company); the
 * command refuses everyone else. Fetched when the row's More first asks for it.
 */
export function ReadAgainDialog({
  connectorId,
  entityId,
  tallyCompany,
  returnFocusTo,
  onClose,
}: {
  connectorId: string;
  entityId: number;
  tallyCompany: string;
  returnFocusTo?: ReturnFocusTo;
  onClose: () => void;
}) {
  const t = useTranslations('tallyConnectors.readAgain');
  const common = useTranslations('common');
  const id = useId();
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
      onClose();
      toast.success(t('done', { tally: tallyCompany }));
    });
  }

  return (
    <Dialog
      open
      onOpenChange={(open) => {
        if (!open) onClose();
      }}
    >
      <DialogContent
        closeLabel={common('close')}
        {...(returnFocusTo === undefined ? {} : { returnFocusTo })}
      >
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
            <Button variant="secondary" onClick={onClose}>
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
