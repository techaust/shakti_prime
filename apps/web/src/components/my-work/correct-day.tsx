'use client';

import type { AttendanceDayDto } from '@shakti/contracts';
import { Button, toast, useDeferredPart, useFocusTargets } from '@shakti/ui';
import { useTranslations } from 'next-intl';
import { useEffect, useState, type ComponentType } from 'react';
import { dayWithName } from '../../screens/calendar-days';
import type { CorrectDayDialogProps } from './correct-day-dialog';

const loadDialog = () => import('./correct-day-dialog').then((m) => m.CorrectDayDialog);

/**
 * Correct the day: opens the form that asks for the times the day should have had. The form's code
 * comes once the page is idle, so that it opens with no signal too.
 */
export function CorrectDay({ employeeId, day }: { employeeId: string; day: AttendanceDayDto }) {
  const t = useTranslations('myWork.correct');
  const common = useTranslations('common');
  const part = useDeferredPart(loadDialog);
  const button = useFocusTargets<'open'>();
  const [Dialog, setDialog] = useState<ComponentType<CorrectDayDialogProps>>();
  const [open, setOpen] = useState(false);
  const { preload } = part;
  useEffect(() => {
    const timer = setTimeout(preload, 1000);
    return () => {
      clearTimeout(timer);
    };
  }, [preload]);
  return (
    <>
      <Button
        ref={button.ref('open')}
        variant="secondary"
        size="sm"
        pending={part.pending}
        aria-label={t('openLabel', { day: dayWithName(day.date, 'long') })}
        onClick={() => {
          part.request(
            button.get('open'),
            (loaded) => {
              setDialog(() => loaded);
              setOpen(true);
            },
            () => {
              toast.error(common('openFailed'));
            },
          );
        }}
      >
        {t('open')}
      </Button>
      {Dialog !== undefined && open ? (
        <Dialog
          employeeId={employeeId}
          day={day}
          returnFocusTo={() => [button.get('open'), document.getElementById('main-content')]}
          onClose={() => {
            setOpen(false);
          }}
        />
      ) : null}
    </>
  );
}
