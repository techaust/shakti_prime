'use client';

import type { ImportJobDto } from '@shakti/contracts';
import { NoticeBand } from '@shakti/ui/notice-band';
import { WaitBand } from '@shakti/ui/wait-band';
import { useTranslations } from 'next-intl';
import { useRouter } from 'next/navigation';
import {
  createContext,
  use,
  useCallback,
  useEffect,
  useMemo,
  useRef,
  useState,
  type ReactNode,
  type RefObject,
} from 'react';
import { formatCount } from '../../screens/format';
import { jobHref } from '../../screens/import-file';
import { isPartlyAdded } from '../../screens/import-wizard';

interface SentBack {
  /** Adding answered with the rows at their check again and none of them added. */
  sentBack: boolean;
  /** Told what each adding, or each matching, ended with. */
  note: (sentBack: boolean) => void;
  /** A question that was refused closes, whose button goes with the page as it was. */
  leave: () => void;
  leftBehind: Readonly<RefObject<boolean>>;
}

const SentBackContext = createContext<SentBack>({
  sentBack: false,
  note: () => undefined,
  leave: () => undefined,
  leftBehind: { current: false },
});

/**
 * What has to outlast one step of an import: that adding sent the rows back to be looked at, since a
 * customer or a vendor who may be in the file came onto the list after the check. The job itself
 * reads as it did before, so it is kept here while the page is read again and its step starts anew.
 * And that a question closed just before: the button it was asked from is gone with the old step, so
 * the new step takes the keyboard, or the page itself where the step has no such button.
 */
export function SentBackMemory({ children }: { children: ReactNode }) {
  const [sentBack, note] = useState(false);
  const leftBehind = useRef(false);
  const value = useMemo(() => {
    const leave = () => {
      leftBehind.current = true;
    };
    return { sentBack, note, leave, leftBehind };
  }, [sentBack]);
  useEffect(() => {
    if (leftBehind.current && document.activeElement === document.body) {
      document.getElementById('main-content')?.focus();
    }
    leftBehind.current = false;
  }, [children]);
  return <SentBackContext value={value}>{children}</SentBackContext>;
}

export function useSentBack(): SentBack {
  return use(SentBackContext);
}

/**
 * What follows once adding has answered or ended: the page is read again (`refresh`), and rows that
 * came back are remembered and shown by themselves, since they are what the person is asked about.
 */
export function useAdded(job: ImportJobDto, refresh: () => void): (next: ImportJobDto) => void {
  const router = useRouter();
  const { note } = useSentBack();
  const address = jobHref(job);
  return useCallback(
    (next) => {
      const back = next.state === 'previewed';
      note(back);
      if (back) router.replace(`${address}?rows=suggested`, { scroll: false });
      refresh();
    },
    [address, note, refresh, router],
  );
}

/** Why rows that were pressed to be added stand at their check: with none added, or with the rest in. */
export function SentBackBand({ job }: { job: ImportJobDto }) {
  const t = useTranslations('imports.check.sentBack');
  const { sentBack } = useSentBack();
  const who = job.kind === 'vendors' ? 'vendor' : 'customer';
  if (isPartlyAdded(job)) {
    const waiting = job.validRows - job.committedRows;
    return (
      <div role="alert">
        <WaitBand
          tone="you"
          title={t('partTitle', {
            count: job.committedRows,
            shown: formatCount(job.committedRows),
            waiting,
            waitingShown: formatCount(waiting),
          })}
          detail={t(who === 'vendor' ? 'vendorPart' : 'customerPart')}
        />
      </div>
    );
  }
  return sentBack ? <NoticeBand tone="failed" title={t('title')} detail={t(who)} /> : null;
}
