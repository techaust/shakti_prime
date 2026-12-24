import { istDay } from './schedule';

/**
 * The step clock of a project (AG2, docs/03-roadmap-appendix/phase6.md §5, the run file's point
 * 4): how long the project's current step has waited, in calendar days in India, and whether it
 * has run past its days. Pure: the Orchestrator's candidate finder and `projects.sla.alert` both
 * work it out from the same records, so the command checks again what the agent proposed.
 *
 * - The current step is the first open one by position; a project with none has no clock.
 * - It is current from the latest of the project's creation, the completion of the steps before
 *   it, and, for a project in progress, its last change of state (a resume after a hold). A
 *   skipped step records no time, so the clock runs on from the step before it.
 * - Only a project in progress is ever late: one on hold, completed or cancelled is not.
 * - A step with a confirmed visit still to come (today in India or later) is not late until the
 *   day after that visit.
 */

const DAY_MS = 86_400_000;

export interface ClockProject {
  state: string;
  createdAt: Date;
  /** When the project last changed state: its creation, a hold, a resume, an end. */
  stateChangedAt: Date;
}

export interface ClockStep {
  id: string;
  position: number;
  state: string;
  doneAt: Date | null;
}

/** A visit to one of the project's steps confirmed by a person and not cancelled. */
export interface ClockVisit {
  /** Null for a visit to a stage of the subsidy flow, which has no step. */
  milestoneId: string | null;
  startsAt: Date;
}

export interface StepClock {
  stepId: string;
  /** When the step became current. */
  since: Date;
  /** Whole calendar days in India from `since` to now. */
  daysWaited: number;
  /** A confirmed visit to the step is still to come, so it is not late yet. */
  visitPending: boolean;
  late: boolean;
  /** Days past `slaDays`; 0 when not late. */
  daysLate: number;
}

/** The project's current step: its first open one by position. */
export function currentStep<S extends ClockStep>(steps: readonly S[]): S | undefined {
  return [...steps]
    .filter((s) => s.state === 'open')
    .sort((a, b) => a.position - b.position)
    .at(0);
}

/** Calendar days in India from `from` to `to` (0 on the same day). */
export function istDaysBetween(from: Date, to: Date): number {
  const day = (at: Date) => Date.parse(`${istDay(at)}T00:00:00Z`) / DAY_MS;
  return day(to) - day(from);
}

/** When the current step became current. */
export function stepSince(
  project: ClockProject,
  steps: readonly ClockStep[],
  step: ClockStep,
): Date {
  let since = project.createdAt.getTime();
  for (const s of steps) {
    if (s.position < step.position && s.state === 'done' && s.doneAt !== null) {
      since = Math.max(since, s.doneAt.getTime());
    }
  }
  if (project.state === 'active') since = Math.max(since, project.stateChangedAt.getTime());
  return new Date(since);
}

/**
 * The clock of the project's current step at `now`, late past `slaDays` whole days; undefined when
 * no step is open.
 */
export function stepClock(
  project: ClockProject,
  steps: readonly ClockStep[],
  visits: readonly ClockVisit[],
  now: Date,
  slaDays: number,
): StepClock | undefined {
  const step = currentStep(steps);
  if (step === undefined) return undefined;
  const since = stepSince(project, steps, step);
  const daysWaited = Math.max(0, istDaysBetween(since, now));
  const today = istDay(now);
  const visitPending = visits.some((v) => v.milestoneId === step.id && istDay(v.startsAt) >= today);
  const late = project.state === 'active' && !visitPending && daysWaited > slaDays;
  return {
    stepId: step.id,
    since,
    daysWaited,
    visitPending,
    late,
    daysLate: late ? daysWaited - slaDays : 0,
  };
}
