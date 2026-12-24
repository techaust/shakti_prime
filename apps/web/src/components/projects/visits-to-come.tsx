'use client';

import type { VisitsToComeDto } from '@shakti/contracts';
import { useTranslations } from 'next-intl';
import { useEffect, useState } from 'react';
import { visitsToCome } from '../../actions/schedule';
import { FailureMessage } from '../screens/failure';
import { useQuery, type CommandFailure } from '../screens/use-command';
import { CustomerToldLine, CustomerToldSentence } from './customer-told';

/** The refusal of an end whose visits are no longer the ones its question named. */
const VISITS_CHANGED = 'project_visits_changed';

export interface VisitsToCome {
  /** What the question said and the command checks; null until it is read, or when it cannot be. */
  seen: VisitsToComeDto | null;
  /** The number is being read, so the project is not ended yet. */
  reading: boolean;
  failure: CommandFailure | undefined;
}

/**
 * The visits the end of a project would cancel, read when its question opens, and once more when
 * the command refuses because they changed meanwhile (`project_visits_changed`). The number goes
 * back with the command, so what is cancelled is always what the person was told.
 */
export function useVisitsToCome(
  project: { entityId: number; projectId: string },
  refused: CommandFailure | undefined,
): VisitsToCome {
  const { entityId, projectId } = project;
  const { load, pending, failure } = useQuery<VisitsToComeDto>();
  const [seen, setSeen] = useState<VisitsToComeDto | null>(null);
  const changed = refused?.error === VISITS_CHANGED ? refused.attempt : 0;

  useEffect(() => {
    load(() => visitsToCome({ entityId, projectId }), setSeen);
  }, [load, entityId, projectId, changed]);

  return {
    seen: failure === undefined ? seen : null,
    reading: pending || (seen === null && failure === undefined),
    failure,
  };
}

/** What becomes of the visits still to come and who is told, in one sentence. */
export function VisitsToComeSentence({ seen }: { seen: VisitsToComeDto | null }) {
  const t = useTranslations('projects.endVisits');
  if (seen === null) return t('unknown');
  if (seen.toCome === 0) return t('none');
  if (seen.told === 0) return t('noneTold', { count: seen.toCome });
  if (seen.told === seen.toCome) return t('allTold', { count: seen.toCome });
  return t('someTold', { count: seen.toCome, told: seen.told });
}

/**
 * The question's lines on the project's visits, and, when a confirmed one is among them, on
 * whether its customer is told. A reader hears the number when it comes.
 */
export function VisitsToComeLine({
  visits,
  project,
}: {
  visits: VisitsToCome;
  project: { entityId: number; projectId: string };
}) {
  const t = useTranslations('projects.endVisits');
  return (
    <>
      <p role="status" className="text-sm">
        {visits.reading ? t('reading') : <VisitsToComeSentence seen={visits.seen} />}
      </p>
      {visits.reading ? null : visits.seen === null ? (
        <p className="text-sm">
          <CustomerToldSentence told="unknown" />
        </p>
      ) : visits.seen.told > 0 ? (
        <CustomerToldLine {...project} />
      ) : null}
      <FailureMessage failure={visits.failure} />
    </>
  );
}
