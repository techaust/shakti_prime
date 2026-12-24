'use client';

import type { BoardSlotDto } from '@shakti/contracts';
import { Section } from '@shakti/ui/section';
import { useTranslations } from 'next-intl';
import dynamic from 'next/dynamic';
import { useVisitName } from './use-visit-words';

const DayMap = dynamic(() => import('./day-map').then((module) => module.DayMap), { ssr: false });

/** The map of the day's visits, once it is asked for, and the visits whose place is not known. */
export function MapOfDay({
  tileUrl,
  points,
  missing,
}: {
  tileUrl: string;
  /** The day's visits whose site has a place on the map, and those without one. */
  points: readonly BoardSlotDto[];
  missing: readonly BoardSlotDto[];
}) {
  const t = useTranslations('schedule.map');
  const nameOf = useVisitName();
  return (
    <Section title={t('title')}>
      {points.length === 0 ? (
        <p className="text-text-muted">{t('none')}</p>
      ) : (
        <DayMap tileUrl={tileUrl} points={points} />
      )}
      {missing.length === 0 ? null : (
        <ul className="text-text-muted">
          {missing.map((visit) => (
            <li key={visit.id}>{t('noPlace', { name: nameOf(visit) })}</li>
          ))}
        </ul>
      )}
    </Section>
  );
}
