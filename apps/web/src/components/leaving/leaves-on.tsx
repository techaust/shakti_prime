'use client';

import { Button, toast } from '@shakti/ui';
import { NoticeBand } from '@shakti/ui/notice-band';
import { useTranslations } from 'next-intl';
import { useRouter } from 'next/navigation';
import { cancelLeaving } from '../../actions/hr';
import { formatDate } from '../../screens/format';
import { useAct } from './use-act';

/**
 * A last day that is not over yet, on the person's page for HR: until then they work as before, and
 * one press takes it back (`hr.employee.leaving.cancel`).
 */
export function LeavesOn({
  employeeId,
  name,
  leftOn,
}: {
  employeeId: string;
  name: string;
  leftOn: string;
}) {
  const t = useTranslations('leaving.leavesOn');
  const router = useRouter();
  const { run, pending, refusal } = useAct(cancelLeaving);
  return (
    <div className="flex flex-col gap-2">
      <NoticeBand
        tone="plain"
        title={t('title', { name, date: formatDate(leftOn) })}
        detail={t('detail')}
        action={
          <Button
            variant="secondary"
            pending={pending}
            onClick={() => {
              if (pending) return;
              run({ id: employeeId }, () => {
                toast.success(t('done', { name }));
                router.refresh();
              });
            }}
          >
            {t('takeBack')}
          </Button>
        }
      />
      {refusal === undefined ? null : (
        <p role="alert" className="text-danger">
          {refusal}
        </p>
      )}
    </div>
  );
}
