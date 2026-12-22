import type { ProjectVisitDto, ProjectVisitsDto } from '@shakti/contracts';
import { useTranslations } from 'next-intl';
import { formatDate } from '../../screens/format';
import { istTime } from '../../screens/schedule';
import { useVisitStepName } from '../schedule/use-visit-step-name';

/** The sentence a visit is told in, by its state (`projects.page`). */
const SENTENCE = {
  proposed: 'visitProposed',
  confirmed: 'visitBooked',
  done: 'visitLast',
} as const satisfies Record<ProjectVisitDto['state'], string>;

/**
 * What the project's page says of its visits (docs/03-roadmap-appendix/phase4.md §7.2): each visit
 * proposed or booked, with whom and when; that none is, else, with the last one done. Drawn on the server.
 */
export function ProjectVisits({ visits }: { visits: ProjectVisitsDto }) {
  const t = useTranslations('projects.page');
  const stepName = useVisitStepName();
  const told = (v: ProjectVisitDto) =>
    t(SENTENCE[v.state], {
      step: stepName(v),
      day: formatDate(v.startsAt),
      from: istTime(v.startsAt),
      to: istTime(v.endsAt),
      who: v.who ?? t('visitSomeone'),
    });
  if (visits.open.length > 0) return visits.open.map((v) => <p key={v.id}>{told(v)}</p>);
  return (
    <>
      <p>{t('visitNone')}</p>
      {visits.lastDone === null ? null : <p>{told(visits.lastDone)}</p>}
    </>
  );
}
