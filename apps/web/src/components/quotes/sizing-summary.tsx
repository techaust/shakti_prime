'use client';

import type { QuoteSizingSummaryDto } from '@shakti/contracts';
import { StatusBadge } from '@shakti/ui';
import { useTranslations } from 'next-intl';
import { formatCount } from '../../screens/format-count';

/**
 * A lead's newest sizing in words, with whether it is within the limits, as the quote builder
 * shows it; the Sizing & Quote agent's Inbox card (AG1) shows the sizing it rests on the same way.
 */
export function SizingSummary({ sizing }: { sizing: QuoteSizingSummaryDto | null }) {
  const t = useTranslations('quotes.builder');
  const text =
    sizing === null
      ? t('sizingNone')
      : sizing.stale
        ? t('sizingStale')
        : sizing.kind === 'pump'
          ? sizing.hp === null
            ? t('sizingPumpNoHp')
            : t('sizingPump', { hp: formatCount(sizing.hp) })
          : t('sizingRooftop', { kwp: formatCount(sizing.kwp ?? 0) });
  return (
    <span className="flex flex-wrap items-center gap-2 break-words">
      <span>{text}</span>
      {sizing === null || sizing.stale ? null : (
        <StatusBadge tone={sizing.inBounds ? 'success' : 'warning'}>
          {sizing.inBounds ? t('sizingInside') : t('sizingOutside')}
        </StatusBadge>
      )}
    </span>
  );
}
