import { ORCHESTRATOR_ACTION_TYPES } from '@shakti/contracts';
import { describe, expect, it } from 'vitest';
import { findCandidates, type CandidateFacts, type CandidateStep } from './candidates';

// The candidate finder (AG2, the run file's point 6): which proposals a project's records call
// for, before any model call, and never a second one for a step while the agent's first waits.

const ist = (at: string) => new Date(`${at}+05:30`);
const NOW = ist('2031-03-12T07:30:00');

const step = (
  position: number,
  key: string,
  state = 'open',
  doneAt: string | null = null,
): CandidateStep => ({
  id: `step-${key}`,
  key,
  title: null,
  position,
  state,
  doneAt: doneAt === null ? null : ist(doneAt),
});

function facts(
  over: Partial<CandidateFacts> = {},
  project: Partial<CandidateFacts['project']> = {},
): CandidateFacts {
  return {
    project: {
      projectId: 'p1',
      entityId: 1,
      state: 'active',
      flow: 'standard',
      ownerId: 'owner',
      createdAt: ist('2031-03-01T10:00:00'),
      stateChangedAt: ist('2031-03-01T10:00:00'),
      steps: [step(1, 'survey'), step(2, 'dispatch'), step(3, 'install')],
      ...project,
    },
    confirmedVisits: [],
    stepsWithVisit: new Set(),
    open: [],
    lastAlertAt: undefined,
    missing: [],
    requestOutcome: null,
    lastRequestAt: new Map(),
    ...over,
  };
}

describe('findCandidates', () => {
  it('proposes a visit for the current step waiting for one, and its alert once late', () => {
    expect(findCandidates(facts(), NOW)).toEqual({
      visit: { milestoneId: 'step-survey', stepKey: 'survey', stepTitle: null, daysWaited: 11 },
      sla: { milestoneId: 'step-survey', stepKey: 'survey', daysLate: 4, daysWaited: 11 },
    });
  });

  it('proposes no visit for a step with one proposed or booked, or its own still open', () => {
    expect(findCandidates(facts({ stepsWithVisit: new Set(['step-survey']) }), NOW).visit).toBe(
      undefined,
    );
    const open = [
      { actionType: ORCHESTRATOR_ACTION_TYPES.visit, milestoneId: 'step-survey', stepKey: null },
    ];
    expect(findCandidates(facts({ open }), NOW).visit).toBe(undefined);
    // An open suggestion for another step does not count.
    const other = [
      { actionType: ORCHESTRATOR_ACTION_TYPES.visit, milestoneId: 'step-install', stepKey: null },
    ];
    expect(findCandidates(facts({ open: other }), NOW).visit).toBeDefined();
  });

  it('holds a step with a confirmed visit to come, so no alert', () => {
    const visits = [{ milestoneId: 'step-survey', startsAt: ist('2031-03-14T10:00:00') }];
    const found = findCandidates(
      facts({ confirmedVisits: visits, stepsWithVisit: new Set(['step-survey']) }),
      NOW,
    );
    expect(found).toEqual({});
  });

  it('raises a late step again only after the repeat days, and not while its alert is open', () => {
    expect(findCandidates(facts({ lastAlertAt: ist('2031-03-10T07:30:00') }), NOW).sla).toBe(
      undefined,
    );
    expect(
      findCandidates(facts({ lastAlertAt: ist('2031-03-09T07:00:00') }), NOW).sla,
    ).toBeDefined();
    const open = [
      { actionType: ORCHESTRATOR_ACTION_TYPES.sla, milestoneId: 'step-survey', stepKey: null },
    ];
    expect(findCandidates(facts({ open }), NOW).sla).toBe(undefined);
  });

  it('asks for the current step’s missing documents, else the next step’s, when a request can go', () => {
    const missing = [
      { milestoneId: 'step-survey', stepKey: 'survey', keys: [] },
      { milestoneId: 'step-dispatch', stepKey: 'dispatch', keys: ['identity_proof' as const] },
    ];
    expect(findCandidates(facts({ missing, requestOutcome: 'queued' }), NOW).documents).toEqual({
      milestoneId: 'step-dispatch',
      stepKey: 'dispatch',
      missing: ['identity_proof'],
    });
    // The customer cannot be written to: nothing.
    for (const outcome of ['no_chat', 'opted_out', 'no_consent', 'no_template', null]) {
      expect(findCandidates(facts({ missing, requestOutcome: outcome }), NOW).documents).toBe(
        undefined,
      );
    }
    // Asked within the chase days, or its own suggestion still open: nothing.
    const asked = new Map([['dispatch', ist('2031-03-10T09:00:00')]]);
    expect(
      findCandidates(facts({ missing, requestOutcome: 'queued', lastRequestAt: asked }), NOW)
        .documents,
    ).toBe(undefined);
    const open = [
      { actionType: ORCHESTRATOR_ACTION_TYPES.documents, milestoneId: null, stepKey: 'dispatch' },
    ];
    expect(findCandidates(facts({ missing, requestOutcome: 'queued', open }), NOW).documents).toBe(
      undefined,
    );
    const longAgo = new Map([['dispatch', ist('2031-03-01T09:00:00')]]);
    expect(
      findCandidates(facts({ missing, requestOutcome: 'queued', lastRequestAt: longAgo }), NOW)
        .documents,
    ).toBeDefined();
  });

  it('proposes nothing for a project not in progress or with every step closed', () => {
    for (const state of ['on_hold', 'completed', 'cancelled']) {
      expect(findCandidates(facts({}, { state }), NOW)).toEqual({});
    }
    const closed = [
      step(1, 'survey', 'done', '2031-03-02T10:00:00'),
      step(2, 'install', 'skipped'),
    ];
    expect(findCandidates(facts({}, { steps: closed }), NOW)).toEqual({});
  });
});
