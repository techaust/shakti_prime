'use client';

import type { ImportJobDto } from '@shakti/contracts';
import { NoticeBand } from '@shakti/ui/notice-band';
import { WaitBand } from '@shakti/ui/wait-band';
import { useTranslations } from 'next-intl';
import { createContext, use, useMemo, useState, type ReactNode } from 'react';
import { formatCount } from '../../screens/format';
import { isPartlyAdded } from '../../screens/import-wizard';

interface SentBack {
  /** Adding answered with the rows at their check again and none of them added. */
  sentBack: boolean;
  /** Told what each adding, or each matching, ended with. */
  note: (sentBack: boolean) => void;
}

const SentBackContext = createContext<SentBack>({ sentBack: false, note: () => undefined });

/**
 * What has to outlast one step of an import: that adding sent the rows back to be looked at, since a
 * customer or a vendor who may be in the file came onto the list after the check. The job itself
 * reads as it did before, so it is kept here while the page is read again and its step starts anew.
 */
export function SentBackMemory({ children }: { children: ReactNode }) {
  const [sentBack, note] = useState(false);
  const value = useMemo(() => ({ sentBack, note }), [sentBack]);
  return <SentBackContext value={value}>{children}</SentBackContext>;
}

export function useSentBack(): SentBack {
  return use(SentBackContext);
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
