'use client';

import type { LeaveBalanceDto } from '@shakti/contracts';
import { Button, toast, useDeferredPart } from '@shakti/ui';
import { useTranslations } from 'next-intl';
import { useRouter } from 'next/navigation';
import { useRef, useState, type ComponentType } from 'react';
import { LIST_PLACE } from '../finance/list-place-id';
import type { ChangeLeaveDialogProps } from './change-leave-dialog';
import { usePlaceAfter } from './use-place-after';

const loadDialog = () => import('./change-leave-dialog').then((m) => m.ChangeLeaveDialog);

/** Give leave to somebody who has been given none, on their row or on their page. */
export function GiveLeave({
  employeeId,
  name,
  balances,
}: {
  employeeId: string;
  name: string;
  balances?: readonly LeaveBalanceDto[];
}) {
  const t = useTranslations('hr.person');
  const common = useTranslations('common');
  const router = useRouter();
  const { request, pending } = useDeferredPart(loadDialog);
  const button = useRef<HTMLButtonElement>(null);
  const [Dialog, setDialog] = useState<ComponentType<ChangeLeaveDialogProps>>();
  const settled = usePlaceAfter(LIST_PLACE);
  const close = () => {
    setDialog(undefined);
  };
  return (
    <>
      <Button
        ref={button}
        size="sm"
        variant="secondary"
        pending={pending}
        aria-label={t('giveLeaveLabel', { name })}
        onClick={(event) => {
          request(
            [event.currentTarget],
            (part) => {
              setDialog(() => part);
            },
            () => {
              toast.error(common('openFailed'));
            },
          );
        }}
      >
        {t('giveLeave')}
      </Button>
      {Dialog === undefined ? null : (
        <Dialog
          employeeId={employeeId}
          name={name}
          balances={balances}
          returnFocusTo={() => [button.current, document.getElementById('main-content')]}
          onClose={close}
          onSaved={() => {
            settled();
            close();
            router.refresh();
          }}
        />
      )}
    </>
  );
}
