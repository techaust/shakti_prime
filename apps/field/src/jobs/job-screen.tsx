import { useState } from 'react';
import type { ChecklistDraft, SurveyDraft } from '../capture/draft-kinds';
import { useDraft } from '../capture/drafts';
import { Step, StepLine } from '../components/step-line';
import {
  Actions,
  Band,
  Body,
  Bones,
  Button,
  EmptyState,
  Fact,
  Facts,
  More,
  Notice,
  Page,
  Question,
  Section,
  type MoreItem,
} from '../components/ui';
import { dayKey, dayOf, hourOf, whole } from '../dates';
import { t } from '../i18n';
import { hasDirections, openDirections } from '../navigation/maps';
import { useSyncEngine } from '../sync/sync-context';
import { answeredCount, NOTHING_ANSWERED } from './checklist-answers';
import { markStepDone, markVisitDone } from './job-actions';
import { localSurvey, type stepsOf, useJobRecords, type JobRecords } from './job-records';
import { checklistName, deliveryName, jobName, stepName, visitName, visitWhen } from './names';
import { nextWork, presentVisit, visitsLeft, type NextWork } from './next-work';
import { lineOf, workOfJob, type LineStep, type Work } from './job-line';
import { WorkRow } from './work-row';
import { SURVEY_FIELDS, surveyLeft } from './survey-answers';

/** Where the job screen leads: a section of the work at the site. */
export type JobSection =
  | { kind: 'survey' }
  | { kind: 'checklist'; stepKey: string }
  | { kind: 'material' }
  | { kind: 'signature' };

type Slot = JobRecords['slots'][number];
type Asked =
  { kind: 'visit'; slot: Slot } | { kind: 'step'; step: ReturnType<typeof stepsOf>[number] };

const NOTHING_TYPED: SurveyDraft = {};

/**
 * One job (docs/03-roadmap-appendix/phase4.md §8.4), opened on its next work: the customer as its
 * title, what to do now in the band, and the one main button that does it, both from `nextWork()`.
 * Then the job's own steps as a line, the open one with its visit and its work under it, and the
 * site: whether its map point is on file, never the point itself; the customer's phone as its last
 * four digits, since the engineer calls the customer through the office (SECURITY §2). What is not
 * under a step is under More. Marking a visit or a step done asks first, and is offered only when
 * the office would take it. Everything works offline.
 */
export function JobScreen({
  projectId,
  onOpen,
  onBack,
  now = () => new Date(),
}: {
  projectId: string;
  onOpen: (section: JobSection) => void;
  onBack: () => void;
  now?: () => Date;
}) {
  const engine = useSyncEngine();
  const [version, setVersion] = useState(0);
  const records = useJobRecords(engine, version);
  const [asked, setAsked] = useState<Asked | undefined>(undefined);
  const [pending, setPending] = useState(false);
  const [full, setFull] = useState(false);
  const time = now();
  const next = nextWork(records, projectId, time);
  const survey = useDraft(engine, 'survey', projectId, NOTHING_TYPED).value;
  const filled = useDraft<ChecklistDraft>(
    engine,
    `checklist:${next?.kind === 'checklist' ? next.step.key : ''}`,
    projectId,
    NOTHING_ANSWERED,
  ).value;
  const project = records.projects.find((p) => p.id === projectId);
  const back = { label: t('tabs.today'), name: t('jobs.backTo', { place: t('tabs.today') }) };

  if (project === undefined || next === undefined) {
    return (
      <Page title={t('jobs.aJob')} back={{ ...back, onPress: onBack }}>
        {records.read ? (
          <EmptyState
            title={t('jobs.missing')}
            detail={t('jobs.missingWhy')}
            action={{ label: t('jobs.toToday'), onPress: onBack }}
          />
        ) : (
          <Bones label={t('today.reading')} />
        )}
      </Page>
    );
  }

  const site = records.sites.find((s) => s.id === project.siteId);
  const line = lineOf(records, project, time);
  const underSteps = line.flatMap((s) => s.work);
  const deliveries = records.material.filter((m) => m.projectId === projectId);
  const isShown = (work: Work) =>
    work.kind === 'material'
      ? deliveries.every((d) => underSteps.some((shown) => shown.key === d.id))
      : underSteps.some((shown) => shown.key === work.key);
  const known = site !== undefined && hasDirections(site);
  const open = (work: Work) => {
    onOpen(sectionOf(work));
  };

  /** What a confirmed question does; the change is on the phone before the question goes. */
  const confirm = () => {
    if (asked === undefined) return;
    setPending(true);
    const { entityId } = project;
    void (
      asked.kind === 'visit'
        ? markVisitDone(engine, { entityId, slotId: asked.slot.id })
        : markStepDone(engine, {
            entityId,
            projectId,
            milestoneId: asked.step.id,
            milestoneKey: asked.step.key,
          })
    )
      .then(
        () => {
          setFull(false);
        },
        () => {
          setFull(true);
        },
      )
      .finally(() => {
        setPending(false);
        setAsked(undefined);
        setVersion((v) => v + 1);
      });
  };

  const main = mainOf(next, time, { onOpen, onAsk: setAsked });
  const directions = known ? (
    <Button
      variant={next.kind === 'waits' ? 'primary' : 'secondary'}
      icon="directions"
      label={t('jobs.directions')}
      name={t('today.directionsTo', { place: jobName(project) })}
      onPress={() => void openDirections(site)}
    />
  ) : undefined;
  // At the site already when a visit or a step is over: the way there goes under More.
  const aside = next.kind === 'visitDone' || next.kind === 'stepDone' || next.kind === 'closed';
  const items: MoreItem[] = [
    ...startedVisits(records, project.id, time)
      .filter((slot) => project.state === 'active' && !isMain(next, slot))
      .map((slot) => ({
        key: slot.id,
        icon: 'done' as const,
        label: markOf(slot, time),
        onPress: () => {
          setAsked({ kind: 'visit', slot });
        },
      })),
    ...workOfJob(records, project)
      .filter((work) => !isShown(work))
      .map((work) => ({
        key: work.key,
        icon: ICONS[work.kind],
        label: moreLabel(work),
        onPress: () => {
          open(work);
        },
      })),
    ...(aside && known
      ? [
          {
            key: 'directions',
            icon: 'directions' as const,
            label: t('jobs.directions'),
            onPress: () => void openDirections(site),
          },
        ]
      : []),
  ];
  const more =
    items.length === 0 ? undefined : (
      <More title={t('jobs.more')} items={items} wide={main === undefined && aside} />
    );
  const hasActions =
    main !== undefined || (directions !== undefined && !aside) || more !== undefined;

  return (
    <Page
      title={project.customerName ?? whole(project.projectNo)}
      sub={underTitle(project, records.companies[project.entityId])}
      back={{ ...back, onPress: onBack }}
      actions={
        hasActions ? (
          <Actions
            main={next.kind === 'waits' ? directions : main}
            other={next.kind === 'waits' || aside ? undefined : directions}
            more={more}
          />
        ) : undefined
      }
    >
      {full ? <Notice>{t('drafts.notDone')}</Notice> : null}
      <NextBand
        next={next}
        count={
          next.kind === 'survey'
            ? countOf(records, projectId, survey)
            : next.kind === 'checklist'
              ? {
                  done: answeredCount(next.items, filled),
                  total: next.items.length,
                }
              : undefined
        }
        visit={presentVisit(records, projectId, time)}
        now={time}
      />
      {line.length === 0 ? (
        <Section title={t('jobs.visits')}>
          <Body muted>{t('jobs.noVisits')}</Body>
        </Section>
      ) : (
        <Section title={line[0]?.of === 'visit' ? t('jobs.visits') : t('jobs.steps')}>
          <StepLine label={t('jobs.steps')}>
            {line.map((step, i) => (
              <Step
                key={step.key}
                state={step.state}
                title={step.title}
                note={step.note}
                words={wordsOf(step)}
                last={i === line.length - 1}
              >
                {step.work.length === 0
                  ? null
                  : step.work.map((work) => (
                      <WorkRow
                        key={work.key}
                        records={records}
                        project={project}
                        work={work}
                        now={time}
                        onPress={() => {
                          open(work);
                        }}
                      />
                    ))}
              </Step>
            ))}
          </StepLine>
        </Section>
      )}
      <Section title={t('jobs.theSite')}>
        <Facts>
          <Fact label={t('jobs.place')}>
            {[site?.village, site?.tehsil, site?.district, site?.pin]
              .filter((part) => part != null)
              .join(', ') || t('jobs.noSite')}
          </Fact>
          <Fact label={t('jobs.mapPoint')}>
            {t(site?.lat == null || site.lng == null ? 'jobs.notOnFile' : 'jobs.onFile')}
          </Fact>
          <Fact label={t('jobs.manager')}>{project.managerName ?? t('jobs.noManager')}</Fact>
          <Fact label={t('jobs.customerPhone')}>
            {project.customerPhoneLast4 === null
              ? t('jobs.notOnFile')
              : t('jobs.phone', { last4: project.customerPhoneLast4 })}
          </Fact>
        </Facts>
        <Body muted>{t('jobs.callOffice')}</Body>
      </Section>
      <Question
        open={asked !== undefined}
        title={
          asked?.kind === 'step'
            ? t('jobs.askStep', { step: stepName(asked.step) })
            : t('jobs.askVisit')
        }
        detail={
          asked === undefined
            ? ''
            : asked.kind === 'step'
              ? t('jobs.askStepWhy')
              : visitDetail(records, asked.slot, time)
        }
        confirmLabel={t('jobs.askYes')}
        keepLabel={t('jobs.askNo')}
        pending={pending}
        onConfirm={confirm}
        onClose={() => {
          setAsked(undefined);
        }}
      />
    </Page>
  );
}

const ICONS = {
  survey: 'survey',
  checklist: 'checklist',
  delivery: 'dispatch',
  material: 'dispatch',
  signature: 'sign',
} as const;

function sectionOf(work: Work): JobSection {
  switch (work.kind) {
    case 'checklist':
      return { kind: 'checklist', stepKey: work.step.key };
    case 'delivery':
    case 'material':
      return { kind: 'material' };
    default:
      return { kind: work.kind };
  }
}

function moreLabel(work: Work): string {
  switch (work.kind) {
    case 'survey':
      return t(work.submitted ? 'jobs.readSurvey' : 'survey.title');
    case 'checklist':
      return checklistName(work.step);
    case 'delivery':
      return deliveryName(work.delivery);
    case 'material':
      return t('material.title');
    case 'signature':
      return t('signature.title');
  }
}

/** The place, the company the job is of and its number, under the customer. */
function underTitle(project: JobRecords['projects'][number], company: string | undefined): string {
  const place = project.village;
  const number = project.customerName === null ? undefined : whole(project.projectNo);
  const where =
    place !== null && company !== undefined
      ? t('jobs.placeFor', { place, company })
      : (place ?? (company === undefined ? undefined : t('jobs.for', { company })));
  return [where, number].filter((part) => part !== undefined).join('. ');
}

/** A step and where it stands, as a screen reader says it. */
const wordsOf = ({ state, title, note }: LineStep): string =>
  [title, note ?? (state === 'later' ? t('jobs.stepOpen') : undefined)]
    .filter((part) => part !== undefined)
    .join(', ');

const stepOfSlot = (records: JobRecords, slot: Slot) =>
  records.milestones.find((m) => m.id === slot.milestoneId);

/** What marking a visit done says to the office, with what the visit was for when that is known. */
function visitDetail(records: JobRecords, slot: Slot, now: Date): string {
  const what = visitName(slot, stepOfSlot(records, slot));
  const when = visitWhen(slot, now);
  return what === '' ? t('jobs.askVisitPlain', { when }) : t('jobs.askVisitWhy', { what, when });
}

const isMain = (next: NextWork, slot: Slot): boolean =>
  next.kind === 'visitDone' && next.slot.id === slot.id;

/** The person's visits to a job that have begun and are not done yet, oldest first. */
const startedVisits = (records: JobRecords, projectId: string, now: Date): Slot[] =>
  visitsLeft(records, projectId).filter((s) => Date.parse(s.startsAt) <= now.getTime());

/** What marks a visit done, by its day when that is not today. */
const markOf = (slot: Slot, now: Date): string =>
  dayKey(slot.startsAt) === dayKey(now)
    ? t('jobs.markVisitDone')
    : t('jobs.markVisitOfDone', { day: dayOf(slot.startsAt) });

function countOf(records: JobRecords, projectId: string, typed: SurveyDraft) {
  const survey = localSurvey(records, projectId);
  const total = SURVEY_FIELDS[survey.kind].length;
  return { done: total - surveyLeft(survey, typed).length, total };
}

/** The one main button: what `nextWork()` says is next, and nothing else. */
function mainOf(
  next: NextWork,
  now: Date,
  { onOpen, onAsk }: { onOpen: (section: JobSection) => void; onAsk: (asked: Asked) => void },
) {
  switch (next.kind) {
    case 'correct':
    case 'checklist':
      return (
        <Button
          label={t(next.kind === 'correct' ? 'jobs.main.correct' : 'jobs.main.checklist')}
          {...(next.kind === 'correct' ? { name: t('jobs.main.correctName') } : {})}
          onPress={() => {
            onOpen({ kind: 'checklist', stepKey: next.step.key });
          }}
        />
      );
    case 'arrival':
      return (
        <Button
          label={t('jobs.main.arrival')}
          onPress={() => {
            onOpen({ kind: 'material' });
          }}
        />
      );
    case 'survey':
    case 'signature':
      return (
        <Button
          label={t(`jobs.main.${next.kind}`)}
          onPress={() => {
            onOpen({ kind: next.kind });
          }}
        />
      );
    case 'visitDone':
      return (
        <Button
          icon="done"
          label={t('jobs.markVisitDone')}
          name={markOf(next.slot, now)}
          onPress={() => {
            onAsk({ kind: 'visit', slot: next.slot });
          }}
        />
      );
    case 'stepDone':
      return (
        <Button
          icon="done"
          label={t('jobs.markDone')}
          onPress={() => {
            onAsk({ kind: 'step', step: next.step });
          }}
        />
      );
    case 'closed':
    case 'waits':
      return undefined;
  }
}

/** What to do now, or whom the job waits for, in two lines at the top of the job. */
function NextBand({
  next,
  count,
  visit,
  now,
}: {
  next: NextWork;
  count: { done: number; total: number } | undefined;
  visit: Slot | undefined;
  now: Date;
}) {
  const passed = (slot: Slot) => dayKey(slot.startsAt) < dayKey(now);
  /** When the visit of this work is, or that its day has passed and it still asks to be marked. */
  const hours =
    visit === undefined
      ? undefined
      : passed(visit)
        ? t('jobs.band.visitPassed', { day: dayOf(visit.startsAt) })
        : t('jobs.band.hours', { start: hourOf(visit.startsAt), end: hourOf(visit.endsAt) });
  const lines = (...parts: (string | undefined)[]) =>
    parts.filter((part) => part !== undefined).join(' ');
  const you = (title: string, detail: string) => <Band tone="you" title={title} detail={detail} />;
  switch (next.kind) {
    case 'closed':
      return (
        <Band
          tone={next.state === 'on_hold' ? 'others' : 'plain'}
          title={t(`jobs.band.${next.state}`)}
          detail={next.reason ?? undefined}
        />
      );
    case 'correct':
      return (
        <Band
          tone="others"
          title={t('jobs.band.correct', { step: stepName(next.step) })}
          detail={next.reason ?? t('jobs.band.correctWhy')}
        />
      );
    case 'arrival': {
      const left = next.delivery.departedAt;
      return you(
        t('today.onTheWay'),
        left === null
          ? t('jobs.band.arrival')
          : lines(
              dayKey(left) === dayKey(now)
                ? t('jobs.band.leftToday', { time: hourOf(left) })
                : t('jobs.band.leftOn', { day: dayOf(left) }),
              t('jobs.band.arrival'),
            ),
      );
    }
    case 'survey':
      return you(t('jobs.band.survey'), lines(countWords(count), hours));
    case 'checklist':
      return you(
        t('jobs.band.checklist', { step: stepName(next.step) }),
        lines(countWords(count), hours),
      );
    case 'signature':
      return you(t('jobs.band.signature'), lines(t('jobs.band.signatureWhy'), hours));
    case 'visitDone':
      return passed(next.slot)
        ? you(
            t('jobs.band.visitOfDone', { day: dayOf(next.slot.startsAt) }),
            t('jobs.band.visitDoneWhy'),
          )
        : you(t('jobs.band.visitDone'), lines(t('jobs.band.visitDoneWhy'), hours));
    case 'stepDone':
      return you(
        t('jobs.band.stepDone', { step: stepName(next.step) }),
        t(next.checked ? 'jobs.band.stepChecked' : 'jobs.band.stepNoCheck'),
      );
    case 'waits': {
      const { for: whom } = next;
      if (whom.on === 'decision') {
        return (
          <Band
            tone="others"
            title={t('jobs.band.decision')}
            detail={t(whom.waiting ? 'jobs.band.decisionKept' : 'jobs.band.decisionWhy', {
              step: stepName(whom.step),
            })}
          />
        );
      }
      if (whom.on === 'visit') {
        return (
          <Band tone="plain" title={t('jobs.band.visit')} detail={visitWhen(whom.slot, now)} />
        );
      }
      return (
        <Band
          tone={whom.on === 'material' ? 'others' : 'plain'}
          title={t(`jobs.band.${whom.on}`)}
          detail={t(`jobs.band.${whom.on}Why`)}
        />
      );
    }
  }
}

const countWords = (count: { done: number; total: number } | undefined): string | undefined =>
  count === undefined
    ? undefined
    : t(count.done === 0 ? 'jobs.band.countNone' : 'jobs.band.count', count);
