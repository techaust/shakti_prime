'use client';

import type { LenderDto } from '@shakti/contracts';
import { Field, Input, type ReturnFocusTo } from '@shakti/ui';
import { CheckField } from '@shakti/ui/checkbox';
import { useTranslations } from 'next-intl';
import { useState } from 'react';
import { createLender, updateLender } from '../../actions/loans';
import { lenderNameOk } from '../../screens/loans';
import { FormDialog } from '../companies/form-dialog';
import { useFieldFailure } from '../screens/failure';
import { formText } from '../screens/form-data';
import { useCommand } from '../screens/use-command';

/**
 * Settings › Lenders' dialog: a lender added to the company's list, or one of it renamed, taken
 * out of use or put back.
 */
export function LenderDialog({
  entityId,
  lender,
  returnFocusTo,
  onClose,
  onSaved,
}: {
  entityId: number;
  lender: LenderDto | undefined;
  returnFocusTo: ReturnFocusTo;
  onClose: () => void;
  /** Told what to say of it. */
  onSaved: (notice: string) => void;
}) {
  const t = useTranslations('loans.lenders');
  const add = useCommand(createLender);
  const change = useCommand(updateLender);
  const command = lender === undefined ? add : change;
  const { fieldError, formFailure } = useFieldFailure(command.failure, ['name']);
  const [problem, setProblem] = useState(false);

  function submit(data: FormData) {
    const name = formText(data, 'name').trim();
    if (!lenderNameOk(name)) {
      setProblem(true);
      document.getElementById('lender-name')?.focus();
      return;
    }
    setProblem(false);
    if (lender === undefined) {
      add.run({ entityId, name }, () => {
        onSaved(t('added'));
      });
      return;
    }
    const isActive = data.get('isActive') === 'on';
    const switched = isActive !== lender.isActive;
    if (name === lender.name && !switched) {
      onClose();
      return;
    }
    change.run(
      {
        entityId,
        lenderId: lender.id,
        ...(name === lender.name ? {} : { name }),
        ...(switched ? { isActive } : {}),
      },
      () => {
        onSaved(!switched ? t('renamed') : isActive ? t('switchedOn') : t('switchedOff'));
      },
    );
  }

  return (
    <FormDialog
      title={lender === undefined ? t('addTitle') : t('renameTitle')}
      intro={t('intro')}
      submitLabel={lender === undefined ? t('submitAdd') : t('save')}
      pending={command.pending}
      failure={formFailure}
      returnFocusTo={returnFocusTo}
      onSubmit={submit}
      onClose={onClose}
    >
      <Field
        id="lender-name"
        label={t('nameLabel')}
        error={problem ? <span role="alert">{t('nameInvalid')}</span> : fieldError('name')}
      >
        <Input
          name="name"
          autoComplete="off"
          maxLength={120}
          defaultValue={lender?.name ?? ''}
          required
        />
      </Field>
      {lender === undefined ? null : (
        <CheckField
          name="isActive"
          label={t('inUse')}
          detail={t('inUseDetail')}
          defaultChecked={lender.isActive}
        />
      )}
    </FormDialog>
  );
}
