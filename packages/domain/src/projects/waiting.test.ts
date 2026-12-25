import type { ProjectWaitingKind, SubsidyStage } from '@shakti/contracts';
import { describe, expect, it } from 'vitest';
import {
  needsAttention,
  nextVisit,
  projectWaiting,
  type ProjectFacts,
  type WaitingViewer,
  type WaitingVisit,
} from './waiting';

const NOW = new Date('2026-12-23T06:30:00Z'); // 12:00 in India
const SLA = 7;
const hoursAgo = (n: number) => new Date(NOW.getTime() - n * 3_600_000);
const daysAgo = (n: number) => hoursAgo(24 * n);

const ME = '00000000-0000-7000-8000-000000000001';
const OTHER = '00000000-0000-7000-8000-000000000002';

const MANAGER: WaitingViewer = {
  id: ME,
  write: true,
  writeCompany: true,
  filePapers: true,
  approve: true,
  signOff: true,
  schedule: true,
};
/** A Field Engineer on the project: writes their own, decides and books nothing. */
const ENGINEER: WaitingViewer = {
  ...MANAGER,
  writeCompany: false,
  approve: false,
  signOff: false,
  schedule: false,
};
/** Accounts, and a Lead Converter: read the project and change nothing of it. */
const READER: WaitingViewer = { ...ENGINEER, write: false, filePapers: false };

/** The step's visit was made, so nothing about a visit is asked. */
const MADE: WaitingVisit = {
  id: 'made',
  who: 'Asha Engineer',
  startsAt: daysAgo(2),
  endsAt: hoursAgo(46),
  state: 'done',
  forStep: true,
  stepOver: false,
};
const visit = (state: 'proposed' | 'confirmed', from: number, forStep = true): WaitingVisit => ({
  id: `${state}${String(from)}`,
  who: 'Asha Engineer',
  startsAt: new Date(NOW.getTime() + from * 3_600_000),
  endsAt: new Date(NOW.getTime() + (from + 2) * 3_600_000),
  state,
  forStep,
  stepOver: false,
});

/** A pump project at its installation, three days in, the visit made and nothing owed. */
function pump(over: Partial<ProjectFacts> = {}): ProjectFacts {
  return {
    state: 'active',
    flow: 'standard',
    holdReason: null,
    createdAt: daysAgo(30),
    stateChangedAt: daysAgo(30),
    stage: null,
    step: { id: 'step', key: 'install', position: 3 },
    lastStepDoneAt: daysAgo(3),
    gate: null,
    loadMissing: false,
    check: null,
    checkOwed: false,
    toFile: null,
    missingPapers: [],
    askedToday: null,
    visits: [MADE],
    goods: null,
    ...over,
  };
}

/** A rooftop at a stage, three days in, the visit made and nothing owed. */
function rooftop(key: SubsidyStage, over: Partial<ProjectFacts> = {}): ProjectFacts {
  return pump({
    flow: 'surya_ghar',
    step: null,
    lastStepDoneAt: null,
    stage: { key, changedAt: daysAgo(3) },
    ...over,
  });
}

const gate = (
  state: 'pending' | 'submitted' | 'approved' | 'rejected',
  over: Partial<NonNullable<ProjectFacts['gate']>> = {},
): NonNullable<ProjectFacts['gate']> => ({
  key: 'feasibility',
  state,
  changedAt: daysAgo(1),
  submittedAt: state === 'pending' ? null : daysAgo(2),
  submittedBy: state === 'pending' ? null : OTHER,
  submittedByName: state === 'pending' ? null : 'Ravi Manager',
  handedInOn: state === 'pending' ? null : '2026-12-20',
  rejectionReason: state === 'rejected' ? 'The bill is not clear' : null,
  ...over,
});

const check = (
  state: 'submitted' | 'rejected',
  submittedBy = OTHER,
): NonNullable<ProjectFacts['check']> => ({
  state,
  submittedAt: daysAgo(2),
  submittedBy,
  submittedByName: 'Asha Engineer',
  decidedAt: state === 'rejected' ? daysAgo(1) : null,
  rejectReason: state === 'rejected' ? 'The earth pit is open' : null,
});

const TO_FILE = { count: 2, since: hoursAgo(5) };
const MISSING = ['electricity_bill', 'site_photos'] as const;
/** The customer's alone: once asked for, nothing of the step is ours. */
const CUSTOMERS = ['electricity_bill'] as const;
const ASKED = { at: hoursAgo(2), outcome: 'queued' } as const;

const wait = (facts: ProjectFacts, viewer: WaitingViewer = MANAGER) =>
  projectWaiting(facts, viewer, NOW, SLA);
const answer = (facts: ProjectFacts, viewer: WaitingViewer = MANAGER) => {
  const { kind, turn, action } = wait(facts, viewer).waiting;
  return { kind, turn, action };
};

describe('what a project waits for: every row of the table, for a pump and for a rooftop', () => {
  it('an approval was sent back: the reason, and Put it right', () => {
    const w = wait(rooftop('feasibility', { gate: gate('rejected') })).waiting;
    expect(w).toMatchObject({
      kind: 'approval_returned',
      turn: 'ours',
      action: 'put_right',
      gate: 'feasibility',
      reason: 'The bill is not clear',
      since: daysAgo(1).toISOString(),
    });
  });

  it('a check was sent back: what to put right', () => {
    expect(wait(pump({ check: check('rejected') })).waiting).toMatchObject({
      kind: 'check_returned',
      turn: 'ours',
      action: 'open',
      reason: 'The earth pit is open',
      since: daysAgo(1).toISOString(),
    });
  });

  it('a check waits for its sign-off: who filled it in, and when', () => {
    expect(wait(pump({ check: check('submitted') })).waiting).toMatchObject({
      kind: 'check_to_sign',
      turn: 'ours',
      action: 'sign_off',
      by: 'Asha Engineer',
      since: daysAgo(2).toISOString(),
      own: false,
    });
  });

  it.each([
    ['pump', pump({ toFile: TO_FILE })] as const,
    ['rooftop', rooftop('survey', { toFile: TO_FILE })] as const,
  ])('papers came in and wait to be filed: %s', (_, facts) => {
    expect(wait(facts).waiting).toMatchObject({
      kind: 'papers_to_file',
      turn: 'ours',
      action: 'file_papers',
      toFile: 2,
      since: TO_FILE.since.toISOString(),
    });
  });

  it.each([
    ['pump', pump({ missingPapers: MISSING })] as const,
    ['rooftop', rooftop('agreement', { missingPapers: MISSING })] as const,
  ])('papers are missing and nobody asked today: %s', (_, facts) => {
    expect(wait(facts).waiting).toMatchObject({
      kind: 'papers_missing',
      turn: 'ours',
      action: 'ask',
      papers: MISSING,
      askOutcome: null,
    });
  });

  it('today’s ask did not go out: still ours, why, and no second ask today', () => {
    const facts = pump({
      missingPapers: CUSTOMERS,
      askedToday: { at: hoursAgo(2), outcome: 'no_consent' },
    });
    expect(wait(facts).waiting).toMatchObject({
      kind: 'papers_missing',
      turn: 'ours',
      action: null,
      askOutcome: 'no_consent',
    });
  });

  it('an approval can be sent', () => {
    expect(wait(rooftop('feasibility', { gate: gate('pending') })).waiting).toMatchObject({
      kind: 'approval_to_send',
      turn: 'ours',
      action: 'send',
      gate: 'feasibility',
    });
  });

  it('the customer is asked for the customer’s papers only; with none of those, they are filed', () => {
    expect(wait(pump({ missingPapers: MISSING })).waiting).toMatchObject({
      action: 'ask',
      papers: MISSING,
      fromCustomer: ['electricity_bill'],
    });
    const ours = pump({ missingPapers: ['site_photos', 'commissioning_report'] });
    for (const facts of [ours, { ...ours, askedToday: ASKED }]) {
      expect(wait(facts).waiting).toMatchObject({
        kind: 'papers_missing',
        turn: 'ours',
        action: 'file_missing',
        papers: ['site_photos', 'commissioning_report'],
        fromCustomer: [],
      });
    }
    expect(answer(ours, { ...ENGINEER, filePapers: false })).toMatchObject({
      kind: 'papers_missing',
      action: null,
    });
    expect(answer(ours, READER).action).toBeNull();
  });

  it('the load is entered before the feasibility’s papers are sent, and after they are filed', () => {
    const facts = rooftop('feasibility', { gate: gate('pending'), loadMissing: true });
    expect(answer(facts)).toEqual({ kind: 'load_missing', turn: 'ours', action: 'enter_load' });
    expect(answer(facts, READER).action).toBeNull();
    expect(answer({ ...facts, missingPapers: ['sanctioned_load_letter'] })).toEqual({
      kind: 'papers_missing',
      turn: 'ours',
      action: 'file_missing',
    });
    expect(answer({ ...facts, loadMissing: false }).kind).toBe('approval_to_send');
    expect(answer({ ...facts, gate: gate('submitted') }).kind).toBe('with_authority');
  });

  it('a visit kept for a step that is over asks nothing', () => {
    const over = { ...visit('proposed', 24, false), stepOver: true };
    expect(answer(pump({ visits: [MADE, over] })).kind).toBe('step_ready');
    expect(answer(rooftop('installation', { visits: [MADE, over] })).kind).toBe('step_ready');
    // One for a step still to come is confirmed, as one for this step is.
    expect(answer(pump({ visits: [MADE, { ...over, stepOver: false }] })).kind).toBe(
      'visit_to_confirm',
    );
  });

  it.each([
    ['pump', pump({ visits: [visit('proposed', 24)] })] as const,
    ['rooftop', rooftop('installation', { visits: [visit('proposed', 24)] })] as const,
  ])('a time is kept and not confirmed: %s', (_, facts) => {
    const w = wait(facts).waiting;
    expect(w).toMatchObject({ kind: 'visit_to_confirm', turn: 'ours', action: 'confirm_visit' });
    expect(w.visit).toMatchObject({ state: 'proposed', who: 'Asha Engineer' });
  });

  it.each([
    ['pump', pump({ visits: [] })] as const,
    ['rooftop at its survey', rooftop('survey', { visits: [] })] as const,
    ['rooftop at its quality check', rooftop('qc', { visits: [] })] as const,
    // A visit already booked for a later step is not this step's.
    ['pump with a later visit', pump({ visits: [visit('confirmed', 48, false)] })] as const,
    // Nobody confirmed it, and its time has passed.
    ['pump with a time gone by', pump({ visits: [visit('proposed', -24)] })] as const,
  ])('the step needs a visit and none is booked: %s', (_, facts) => {
    expect(answer(facts)).toEqual({ kind: 'visit_to_book', turn: 'ours', action: 'book_visit' });
  });

  it.each([['load_enhancement'] as const, ['agreement'] as const])(
    'a rooftop stage with no work at the site asks for no visit: %s',
    (stage) => {
      expect(answer(rooftop(stage, { visits: [] })).kind).toBe('step_ready');
    },
  );

  it('the visit is made and the step’s check is not filled in', () => {
    expect(answer(pump({ checkOwed: true }))).toEqual({
      kind: 'check_to_fill',
      turn: 'ours',
      action: 'open',
    });
  });

  it('the step can be closed, or the project finished', () => {
    expect(answer(pump())).toEqual({ kind: 'step_ready', turn: 'ours', action: 'complete' });
    expect(answer(rooftop('survey'))).toEqual({
      kind: 'step_ready',
      turn: 'ours',
      action: 'complete',
    });
    expect(answer(pump({ step: null, visits: [] }))).toEqual({
      kind: 'project_ready',
      turn: 'ours',
      action: 'complete',
    });
    // A confirmed visit whose time has passed counts as made.
    expect(answer(pump({ visits: [visit('confirmed', -24)] })).kind).toBe('step_ready');
  });

  it('a rooftop whose subsidy steps are not started', () => {
    expect(answer(rooftop('survey', { stage: null, visits: [] }))).toEqual({
      kind: 'flow_to_start',
      turn: 'ours',
      action: 'start_flow',
    });
  });

  it('the electricity company or the portal has our papers', () => {
    const w = wait(rooftop('feasibility', { gate: gate('submitted') })).waiting;
    expect(w).toMatchObject({
      kind: 'with_authority',
      turn: 'others',
      action: 'record_answer',
      gate: 'feasibility',
      handedInOn: '2026-12-20',
      since: daysAgo(2).toISOString(),
      by: 'Ravi Manager',
    });
  });

  it.each([
    ['pump', pump({ missingPapers: CUSTOMERS, askedToday: ASKED })] as const,
    ['rooftop', rooftop('agreement', { missingPapers: CUSTOMERS, askedToday: ASKED })] as const,
  ])('the customer was asked for papers: %s', (_, facts) => {
    expect(wait(facts).waiting).toMatchObject({
      kind: 'customer_asked',
      turn: 'others',
      action: null,
      papers: ['electricity_bill'],
      since: ASKED.at.toISOString(),
    });
  });

  it('a paper of our own is ours still after the customer was asked for theirs', () => {
    const facts = pump({ missingPapers: MISSING, askedToday: ASKED });
    expect(wait(facts).waiting).toMatchObject({
      kind: 'papers_missing',
      turn: 'ours',
      action: 'file_missing',
      papers: MISSING,
      fromCustomer: CUSTOMERS,
      askOutcome: null,
    });
    // Whoever does not file papers reads whose it is; an ask that did not go out is said too.
    expect(answer(facts, { ...ENGINEER, filePapers: false }).action).toBeNull();
    const failed = { ...facts, askedToday: { at: hoursAgo(2), outcome: 'no_consent' as const } };
    expect(wait(failed).waiting).toMatchObject({
      action: 'file_missing',
      askOutcome: 'no_consent',
    });
  });

  it.each([
    ['pump', pump({ visits: [visit('confirmed', 24)] })] as const,
    ['rooftop', rooftop('installation', { visits: [visit('confirmed', 24)] })] as const,
  ])('a visit is booked: %s', (_, facts) => {
    const w = wait(facts).waiting;
    expect(w).toMatchObject({ kind: 'visit_booked', turn: 'others', action: null });
    expect(w.visit).toMatchObject({ who: 'Asha Engineer', state: 'confirmed' });
  });

  it.each(['waiting', 'on_the_way'] as const)(
    'the dispatch step waits for the goods, never for a visit: %s',
    (goods) => {
      const step = { id: 'step', key: 'dispatch', position: 2 };
      for (const facts of [
        pump({ step, goods, visits: [], checkOwed: true }),
        rooftop('material', { goods, visits: [] }),
      ]) {
        expect(wait(facts).waiting).toMatchObject({
          kind: 'goods',
          turn: 'others',
          action: null,
          goods,
        });
      }
      const arrived = pump({ step, goods: 'arrived', visits: [] });
      expect(answer(arrived).kind).toBe('step_ready');
      expect(answer({ ...arrived, checkOwed: true }).kind).toBe('check_to_fill');
      expect(answer(rooftop('material', { goods: 'arrived', visits: [] })).kind).toBe('step_ready');
    },
  );

  it('the subsidy is on its way to the customer', () => {
    expect(answer(rooftop('dbt_tracking', { visits: [] }))).toEqual({
      kind: 'subsidy',
      turn: 'others',
      action: 'record_subsidy',
    });
  });

  it('a project on hold says its reason and waits for nobody', () => {
    const facts = pump({
      state: 'on_hold',
      holdReason: 'The customer is travelling',
      stateChangedAt: daysAgo(20),
      check: check('submitted'),
      missingPapers: MISSING,
    });
    const w = wait(facts);
    expect(w.waiting).toMatchObject({
      kind: 'on_hold',
      turn: 'held',
      action: 'resume',
      reason: 'The customer is travelling',
      since: daysAgo(20).toISOString(),
    });
    expect(w).toMatchObject({ daysWaited: 20, late: false, daysLate: 0 });
    expect(needsAttention(w)).toBe(false);
  });
});

describe('the order between two that are both true', () => {
  /**
   * Everything that can hold at once, each entry the one the order puts first; taking its cause away
   * leaves the next.
   */
  it('a pump goes down the table one cause at a time', () => {
    let facts = pump({
      check: check('submitted'),
      toFile: TO_FILE,
      missingPapers: MISSING,
      visits: [visit('proposed', 24, false)],
      checkOwed: true,
    });
    const seen: ProjectWaitingKind[] = [];
    const next = (over: Partial<ProjectFacts>) => {
      seen.push(answer(facts).kind);
      facts = { ...facts, ...over };
    };
    next({ check: null });
    next({ toFile: null });
    next({ askedToday: ASKED });
    next({ visits: [] });
    next({ visits: [MADE] });
    next({ checkOwed: false });
    next({ missingPapers: CUSTOMERS });
    next({ missingPapers: [], askedToday: null, visits: [visit('confirmed', 24)] });
    next({ visits: [MADE] });
    next({});
    expect(seen).toEqual([
      'check_to_sign',
      'papers_to_file',
      'papers_missing',
      'visit_to_confirm',
      'visit_to_book',
      'check_to_fill',
      'papers_missing',
      'customer_asked',
      'visit_booked',
      'step_ready',
    ]);
  });

  it('a rooftop goes down the table one cause at a time', () => {
    let facts = rooftop('net_metering', {
      gate: gate('rejected', { key: 'net_metering' }),
      check: check('rejected'),
      toFile: TO_FILE,
      missingPapers: MISSING,
      visits: [visit('proposed', 24)],
    });
    const seen: ProjectWaitingKind[] = [];
    const next = (over: Partial<ProjectFacts>) => {
      seen.push(answer(facts).kind);
      facts = { ...facts, ...over };
    };
    next({ gate: gate('pending', { key: 'net_metering' }) });
    next({ check: null });
    next({ toFile: null });
    next({ missingPapers: [] });
    next({ gate: gate('submitted', { key: 'net_metering' }) });
    next({ visits: [] });
    next({ visits: [visit('confirmed', 24)], missingPapers: CUSTOMERS, askedToday: ASKED });
    next({ gate: gate('pending', { key: 'net_metering' }) });
    next({});
    expect(seen).toEqual([
      'approval_returned',
      'check_returned',
      'papers_to_file',
      'papers_missing',
      'approval_to_send',
      'visit_to_confirm',
      'visit_to_book',
      'with_authority',
      'customer_asked',
    ]);
  });
});

describe('who may act', () => {
  it('whoever sent an approval or filled in a check gets no button for it', () => {
    const sent = rooftop('feasibility', { gate: gate('submitted', { submittedBy: ME }) });
    expect(wait(sent).waiting).toMatchObject({ kind: 'with_authority', own: true, action: null });
    const filled = pump({ check: check('submitted', ME) });
    expect(wait(filled).waiting).toMatchObject({ kind: 'check_to_sign', own: true, action: null });
  });

  it('an engineer on the project keeps the work and loses the decisions', () => {
    const action = (facts: ProjectFacts) => answer(facts, ENGINEER).action;
    expect(action(pump({ missingPapers: MISSING }))).toBe('ask');
    expect(action(pump({ toFile: TO_FILE }))).toBe('file_papers');
    expect(action(pump({ check: check('rejected') }))).toBe('open');
    expect(action(pump())).toBe('complete');
    expect(action(rooftop('feasibility', { gate: gate('pending') }))).toBe('send');
    expect(action(pump({ check: check('submitted') }))).toBeNull();
    expect(action(rooftop('feasibility', { gate: gate('submitted') }))).toBeNull();
    expect(action(pump({ visits: [] }))).toBeNull();
    expect(action(pump({ visits: [visit('proposed', 24)] }))).toBeNull();
    expect(action(pump({ step: null }))).toBeNull();
    // A rooftop's quality check is signed by whoever signs off checks.
    expect(action(rooftop('qc'))).toBeNull();
    expect(action(rooftop('dbt_tracking'))).toBeNull();
    expect(action(pump({ state: 'on_hold' }))).toBeNull();
    expect(action(rooftop('survey', { stage: null }))).toBeNull();
  });

  it('a reader gets the words of every kind without a button', () => {
    for (const facts of [
      pump(),
      pump({ missingPapers: MISSING }),
      pump({ toFile: TO_FILE }),
      pump({ check: check('rejected') }),
      pump({ check: check('submitted') }),
      pump({ checkOwed: true }),
      pump({ visits: [] }),
      pump({ step: null }),
      rooftop('feasibility', { gate: gate('rejected') }),
      rooftop('feasibility', { gate: gate('pending') }),
      rooftop('feasibility', { gate: gate('submitted') }),
    ]) {
      expect(answer(facts, READER).action, answer(facts, READER).kind).toBeNull();
    }
  });
});

describe('how long, and whether that is late', () => {
  it('a pump’s step is late past its days, by the clock of the late-step alerts', () => {
    expect(wait(pump({ lastStepDoneAt: daysAgo(7) }))).toMatchObject({
      daysWaited: 7,
      late: false,
      daysLate: 0,
    });
    expect(wait(pump({ lastStepDoneAt: daysAgo(10) }))).toMatchObject({
      daysWaited: 10,
      late: true,
      daysLate: 3,
    });
    // The first step counts from the project's start, and one that went on from that day.
    expect(wait(pump({ lastStepDoneAt: null })).daysWaited).toBe(30);
    expect(wait(pump({ lastStepDoneAt: null, stateChangedAt: daysAgo(2) })).daysWaited).toBe(2);
  });

  it('a confirmed visit still to come holds the clock; one of another step does not', () => {
    const lastStepDoneAt = daysAgo(10);
    expect(wait(pump({ lastStepDoneAt, visits: [visit('confirmed', 24)] })).late).toBe(false);
    expect(wait(pump({ lastStepDoneAt, visits: [MADE, visit('confirmed', 24, false)] })).late).toBe(
      true,
    );
    expect(wait(pump({ lastStepDoneAt, visits: [visit('proposed', 24)] })).late).toBe(true);
  });

  it('a rooftop’s stage is never late, however long it has waited', () => {
    const w = wait(
      rooftop('feasibility', {
        gate: gate('submitted'),
        stage: { key: 'feasibility', changedAt: daysAgo(90) },
      }),
    );
    expect(w).toMatchObject({ daysWaited: 90, late: false, daysLate: 0 });
    expect(needsAttention(w)).toBe(false);
  });

  it('needs attention: our turn, or late while others owe us', () => {
    expect(needsAttention(wait(pump()))).toBe(true);
    const owed = pump({ missingPapers: CUSTOMERS, askedToday: ASKED });
    expect(needsAttention(wait(owed))).toBe(false);
    expect(needsAttention(wait({ ...owed, lastStepDoneAt: daysAgo(10) }))).toBe(true);
  });
});

describe('nextVisit', () => {
  it('is the soonest not over yet, kept or confirmed, whatever step it is for', () => {
    const soon = visit('proposed', -1);
    expect(nextVisit([visit('confirmed', 48), soon, visit('confirmed', -24), MADE], NOW)?.id).toBe(
      soon.id,
    );
    expect(nextVisit([MADE], NOW)).toBeUndefined();
  });
});
