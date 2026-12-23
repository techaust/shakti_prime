import type { SyncChecklistRecord } from '@shakti/contracts';
import { dayKey } from '../dates';
import {
  arrivalState,
  checklistOf,
  localSurvey,
  stepsOf,
  stepState,
  waitingFor,
} from './job-records';
import type { JobRecords, WithId } from './job-records';

type Step = ReturnType<typeof stepsOf>[number];
type Slot = JobRecords['slots'][number];
type Project = JobRecords['projects'][number];

/** The work of a step or a visit that is done on the phone, at the site. */
export type SiteWork =
  | { kind: 'survey' }
  | { kind: 'checklist'; step: Step; items: WithId<SyncChecklistRecord>['items'] }
  | { kind: 'signature' };

/** Whom or what a job waits for when nothing on it is the engineer's to do. */
export type WaitsFor =
  /** A checklist of the step is at the office for its sign-off, or still `waiting` to go there. */
  | { on: 'decision'; step: Step; waiting: boolean }
  /** The step is the material's, and none has left the store. */
  | { on: 'material' }
  /** A visit is booked, and it has not started. */
  | { on: 'visit'; slot: Slot }
  /** Everything of the job the phone knows is done. */
  | { on: 'office' };

export type NextWork =
  | { kind: 'closed'; state: 'on_hold' | 'completed' | 'cancelled'; reason: string | null }
  | { kind: 'correct'; step: Step; reason: string | null }
  | { kind: 'arrival'; delivery: JobRecords['material'][number] }
  | SiteWork
  | { kind: 'visitDone'; slot: Slot }
  /** `checked`: its checklist is signed off; else it has none. */
  | { kind: 'stepDone'; step: Step; checked: boolean }
  | { kind: 'waits'; for: WaitsFor };

/** What is still to do at the site for a step, or undefined when its work is done or sent. */
function workOf(records: JobRecords, project: Project, step: Step): SiteWork | undefined {
  if (step.state !== 'open' || step.waiting) return undefined;
  if (step.key === 'survey' && surveyIsOpen(records, project)) return { kind: 'survey' };
  const checklist = checklistOf(records, project.id, step.key);
  if (checklist !== undefined && stepState(records, project, step).canFill) {
    return { kind: 'checklist', step, items: checklist.items };
  }
  if (step.key === 'handover' && signedOnPhone(records, project.id) === undefined) {
    return { kind: 'signature' };
  }
  return undefined;
}

/** The newest signature taken on this phone that the office has not refused. */
export const signedOnPhone = (records: JobRecords, projectId: string) =>
  records.signatures.find((s) => s.projectId === projectId && s.state !== 'toCheck');

function surveyIsOpen(records: JobRecords, project: Project): boolean {
  const survey = localSurvey(records, project.id);
  return survey.state === 'open' && !survey.submitWaiting;
}

const signedOff = (records: JobRecords, project: Project, step: Step): boolean =>
  checklistOf(records, project.id, step.key) === undefined ||
  stepState(records, project, step).inspections.some((i) => i.state === 'signed_off');

/** The checklists of a job that came back and can be corrected, in the order of its steps. */
export function sentBack(
  records: JobRecords,
  project: Project,
): { step: Step; reason: string | null }[] {
  return stepsOf(records, project.id).flatMap((step) => {
    const { inspections, canFill } = stepState(records, project, step);
    const last = inspections[0];
    return canFill &&
      last?.state === 'rejected' &&
      checklistOf(records, project.id, step.key) !== undefined
      ? [{ step, reason: last.rejectReason }]
      : [];
  });
}

/** The deliveries to a job that have left the store and whose arrival can be recorded. */
export function onTheWay(records: JobRecords, project: Project): JobRecords['material'] {
  return deliveriesOf(records, project).filter((d) => arrivalState(records, project, d).canRecord);
}

/** A person's visits to a job that are not done yet, nor marked so on the phone, oldest first. */
export const visitsLeft = (records: JobRecords, projectId: string): Slot[] =>
  records.slots
    .filter((s) => s.projectId === projectId && s.state !== 'done')
    .filter(
      (s) => waitingFor(records, 'projects.slot.done', (w) => w.recordId === s.id).length === 0,
    )
    .sort((a, b) => a.startsAt.localeCompare(b.startsAt));

/** Those of a day that has passed: each still asks to be marked done. */
export const passedVisits = (records: JobRecords, projectId: string, now: Date): Slot[] =>
  visitsLeft(records, projectId).filter((s) => dayKey(s.startsAt) < dayKey(now));

/** The present visit of a job: today's first one, else the oldest of a day that has passed. */
export const presentVisit = (records: JobRecords, projectId: string, now: Date): Slot | undefined =>
  visitsLeft(records, projectId).find((s) => dayKey(s.startsAt) === dayKey(now)) ??
  passedVisits(records, projectId, now)[0];

const deliveriesOf = (records: JobRecords, project: Project): JobRecords['material'] =>
  records.material
    .filter((m) => m.projectId === project.id)
    .sort((a, b) => a.dispatchNo - b.dispatchNo);

/**
 * What to do next on a job: the one answer behind the job's band, its main button and the line of
 * its visit on Today. The first that is true wins (docs/runs/phase7/vs-field.md point 8):
 *
 * 1. the job is on hold, finished or cancelled: nothing to do, and why;
 * 2. a checklist was sent back: correct it;
 * 3. material is on its way: record its arrival;
 * 4. the open step's own work, then that of the present visit when it is for another step; the
 *    present visit is today's, else the oldest of a day that has passed and is not marked done;
 * 5. that visit has started and its work is sent: mark the visit done. One of a day that has
 *    passed comes before the open step's work, unless there is a visit today;
 * 6. the open step's check is signed off, or it has none: mark the step done;
 * 7. else whom or what the job waits for.
 *
 * It never offers what the office would refuse for a reason the phone can see: a visit before it
 * starts, a step whose check is not signed off, anything on a job that is not in progress. A step
 * is not offered as done either while a visit for it is still ahead, or, for the material's own
 * step, before any material has arrived. A job of the PM Surya Ghar scheme has visits and no steps.
 */
export function nextWork(records: JobRecords, projectId: string, now: Date): NextWork | undefined {
  const project = records.projects.find((p) => p.id === projectId);
  if (project === undefined) return undefined;
  if (project.state !== 'active') {
    const reason = project.state === 'on_hold' ? project.holdReason : project.cancelReason;
    return { kind: 'closed', state: project.state, reason };
  }

  const [back] = sentBack(records, project);
  if (back !== undefined) return { kind: 'correct', ...back };
  const [delivery] = onTheWay(records, project);
  if (delivery !== undefined) return { kind: 'arrival', delivery };

  const steps = stepsOf(records, projectId);
  const open = steps.find((s) => s.state === 'open' && !s.waiting);
  const own = open === undefined ? undefined : workOf(records, project, open);
  const ahead = visitsLeft(records, projectId);
  const [passed] = passedVisits(records, projectId, now);
  const present = presentVisit(records, projectId, now);
  const workOfVisit = (visit: Slot): SiteWork | undefined => {
    const step = steps.find((s) => s.id === visit.milestoneId);
    if (step !== undefined) return workOf(records, project, step);
    return visit.subsidyStage === 'survey' && surveyIsOpen(records, project)
      ? { kind: 'survey' }
      : undefined;
  };
  if (passed !== undefined && passed === present && workOfVisit(passed) === undefined) {
    return { kind: 'visitDone', slot: passed };
  }
  if (own !== undefined) return own;
  for (const visit of [present, passed]) {
    if (visit === undefined) continue;
    const work = workOfVisit(visit);
    if (work !== undefined) return work;
    if (Date.parse(visit.startsAt) <= now.getTime()) return { kind: 'visitDone', slot: visit };
  }

  const coming = ahead.find((s) => Date.parse(s.startsAt) > now.getTime());
  if (open !== undefined) {
    if (!signedOff(records, project, open)) {
      const { waiting } = stepState(records, project, open);
      return { kind: 'waits', for: { on: 'decision', step: open, waiting } };
    }
    if (open.key === 'dispatch' && deliveriesOf(records, project).length === 0) {
      return { kind: 'waits', for: { on: 'material' } };
    }
    const itsVisit = ahead.find(
      (s) => s.milestoneId === open.id && Date.parse(s.startsAt) > now.getTime(),
    );
    if (itsVisit !== undefined) return { kind: 'waits', for: { on: 'visit', slot: itsVisit } };
    const checked = checklistOf(records, project.id, open.key) !== undefined;
    return { kind: 'stepDone', step: open, checked };
  }
  return {
    kind: 'waits',
    for: coming === undefined ? { on: 'office' } : { on: 'visit', slot: coming },
  };
}
