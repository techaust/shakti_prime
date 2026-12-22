'use client';

import type { ThreadVisitOfferDto, ThreadVisitOffersDto } from '@shakti/contracts';
import { StatusBadge } from '@shakti/ui';
import { useTranslations } from 'next-intl';
import type { Route } from 'next';
import Link from 'next/link';
import { useEffect, useState } from 'react';
import { loadThreadVisitOffers } from '../../actions/visits';
import { momentValues } from '../../components/date-time';
import { FailureMessage } from '../../components/screens/failure';
import { useQuery } from '../../components/screens/use-command';
import { formatDate } from '../format';
import { istDay } from '../ist';
import { istTime } from '../schedule';

/** What became of one offer, as the conversation says it. */
export type OfferOutcome = 'proposed' | 'booked' | 'closed' | 'unsent' | 'lapsed' | 'open';

/**
 * What became of an offer: picked and waiting for a person (`proposed`), picked and booked, picked
 * but its visit cancelled or not readable here (`closed`), its reply never sent to the customer
 * (`unsent`), never picked and no longer open (`lapsed`), or waiting for the customer (`open`).
 */
export function offerOutcome(times: readonly ThreadVisitOfferDto[], now: Date): OfferOutcome {
  const picked = times.find((o) => o.chosenAt !== null);
  if (picked !== undefined) {
    if (picked.slotState === 'proposed') return 'proposed';
    if (picked.slotState === 'confirmed' || picked.slotState === 'done') return 'booked';
    return 'closed';
  }
  // Its reply never reached the customer (Shadow, a discarded draft, not yet sent): nothing waits.
  if (!times.some((o) => o.replySent)) return 'unsent';
  return times.every((o) => Date.parse(o.expiresAt) <= now.getTime()) ? 'lapsed' : 'open';
}

/** The offers by batch, newest first, each with its times by place. */
export function offerGroups(offers: readonly ThreadVisitOfferDto[]): ThreadVisitOfferDto[][] {
  const groups = new Map<string, ThreadVisitOfferDto[]>();
  for (const o of offers) groups.set(o.batchId, [...(groups.get(o.batchId) ?? []), o]);
  return [...groups.values()]
    .map((times) => [...times].sort((a, b) => a.position - b.position))
    .sort((a, b) => Date.parse(b[0]?.offeredAt ?? '') - Date.parse(a[0]?.offeredAt ?? ''));
}

const OUTCOME_TONE = {
  proposed: 'warning',
  booked: 'success',
  closed: 'neutral',
  unsent: 'neutral',
  lapsed: 'neutral',
  open: 'accent',
} as const;

/**
 * J9 (docs/03-roadmap-appendix/phase4.md §8.2): the visit times the WhatsApp assistant offered on
 * this chat and the one the customer picked, beside the assistant's draft, as A3 shows its work:
 * each offer's times by number, and what became of it; a picked time is a proposed visit that a
 * person confirms on the visit schedule. Shows nothing when the assistant offered none here.
 */
export function VisitOffersLine({ entityId, threadId }: { entityId: number; threadId: string }) {
  const t = useTranslations('messaging.visitOffers');
  const [offers, setOffers] = useState<ThreadVisitOffersDto['offers']>([]);
  const read = useQuery<ThreadVisitOffersDto>();

  useEffect(() => {
    read.load(
      () => loadThreadVisitOffers({ entityId, threadId }),
      (data) => {
        setOffers(data.offers);
      },
    );
    // Read once for the chat it is given; the chat mounts it afresh when read again (its key).
    // eslint-disable-next-line react-hooks/exhaustive-deps -- the same read for this chat
  }, []);

  if (offers.length === 0) return <FailureMessage failure={read.failure} />;
  const now = new Date();
  return (
    <section
      aria-label={t('label')}
      className="border-border bg-surface flex flex-col gap-3 rounded-lg border p-3 text-sm"
    >
      <h3 className="font-medium">{t('heading')}</h3>
      {offerGroups(offers).map((times) => {
        const first = times[0];
        if (first === undefined) return null;
        const outcome = offerOutcome(times, now);
        const picked = times.find((o) => o.chosenAt !== null);
        return (
          <div key={first.batchId} className="flex flex-col gap-1">
            <p className="text-text-muted flex flex-wrap items-center gap-2">
              <span>
                {first.projectNo === null
                  ? t.rich('offeredAt', momentValues(first.offeredAt))
                  : t.rich('offeredFor', {
                      ...momentValues(first.offeredAt),
                      projectNo: first.projectNo,
                    })}
              </span>
              <StatusBadge tone={OUTCOME_TONE[outcome]}>{t(`outcome.${outcome}`)}</StatusBadge>
            </p>
            <ol className="flex flex-col gap-0.5">
              {times.map((o) => (
                <li key={o.id}>
                  {t('time', {
                    number: o.position,
                    day: formatDate(o.startsAt),
                    from: istTime(o.startsAt),
                    to: istTime(o.endsAt),
                  })}
                  {o.chosenAt === null ? null : <span className="font-medium"> {t('picked')}</span>}
                </li>
              ))}
            </ol>
            {outcome === 'proposed' && picked !== undefined ? (
              <p>
                {t('waitsForPerson')}{' '}
                <Link
                  href={
                    `/projects/schedule?company=${String(entityId)}&tab=board&range=day&day=${istDay(new Date(picked.startsAt))}` as Route
                  }
                  className="text-accent-text underline underline-offset-2"
                >
                  {t('openSchedule')}
                </Link>
              </p>
            ) : null}
          </div>
        );
      })}
      <FailureMessage failure={read.failure} />
    </section>
  );
}
