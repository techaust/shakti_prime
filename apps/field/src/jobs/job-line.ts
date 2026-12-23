import { dayKey, dayOf } from '../dates';
import { t } from '../i18n';
import {
  arrivalState,
  checklistOf,
  localSurvey,
  stepsOf,
  stepState,
  waitingFor,
  type JobRecords,
} from './job-records';
import { stepName, visitName, visitWhen } from './names';
import { visitsLeft } from './next-work';

type Project = JobRecords['projects'][number];
type Step = ReturnType<typeof stepsOf>[number];
type Slot = JobRecords['slots'][number];

/** A piece of a job's work, which a press opens. */
export type Work =
  | { key: 'survey'; kind: 'survey'; submitted: boolean }
  | { key: string; kind: 'checklist'; step: Step }
  | { key: string; kind: 'delivery'; delivery: JobRecords['material'][number] }
  | { key: 'material'; kind: 'material' }
  | { key: 'signature'; kind: 'signature' };

/** A place on a job's line: a step of the project, or a visit of a job that has no steps. */
export interface LineStep {
  key: string;
  of: 'step' | 'visit';
  state: 'done' | 'open' | 'later';
  title: string;
  note: string | undefined;
  /** What of the job's work stands under it. */
  work: Work[];
}

const isDone = (records: JobRecords, slot: Slot): boolean =>
  slot.state === 'done' || visitWaits(records, slot);
const visitWaits = (records: JobRecords, slot: Slot): boolean =>
  waitingFor(records, 'projects.slot.done', (w) => w.recordId === slot.id).length > 0;

const slotsOf = (records: JobRecords, projectId: string): Slot[] =>
  records.slots
    .filter((s) => s.projectId === projectId)
    .sort((a, b) => a.startsAt.localeCompare(b.startsAt));

const deliveriesOf = (records: JobRecords, projectId: string) =>
  records.material
    .filter((m) => m.projectId === projectId)
    .sort((a, b) => a.dispatchNo - b.dispatchNo);

const surveyWork = (records: JobRecords, projectId: string): Work => {
  const survey = localSurvey(records, projectId);
  return {
    key: 'survey',
    kind: 'survey',
    submitted: survey.state === 'submitted' || survey.submitWaiting,
  };
};

/** The work of one step: the survey, its checklist, the deliveries or the signature. */
function workOfStep(records: JobRecords, project: Project, step: Step): Work[] {
  return [
    ...(step.key === 'survey' ? [surveyWork(records, project.id)] : []),
    ...(checklistOf(records, project.id, step.key) !== undefined
      ? [{ key: `checklist ${step.key}`, kind: 'checklist' as const, step }]
      : []),
    ...(step.key === 'dispatch'
      ? deliveriesOf(records, project.id).map((delivery) => ({
          key: delivery.id,
          kind: 'delivery' as const,
          delivery,
        }))
      : []),
    ...(step.key === 'handover' ? [{ key: 'signature' as const, kind: 'signature' as const }] : []),
  ];
}

/** When a step's visit is, or was, or that it is marked done and has not gone yet. */
function visitNote(records: JobRecords, slots: readonly Slot[], now: Date): string | undefined {
  const next = slots.find((s) => !isDone(records, s));
  if (next !== undefined) return visitWhen(next, now);
  const last = slots.at(-1);
  if (last === undefined) return undefined;
  if (visitWaits(records, last)) return t('jobs.visitDoneWaiting');
  return dayKey(last.startsAt) === dayKey(now)
    ? t('jobs.visitedToday')
    : t('jobs.visitedOn', { day: dayOf(last.startsAt) });
}

function doneNote(step: Step): string {
  if (step.state === 'skipped') return t('jobs.stepSkipped');
  if (step.state !== 'done') return t('jobs.stepWaiting');
  return step.doneAt === null
    ? t('jobs.stepDone')
    : t('jobs.stepDoneOn', { day: dayOf(step.doneAt) });
}

/**
 * A job's line: its own steps in their order, the first open one the present one, with the visit
 * and the work of each under it while there is something to do or to follow there; then the visits
 * that are for no step. A job without steps (the PM Surya Ghar scheme) shows its visits as the line.
 */
export function lineOf(records: JobRecords, project: Project, now: Date): LineStep[] {
  const steps = stepsOf(records, project.id);
  const slots = slotsOf(records, project.id);
  const open = steps.find((s) => s.state === 'open' && !s.waiting);
  const ofSteps = steps.map((step): LineStep => {
    const over = step.state !== 'open' || step.waiting;
    const visits = slots.filter((s) => s.milestoneId === step.id);
    const current = step.id === open?.id;
    const followed =
      visits.some((s) => !isDone(records, s)) ||
      stepState(records, project, step).inspections.length > 0 ||
      stepState(records, project, step).waiting;
    const work = workOfStep(records, project, step).filter((w) =>
      w.kind === 'delivery'
        ? current || onItsWay(records, project, w.delivery)
        : !over && (current || followed),
    );
    return {
      key: step.id,
      of: 'step',
      state: over ? 'done' : current ? 'open' : 'later',
      title: stepName(step),
      note: over ? doneNote(step) : visitNote(records, visits, now),
      work,
    };
  });
  const loose = slots.filter((s) => !steps.some((step) => step.id === s.milestoneId));
  const next = loose.find((s) => !isDone(records, s));
  const ofVisits = loose.map((slot): LineStep => {
    const done = isDone(records, slot);
    const name = visitName(slot, undefined);
    return {
      key: slot.id,
      of: 'visit',
      state: done ? 'done' : slot.id === next?.id ? 'open' : 'later',
      title: name === '' ? t('jobs.aVisit') : name,
      note: visitNote(records, [slot], now),
      work: !done && slot.subsidyStage === 'survey' ? [surveyWork(records, project.id)] : [],
    };
  });
  const line = [...ofSteps, ...ofVisits];
  // Material on its way is never out of sight, whatever the job's steps are called.
  const shown = new Set(line.flatMap((s) => s.work.map((w) => w.key)));
  const coming = deliveriesOf(records, project.id)
    .filter((d) => onItsWay(records, project, d) && !shown.has(d.id))
    .map((delivery) => ({ key: delivery.id, kind: 'delivery' as const, delivery }));
  const present = line.find((s) => s.state === 'open') ?? line[0];
  present?.work.push(...coming);
  return line;
}

const onItsWay = (
  records: JobRecords,
  project: Project,
  delivery: JobRecords['material'][number],
): boolean => arrivalState(records, project, delivery).canRecord;

/**
 * Whether the customer can be asked to sign: the work they accept is there, so the job has come to
 * its handover, or the office asked for it before, by a visit booked for that step, which is the
 * only way the phone knows of. One taken already is always there to be read.
 */
function canSign(records: JobRecords, project: Project): boolean {
  const steps = stepsOf(records, project.id);
  const handover = steps.find((s) => s.key === 'handover');
  if (handover === undefined) return false;
  return (
    handover.state !== 'open' ||
    handover.id === steps.find((s) => s.state === 'open' && !s.waiting)?.id ||
    handover.waiting ||
    visitsLeft(records, project.id).some((s) => s.milestoneId === handover.id) ||
    records.signatures.some((s) => s.projectId === project.id)
  );
}

/** Everything of a job that can be opened, to be filled or to be read, in the order of the work. */
export function workOfJob(records: JobRecords, project: Project): Work[] {
  const steps = stepsOf(records, project.id);
  return [
    surveyWork(records, project.id),
    ...steps.flatMap((step) =>
      workOfStep(records, project, step).filter((w) => w.kind === 'checklist'),
    ),
    ...(deliveriesOf(records, project.id).length > 0
      ? [{ key: 'material' as const, kind: 'material' as const }]
      : []),
    ...(canSign(records, project)
      ? [{ key: 'signature' as const, kind: 'signature' as const }]
      : []),
  ];
}
