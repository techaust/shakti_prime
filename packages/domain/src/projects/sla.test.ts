import { describe, expect, it } from 'vitest';
import { AGENT_DEFAULTS } from '../ai/agent-defaults';
import { commands } from '../command/registry';
import { projectStandardMachine } from '../state-machines/machines/project-standard';
import { currentStep, istDaysBetween, stepClock, type ClockStep } from './sla';

// The step clock (AG2, the run file's point 4) at each of its edges: a skipped step, a hold and
// resume, midnight in India, a confirmed visit still to come, a project not in progress, and a
// step an Executive named, which takes the one default every step has.

/** An instant from its time in India. */
const ist = (at: string) => new Date(`${at}+05:30`);
const DAYS = AGENT_DEFAULTS.orchestrator.stepSlaDays;

const project = (over: Partial<{ state: string; createdAt: Date; stateChangedAt: Date }> = {}) => ({
  state: 'active',
  createdAt: ist('2031-03-01T10:00:00'),
  stateChangedAt: ist('2031-03-01T10:00:00'),
  ...over,
});

const step = (position: number, state: string, doneAt: string | null = null): ClockStep => ({
  id: `step-${String(position)}`,
  position,
  state,
  doneAt: doneAt === null ? null : ist(doneAt),
});

describe('stepClock', () => {
  it('counts the first step from the project’s creation, in calendar days in India', () => {
    const steps = [step(1, 'open'), step(2, 'open')];
    const clock = stepClock(project(), steps, [], ist('2031-03-08T23:59:00'), DAYS);
    expect(clock).toMatchObject({ stepId: 'step-1', daysWaited: 7, late: false, daysLate: 0 });
    // The next day in India, a minute after midnight there (18:31 UTC the day before).
    const late = stepClock(project(), steps, [], ist('2031-03-09T00:01:00'), DAYS);
    expect(late).toMatchObject({ daysWaited: 8, late: true, daysLate: 1 });
  });

  it('counts a later step from the completion of the step before it', () => {
    const steps = [step(1, 'done', '2031-03-05T17:00:00'), step(2, 'open')];
    const clock = stepClock(project(), steps, [], ist('2031-03-13T09:00:00'), DAYS);
    expect(clock).toMatchObject({ stepId: 'step-2', daysWaited: 8, late: true, daysLate: 1 });
  });

  it('runs on through a skipped step, which records no time', () => {
    const steps = [step(1, 'done', '2031-03-02T12:00:00'), step(2, 'skipped'), step(3, 'open')];
    const clock = stepClock(project(), steps, [], ist('2031-03-10T12:00:00'), DAYS);
    expect(clock).toMatchObject({ stepId: 'step-3', daysWaited: 8, late: true });
  });

  it('starts again from a resume after a hold, and is never late on hold', () => {
    const steps = [step(1, 'open')];
    const held = project({ state: 'on_hold', stateChangedAt: ist('2031-03-03T10:00:00') });
    expect(stepClock(held, steps, [], ist('2031-04-30T10:00:00'), DAYS)).toMatchObject({
      late: false,
      daysLate: 0,
    });
    const resumed = project({ stateChangedAt: ist('2031-04-20T10:00:00') });
    expect(stepClock(resumed, steps, [], ist('2031-04-27T22:00:00'), DAYS)).toMatchObject({
      daysWaited: 7,
      late: false,
    });
    expect(stepClock(resumed, steps, [], ist('2031-04-28T00:30:00'), DAYS)).toMatchObject({
      daysWaited: 8,
      late: true,
    });
  });

  it('is never late for a completed or cancelled project', () => {
    for (const state of ['completed', 'cancelled']) {
      const clock = stepClock(
        project({ state }),
        [step(1, 'open')],
        [],
        ist('2032-01-01T10:00:00'),
        DAYS,
      );
      expect(clock?.late).toBe(false);
    }
  });

  it('waits for a confirmed visit still to come, until the day after it', () => {
    const steps = [step(1, 'open')];
    const visit = { milestoneId: 'step-1', startsAt: ist('2031-03-20T10:00:00') };
    const before = stepClock(project(), steps, [visit], ist('2031-03-15T10:00:00'), DAYS);
    expect(before).toMatchObject({ visitPending: true, late: false });
    const onTheDay = stepClock(project(), steps, [visit], ist('2031-03-20T23:00:00'), DAYS);
    expect(onTheDay).toMatchObject({ visitPending: true, late: false });
    const after = stepClock(project(), steps, [visit], ist('2031-03-21T00:10:00'), DAYS);
    expect(after).toMatchObject({ visitPending: false, late: true, daysWaited: 20 });
    // A visit to another step does not hold this one.
    const other = { milestoneId: 'step-2', startsAt: ist('2031-03-20T10:00:00') };
    expect(stepClock(project(), steps, [other], ist('2031-03-15T10:00:00'), DAYS)?.late).toBe(true);
  });

  it('gives a step an Executive named the same days as every other', () => {
    const named = { ...step(1, 'open'), key: 'portal_paperwork_custom' };
    const clock = stepClock(project(), [named], [], ist('2031-03-09T10:00:00'), DAYS);
    expect(clock).toMatchObject({ late: true, daysLate: 1 });
    expect(DAYS).toBe(7);
  });

  it('has no clock when no step is open', () => {
    expect(
      stepClock(project(), [step(1, 'done', '2031-03-02T10:00:00')], [], new Date(), DAYS),
    ).toBe(undefined);
  });
});

describe('currentStep and istDaysBetween', () => {
  it('takes the first open step by position, whatever the order given', () => {
    expect(
      currentStep([step(3, 'open'), step(1, 'done', '2031-03-02T10:00:00'), step(2, 'open')])?.id,
    ).toBe('step-2');
  });

  it('counts days at midnight in India, not in UTC', () => {
    // 23:00 and 00:30 in India the next day are one day apart, both on the same UTC date.
    expect(istDaysBetween(ist('2031-03-01T23:00:00'), ist('2031-03-02T00:30:00'))).toBe(1);
    // 05:00 and 23:00 in India on one day are the same day, on two UTC dates.
    expect(istDaysBetween(ist('2031-03-01T05:00:00'), ist('2031-03-01T23:00:00'))).toBe(0);
  });
});

describe('a step done', () => {
  it('is never opened again in J1, so the clock of the step after it never runs backwards', () => {
    // The one command that moves a step closes it; none reopens one.
    expect(Object.keys(commands).filter((n) => n.startsWith('projects.milestone.'))).toEqual([
      'projects.milestone.complete',
    ]);
    expect(
      Object.keys(commands).filter((n) => n.startsWith('projects.') && /reopen|undo/.test(n)),
    ).toEqual([]);
    expect(
      projectStandardMachine.transitions
        .filter((t) => t.event.startsWith('milestone.'))
        .map((t) => t.event),
    ).toEqual(['milestone.complete']);
  });
});
