'use client';

import type { LeaveRequestRowDto } from '@shakti/contracts';
import { toast, type ReturnFocusTo } from '@shakti/ui';
import { useTranslations } from 'next-intl';
import { cancelLeave } from '../../actions/hr';
import { formatDate } from '../../screens/format';
import { ConfirmDialog } from '../screens/confirm-dialog';
import { useCommand } from '../screens/use-command';

/** Asks before a request that still waits is taken back (`hr.leave.cancel`): it is not undone. */
export function TakeBackDialog({
  request,
  returnFocusTo,
  onClose,
  onSaved,
}: {
  request: LeaveRequestRowDto;
  returnFocusTo: ReturnFocusTo;
  onClose: () => void;
  onSaved: () => void;
}) {
  const t = useTranslations('hr.person.takeBackForm');
  const hr = useTranslations('hr');
  const common = useTranslations('common');
  const { run, pending, failure } = useCommand(cancelLeave);
  return (
    <ConfirmDialog
      title={t('title')}
      submitLabel={t('submit')}
      cancelLabel={common('cancel')}
      closeLabel={common('close')}
      danger
      pending={pending}
      failure={failure}
      returnFocusTo={returnFocusTo}
      onConfirm={() => {
        run({ id: request.id }, () => {
          toast.success(t('saved'));
          onSaved();
        });
      }}
      onClose={onClose}
    >
      {t('intro', {
        type: request.leaveTypeName,
        name: request.employeeName,
        span: hr('span', {
          from: formatDate(request.fromDate),
          to: formatDate(request.toDate),
        }),
      })}
    </ConfirmDialog>
  );
}
