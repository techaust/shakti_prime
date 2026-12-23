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
type Sentence = (typeof SENTENCE)[keyof typeof SENTENCE] | 'visitPassed' | 'visitLapsed';

/**
 * What the project's page says of its visits (docs/03-roadmap-appendix/phase4.md §7.2): each visit
 * proposed or booked, with whom and when; that none is, else, with each whose time passed with
 * nothing recorded and the last one done. A project that `ended` names only what is left on the
 * schedule. Drawn on the server.
 */
export function ProjectVisits({
  visits,
  ended = false,
}: {
  visits: ProjectVisitsDto;
  /** The project is completed or cancelled. */
  ended?: boolean;
}) {
  const t = useTranslations('projects.page');
  const stepName = useVisitStepName();
  const told = (v: ProjectVisitDto, sentence: Sentence = SENTENCE[v.state]) =>
    t(sentence, {
      step: stepName(v),
      day: formatDate(v.startsAt),
      from: istTime(v.startsAt),
      to: istTime(v.endsAt),
      who: v.who ?? t('visitSomeone'),
    });
  const open = visits.open.map((v) => <p key={v.id}>{told(v)}</p>);
  const passed = visits.passed.map((v) => (
    <p key={v.id}>{told(v, v.state === 'proposed' ? 'visitLapsed' : 'visitPassed')}</p>
  ));
  if (ended) {
    return (
      <>
        {open}
        {open.length === 0 ? null : <p>{t('visitEnded', { count: open.length })}</p>}
      </>
    );
  }
  return (
    <>
      {open.length === 0 ? <p>{t('visitNone')}</p> : open}
      {passed}
      {open.length > 0 || visits.lastDone === null ? null : <p>{told(visits.lastDone)}</p>}
    </>
  );
}
