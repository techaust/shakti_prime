'use client';

import type { BoardSlotDto } from '@shakti/contracts';
import { Button } from '@shakti/ui';
import { WaitBand } from '@shakti/ui/wait-band';
import { useTranslations } from 'next-intl';
import Link from 'next/link';
import { useState } from 'react';
import { formatDate } from '../../screens/format';
import { istTime, visitHref } from '../../screens/schedule';
import { useConflictWords, type Names } from './use-conflict-words';
import { useVisitName } from './use-visit-words';

/** The visits that clash, one at a time in words, above the board (V5 of the audit). */
export function ClashBand({
  entityId,
  visits,
  names,
  week,
}: {
  entityId: number;
  /** Those that clash and are still to come. */
  visits: readonly BoardSlotDto[];
  names: Names;
  /** Several days are shown, so each is said with its day. */
  week: boolean;
}) {
  const t = useTranslations('schedule.clash');
  const nameOf = useVisitName();
  const words = useConflictWords(names);
  const [at, setAt] = useState(0);
  const visit = visits[at % Math.max(visits.length, 1)];
  if (visit === undefined) return null;
  const said = {
    name: nameOf(visit),
    time: istTime(visit.startsAt),
    day: formatDate(visit.startsAt),
  };
  return (
    <WaitBand
      tone="others"
      title={t('title', { count: visits.length })}
      detail={
        <span aria-live="polite">
          {`${t(week ? 'on' : 'at', said)} ${visit.conflicts.map(words).join(' ')}`}
        </span>
      }
      action={
        <>
          {visits.length > 1 ? (
            <Button
              variant="secondary"
              onClick={() => {
                setAt((now) => (now + 1) % visits.length);
              }}
            >
              {t('next')}
            </Button>
          ) : null}
          <Button asChild variant="secondary">
            <Link href={visitHref(entityId, visit.id)}>{t('look')}</Link>
          </Button>
        </>
      }
    />
  );
}
