import type { ScheduleVisitDto } from '@shakti/contracts';
import { Button } from '@shakti/ui';
import { Facts } from '@shakti/ui/facts';
import { NoticeBand } from '@shakti/ui/notice-band';
import { Section } from '@shakti/ui/section';
import { WaitBand } from '@shakti/ui/wait-band';
import { useTranslations } from 'next-intl';
import Link from 'next/link';
import type { ComponentProps } from 'react';
import { formatDate } from '../../screens/format';
import { istDay } from '../../screens/ist';
import { projectHref } from '../../screens/projects';
import { endWords, isClash, istTime, moveVisitHref, weekdayOf } from '../../screens/schedule';
import { useClashText, type Names } from './use-conflict-words';
import { useVisitStepName } from './use-visit-step-name';
import { ConfirmVisit, MoveTo, type ActedVisit } from './visit-acts';

/** "Survey, PRJ/0241, Shakti Supreme": the line under a visit's name. */
export function VisitAbout({
  visit,
  company,
}: {
  visit: ScheduleVisitDto['visit'];
  /** Its company, where the reader has several chosen. */
  company: string | undefined;
}) {
  const t = useTranslations('schedule.visit');
  const work = useVisitStepName()(visit);
  const { projectNo } = visit;
  return company === undefined
    ? t('about', { work, projectNo })
    : t('aboutCompany', { work, projectNo, company });
}

/** "Kamla Devi, Sikar: Survey", and where the visit stands now when it is moved. */
export function StepWords({
  step,
  name,
  now,
}: {
  step: Pick<ScheduleVisitDto['visit'], 'stepKey' | 'stepTitle' | 'subsidyStage'>;
  name: string;
  now?: { day: string; from: string; to: string; who: string };
}) {
  const t = useTranslations('schedule.form');
  const work = useVisitStepName()(step);
  return now === undefined ? t('about', { name, work }) : t('aboutNow', { name, work, ...now });
}

const namesOf = (people: ScheduleVisitDto['people']): Names =>
  Object.fromEntries(people.map((person) => [person.id, person.name]));

/** Another time or another person starts a question afresh: it holds what it was opened on. */
const factsKey = (visit: ScheduleVisitDto['visit']): string =>
  [visit.state, visit.startsAt, visit.endsAt, visit.engineerId ?? visit.crewId ?? ''].join(':');

/** Confirm, with the clashes as they stand when there are any. */
export function ConfirmButton({
  read,
  clashing,
  ...props
}: { read: ScheduleVisitDto; clashing: boolean } & Omit<
  ComponentProps<typeof ConfirmVisit>,
  'conflicts' | 'names'
>) {
  return (
    <ConfirmVisit
      // What a refused save found belongs to the time it was refused for.
      key={factsKey(read.visit)}
      {...props}
      names={namesOf(read.people)}
      conflicts={clashing ? read.visit.conflicts : read.visit.conflicts.filter((c) => !isClash(c))}
    />
  );
}

/** What the visit needs of the person who books, or how it ended. One band, the most pressing. */
export function VisitBand({
  read,
  acted,
  clashing,
  now,
}: {
  read: ScheduleVisitDto;
  acted: ActedVisit;
  /** It clashes and can still be moved. */
  clashing: boolean;
  now: Date;
}) {
  const t = useTranslations('schedule.visit.band');
  const names = namesOf(read.people);
  const clashes = useClashText(names)(read.visit.conflicts);
  const { visit, projectState, passed, moveTo } = read;
  if (visit.state === 'cancelled') {
    return <NoticeBand tone="plain" title={t('cancelled')} detail={read.cancelReason} />;
  }
  if (visit.state === 'done') {
    return <NoticeBand tone="done" title={t('done')} detail={read.doneNote} />;
  }
  if (projectState !== 'active') {
    return (
      <NoticeBand
        tone="plain"
        title={t(projectState === 'on_hold' ? 'heldTitle' : 'endedTitle')}
        detail={t(projectState === 'on_hold' ? 'held' : 'ended')}
      />
    );
  }
  if (clashing) {
    // Nobody else is in the way: whoever was to go left, or cannot sign in yet, and another hour
    // would not mend it.
    const waits = visit.conflicts.every((clash) => clash.kind === 'no_sign_in');
    const gone =
      waits ||
      visit.conflicts.every((clash) => clash.kind === 'cannot_go' || clash.kind === 'no_sign_in');
    return (
      <WaitBand
        tone="others"
        title={t(waits ? 'noSignIn' : gone ? 'gone' : 'clash')}
        detail={visit.state === 'proposed' ? `${clashes} ${t('clashKept')}` : clashes}
        action={
          moveTo === null ? (
            <Button asChild>
              <Link href={moveVisitHref(acted.entityId, visit.id)}>
                {t(gone ? 'giveOn' : 'anotherTime')}
              </Link>
            </Button>
          ) : (
            <MoveTo
              key={factsKey(visit)}
              {...acted}
              names={names}
              to={{ startsAt: moveTo.startsAt, endsAt: moveTo.endsAt }}
            />
          )
        }
      />
    );
  }
  if (!passed && visit.conflicts.some((clash) => !isClash(clash))) {
    return (
      <WaitBand
        tone="others"
        title={t('askedAway')}
        detail={visit.state === 'proposed' ? `${clashes} ${t('clashKept')}` : clashes}
      />
    );
  }
  if (visit.state === 'proposed') {
    // Once it has begun it can no longer be confirmed, so nobody is asked to.
    const begun = passed || Date.parse(visit.startsAt) <= now.getTime();
    return (
      <WaitBand
        tone="others"
        title={t(begun ? 'keptPassed' : 'kept')}
        detail={t(begun ? 'keptPassedDetail' : 'keptDetail')}
      />
    );
  }
  return passed ? <WaitBand tone="others" title={t('passed')} detail={t('passedDetail')} /> : null;
}

/** The visit in facts, with the way to its project. */
export function VisitFacts({ read, entityId }: { read: ScheduleVisitDto; entityId: number }) {
  const t = useTranslations('schedule.visit');
  const { visit, who, people } = read;
  const work = useVisitStepName()(visit);
  const crew =
    visit.crewId === null
      ? who
      : t('crewOf', { crew: who, people: people.map((person) => person.name).join(', ') });
  const day = istDay(new Date(visit.startsAt));
  const items = [
    {
      id: 'when',
      label: t('when'),
      numeric: true,
      value: t('whenValue', {
        weekday: weekdayOf(day),
        day: formatDate(day),
        from: istTime(visit.startsAt),
        to: endWords(visit),
      }),
    },
    { id: 'who', label: t('who'), value: crew },
    { id: 'work', label: t('work'), value: work },
    ...(visit.travelMin === null
      ? []
      : [
          {
            id: 'travel',
            label: t('travel'),
            value: t('travelValue', { minutes: visit.travelMin }),
          },
        ]),
    ...(visit.byAssistant || visit.byOrchestrator
      ? [
          {
            id: 'by',
            label: t('bookedBy'),
            value: t(visit.byAssistant ? 'byAssistant' : 'byOrchestrator'),
          },
        ]
      : []),
    ...(visit.overrideReason === null
      ? []
      : [{ id: 'reason', label: t('overReason'), value: visit.overrideReason }]),
  ];
  return (
    <Section
      title={t('facts')}
      link={<Link href={projectHref(entityId, visit.projectId)}>{t('openProject')}</Link>}
    >
      <Facts items={items} />
    </Section>
  );
}
