'use client';

import type { LeaveRequestRowDto } from '@shakti/contracts';
import { Button, toast, useDeferredPart, type ReturnFocusTo } from '@shakti/ui';
import { useTranslations } from 'next-intl';
import { useRouter } from 'next/navigation';
import { useRef, useState, type ComponentProps, type ComponentType } from 'react';
import { formatDate } from '../../screens/format';
import { LEAVE_ASKED_PLACE } from './leave-asked-place';
import { usePlaceAfter } from './use-place-after';

// The page's budget is small, so each question about a leave loads when it is first asked. One that
// cannot be fetched says so, and the next press tries again.
const loadTakeBack = () => import('./take-back-dialog').then((m) => m.TakeBackDialog);
const loadCancelLeave = () => import('./cancel-leave-dialog').then((m) => m.CancelLeaveDialog);

/**
 * What can still be done about one leave on a person's page, by whoever the read says may: a
 * request that waits is taken back, and approved leave is cancelled whole or in part.
 */
export function EndLeave({
  request,
  readers,
}: {
  request: LeaveRequestRowDto;
  /** Who reads why it was cancelled, besides the General Manager, HR and the Executive. */
  readers: { person: boolean; manager: boolean };
}) {
  const t = useTranslations('hr.person');
  const common = useTranslations('common');
  const router = useRouter();
  const takeBack = useDeferredPart(loadTakeBack);
  const cancelLeave = useDeferredPart(loadCancelLeave);
  const [TakeBack, setTakeBack] =
    useState<ComponentType<ComponentProps<Awaited<ReturnType<typeof loadTakeBack>>>>>();
  const [CancelLeave, setCancelLeave] =
    useState<ComponentType<ComponentProps<Awaited<ReturnType<typeof loadCancelLeave>>>>>();
  const button = useRef<HTMLButtonElement>(null);
  /** The button goes with the leave, once the page has read itself again. */
  const gone = useRef(false);
  const settled = usePlaceAfter(LEAVE_ASKED_PLACE);

  const close = () => {
    setTakeBack(undefined);
    setCancelLeave(undefined);
  };
  const saved = (whole: boolean) => {
    gone.current = whole;
    if (whole) settled();
    close();
    router.refresh();
  };
  const returnFocusTo: ReturnFocusTo = () => {
    const place = document.getElementById(LEAVE_ASKED_PLACE);
    return gone.current ? [place] : [button.current, place];
  };
  const failed = () => {
    toast.error(common('openFailed'));
  };
  return (
    <>
      <Button
        ref={button}
        variant="secondary"
        size="sm"
        aria-label={t(request.canTakeBack ? 'takeBackLabel' : 'cancelLeaveLabel', {
          from: formatDate(request.fromDate),
        })}
        pending={takeBack.pending || cancelLeave.pending}
        onClick={(event) => {
          const place = [event.currentTarget];
          gone.current = false;
          if (request.canTakeBack) {
            takeBack.request(
              place,
              (part) => {
                setTakeBack(() => part);
              },
              failed,
            );
          } else {
            cancelLeave.request(
              place,
              (part) => {
                setCancelLeave(() => part);
              },
              failed,
            );
          }
        }}
      >
        {t(request.canTakeBack ? 'takeBack' : 'cancelLeave')}
      </Button>
      {TakeBack === undefined ? null : (
        <TakeBack
          request={request}
          returnFocusTo={returnFocusTo}
          onClose={close}
          onSaved={() => {
            saved(true);
          }}
        />
      )}
      {CancelLeave === undefined ? null : (
        <CancelLeave
          request={request}
          readers={readers}
          returnFocusTo={returnFocusTo}
          onClose={close}
          onSaved={saved}
        />
      )}
    </>
  );
}
