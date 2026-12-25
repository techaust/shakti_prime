import type {
  DocumentRequestSendOutcome,
  DocumentRequirementKey,
  ProjectGoods,
  ProjectTurn,
  ProjectWaitingAction,
  ProjectWaitingDto,
  ProjectWaitingKind,
  SubsidyGateKey,
  SubsidyGateState,
  SubsidyStage,
} from '@shakti/contracts';
import { PAPER_GIVERS, SUBSIDY_VISIT_STAGES } from '@shakti/contracts';
import { istDaysBetween, stepClock, type StepClock } from './sla';

/**
 * The one rule for what a project waits for (docs/runs/phase7/vs-projects.md, point 1): whose turn
 * it is, since when, whether it is late, and the one action that answers it. Pure: the project
 * lists, their counts, the lanes and a project's own band all work it out from the same facts
 * (`readProjectFacts()`).
 *
 * - The kinds are asked in the order of `PROJECT_WAITING_KINDS`, first match wins: a hold, then
 *   what is ours to do, then what others owe us.
 * - The dispatch step (a rooftop's material stage) waits for the goods, never for a visit.
 * - Whoever sent an approval or filled in a check does not decide it: `own`, with no action.
 * - Late only where a limit exists: a pump's or other project's step has one (`stepClock()`), a
 *   rooftop's stage has none (PROJ-6), so there the days it has waited are said and no more.
 */

/** The standard flow's step that waits for the goods. */
export const DISPATCH_STEP = 'dispatch';

/** A visit of the project not cancelled, as the rule reads it. */
export interface WaitingVisit {
  id: string;
  who: string | null;
  startsAt: Date;
  endsAt: Date;
  state: 'proposed' | 'confirmed' | 'done';
  /** The visit is for the project's current step or stage. */
  forStep: boolean;
  /** Its step is done or not needed, or its stage is behind the project. */
  stepOver: boolean;
}

/** What the records say of a project in progress or on hold. */
export interface ProjectFacts {
  state: 'active' | 'on_hold';
  flow: 'standard' | 'surya_ghar';
  holdReason: string | null;
  createdAt: Date;
  stateChangedAt: Date;
  /** A rooftop's stage; null while its subsidy steps have not been started. */
  stage: { key: SubsidyStage; changedAt: Date } | null;
  /** The first open step of the others; null once every one is done. */
  step: { id: string; key: string; position: number } | null;
  /** When the step before the current one was done. */
  lastStepDoneAt: Date | null;
  /** The approval of the stage the project is at. */
  gate: {
    key: SubsidyGateKey;
    state: SubsidyGateState;
    changedAt: Date;
    submittedAt: Date | null;
    submittedBy: string | null;
    submittedByName: string | null;
    handedInOn: string | null;
    rejectionReason: string | null;
  } | null;
  /** The load the feasibility is sent with is not entered on the application. */
  loadMissing: boolean;
  /** The newest check of an open step that was sent back or waits for its sign-off. */
  check: {
    state: 'submitted' | 'rejected';
    submittedAt: Date;
    submittedBy: string;
    submittedByName: string | null;
    decidedAt: Date | null;
    rejectReason: string | null;
  } | null;
  /** The current step has a checklist and no check signed off for it yet. */
  checkOwed: boolean;
  /** Papers the customer sent, read by the checks and waiting to be filed. */
  toFile: { count: number; since: Date } | null;
  /** The mandatory papers of the current step or stage not filed yet. */
  missingPapers: readonly DocumentRequirementKey[];
  /** Today's ask for the papers of the step. */
  askedToday: { at: Date; outcome: DocumentRequestSendOutcome | null } | null;
  visits: readonly WaitingVisit[];
  /** Whether the goods left the hub; read at the dispatch step and the material stage only. */
  goods: ProjectGoods | null;
}

/** What the reader may do in this project, by their permissions there. */
export interface WaitingViewer {
  id: string;
  /** `projects.write` for the company, or for their own projects when this is one. */
  write: boolean;
  /** `projects.write` for the company. */
  writeCompany: boolean;
  /** `documents.write` for the company, or for their own customers when this is one. */
  filePapers: boolean;
  approve: boolean;
  signOff: boolean;
  schedule: boolean;
}

/** What a project waits for, how long, and whether that is past its limit. */
export interface ProjectWait {
  waiting: ProjectWaitingDto;
  daysWaited: number;
  late: boolean;
  daysLate: number;
}

const VISIT_STAGES: ReadonlySet<string> = new Set(SUBSIDY_VISIT_STAGES);

/** The clock of a standard project's step, the one the late-step alerts run by. */
function standardClock(facts: ProjectFacts, now: Date, slaDays: number): StepClock | undefined {
  const { step } = facts;
  if (step === null) return undefined;
  const before =
    facts.lastStepDoneAt === null
      ? []
      : [
          {
            id: 'before',
            position: step.position - 1,
            state: 'done',
            doneAt: facts.lastStepDoneAt,
          },
        ];
  return stepClock(
    facts,
    [...before, { id: step.id, position: step.position, state: 'open', doneAt: null }],
    facts.visits
      .filter((v) => v.forStep && v.state === 'confirmed')
      .map((v) => ({ milestoneId: step.id, startsAt: v.startsAt })),
    now,
    slaDays,
  );
}

/** Since when the project has stood where it is, when no step's clock says it. */
function standingSince(facts: ProjectFacts): Date {
  if (facts.state === 'on_hold') return facts.stateChangedAt;
  if (facts.flow === 'surya_ghar') return facts.stage?.changedAt ?? facts.createdAt;
  // Every step done: since the last of them, or since the project went on.
  return facts.lastStepDoneAt !== null && facts.lastStepDoneAt > facts.stateChangedAt
    ? facts.lastStepDoneAt
    : facts.stateChangedAt;
}

/** The project's next visit, whatever step it is for: kept or confirmed, and not over yet. */
export function nextVisit(
  visits: readonly WaitingVisit[],
  now: Date,
): (WaitingVisit & { state: 'proposed' | 'confirmed' }) | undefined {
  return visits
    .filter(
      (v): v is WaitingVisit & { state: 'proposed' | 'confirmed' } =>
        v.state !== 'done' && v.endsAt > now,
    )
    .sort((a, b) => a.startsAt.getTime() - b.startsAt.getTime() || (a.id < b.id ? -1 : 1))
    .at(0);
}

/** The visit as a row of the lists carries it. */
export function visitDto(
  visit: (WaitingVisit & { state: 'proposed' | 'confirmed' }) | undefined,
): ProjectWaitingDto['visit'] {
  return visit === undefined
    ? null
    : {
        id: visit.id,
        who: visit.who,
        startsAt: visit.startsAt.toISOString(),
        endsAt: visit.endsAt.toISOString(),
        state: visit.state,
      };
}

type Found = Pick<ProjectWaitingDto, 'kind' | 'turn' | 'action'> & Partial<ProjectWaitingDto>;

function found(
  kind: ProjectWaitingKind,
  turn: ProjectTurn,
  action: ProjectWaitingAction | false,
  rest: Partial<ProjectWaitingDto> = {},
): Found {
  return { kind, turn, action: action === false ? null : action, ...rest };
}

/** The first of the kinds that holds, in their order. */
function firstMatch(facts: ProjectFacts, viewer: WaitingViewer, now: Date): Found {
  if (facts.state === 'on_hold') {
    return found('on_hold', 'held', viewer.writeCompany && 'resume', {
      since: facts.stateChangedAt.toISOString(),
      reason: facts.holdReason,
    });
  }
  const rooftop = facts.flow === 'surya_ghar';
  const stage = rooftop ? (facts.stage?.key ?? null) : null;
  if (rooftop && stage === null) {
    return found('flow_to_start', 'ours', viewer.writeCompany && 'start_flow');
  }

  // Ours.
  const { gate, check } = facts;
  const gateFacts = gate === null ? {} : { gate: gate.key, handedInOn: gate.handedInOn };
  if (gate?.state === 'rejected') {
    return found('approval_returned', 'ours', viewer.write && 'put_right', {
      ...gateFacts,
      since: gate.changedAt.toISOString(),
      reason: gate.rejectionReason,
    });
  }
  if (check?.state === 'rejected') {
    return found('check_returned', 'ours', viewer.write && 'open', {
      since: (check.decidedAt ?? check.submittedAt).toISOString(),
      reason: check.rejectReason,
    });
  }
  if (check?.state === 'submitted') {
    const own = check.submittedBy === viewer.id;
    return found('check_to_sign', 'ours', viewer.signOff && !own && 'sign_off', {
      own,
      since: check.submittedAt.toISOString(),
      by: check.submittedByName,
    });
  }
  if (facts.toFile !== null) {
    return found('papers_to_file', 'ours', viewer.write && viewer.filePapers && 'file_papers', {
      since: facts.toFile.since.toISOString(),
      toFile: facts.toFile.count,
    });
  }
  const papers = [...facts.missingPapers];
  const asked = facts.askedToday;
  const askWaits = asked !== null && (asked.outcome === null || asked.outcome === 'queued');
  // The customer is asked for the customer's papers only; the others are ours to file.
  const fromCustomer = papers.filter((key) => PAPER_GIVERS[key] === 'customer');
  const file = viewer.write && viewer.filePapers && 'file_missing';
  if (papers.length > 0 && fromCustomer.length === 0) {
    return found('papers_missing', 'ours', file, { papers });
  }
  const oursToo = fromCustomer.length < papers.length;
  // One ask a step a day: an ask that did not go out leaves the papers ours, with no second ask.
  if (papers.length > 0 && !askWaits) {
    const ask = viewer.write && asked === null && 'ask';
    return found('papers_missing', 'ours', ask || (asked !== null && oursToo && file), {
      papers,
      fromCustomer,
      askOutcome: asked?.outcome ?? null,
    });
  }
  if (gate?.state === 'pending' && papers.length === 0) {
    // The answer to the feasibility fixes the load its papers were sent with, so it goes first.
    return facts.loadMissing
      ? found('load_missing', 'ours', viewer.write && 'enter_load')
      : found('approval_to_send', 'ours', viewer.write && 'send', gateFacts);
  }
  const kept = nextVisit(
    // One kept for a step that is over asks nothing: nobody has to go for it.
    facts.visits.filter((v) => v.state === 'proposed' && !v.stepOver),
    now,
  );
  if (kept !== undefined) {
    return found('visit_to_confirm', 'ours', viewer.schedule && 'confirm_visit', {
      visit: visitDto(kept),
    });
  }
  const goodsStep = rooftop ? stage === 'material' : facts.step?.key === DISPATCH_STEP;
  const visited = rooftop ? VISIT_STAGES.has(stage ?? '') : facts.step !== null && !goodsStep;
  const ofStep = facts.visits.filter((v) => v.forStep);
  const booked = nextVisit(ofStep, now);
  // A visit whose time has passed counts as made, but not one nobody ever confirmed.
  const made = ofStep.some(
    (v) => v.state === 'done' || (v.state === 'confirmed' && v.endsAt <= now),
  );
  if (visited && booked === undefined && !made) {
    return found('visit_to_book', 'ours', viewer.schedule && 'book_visit');
  }
  const goodsWait = goodsStep && facts.goods !== 'arrived';
  const othersOwe =
    papers.length > 0 || gate?.state === 'submitted' || booked !== undefined || goodsWait;
  if (facts.checkOwed && booked === undefined && !goodsWait) {
    return found('check_to_fill', 'ours', viewer.write && 'open');
  }
  if (!othersOwe && stage !== 'dbt_tracking') {
    if (!rooftop && facts.step === null) {
      return found('project_ready', 'ours', viewer.writeCompany && 'complete');
    }
    // A rooftop's quality check is signed by whoever signs off checks; its other stages, and a
    // step, by whoever writes the project.
    return found(
      'step_ready',
      'ours',
      (stage === 'qc' ? viewer.signOff : viewer.write) && 'complete',
    );
  }

  // The customer was asked for theirs: a paper of our own is still ours, after what comes before it
  // at the site, since the visit is where its photos are taken.
  if (oursToo && gate?.state !== 'submitted') {
    return found('papers_missing', 'ours', file, { papers, fromCustomer });
  }

  // Others'.
  if (gate?.state === 'submitted') {
    const own = gate.submittedBy === viewer.id;
    return found('with_authority', 'others', viewer.approve && !own && 'record_answer', {
      ...gateFacts,
      own,
      since: gate.submittedAt?.toISOString() ?? null,
      by: gate.submittedByName,
    });
  }
  if (papers.length > 0) {
    return found('customer_asked', 'others', false, {
      since: asked?.at.toISOString() ?? null,
      papers: fromCustomer,
      fromCustomer,
      askOutcome: asked?.outcome ?? null,
    });
  }
  if (booked !== undefined) {
    return found('visit_booked', 'others', false, { visit: visitDto(booked), since: null });
  }
  if (goodsWait) return found('goods', 'others', false, { goods: facts.goods ?? 'waiting' });
  return found('subsidy', 'others', viewer.writeCompany && 'record_subsidy');
}

/**
 * What the project waits for at `now`, for this viewer. `slaDays` is the days a step may stay
 * current (`AGENT_DEFAULTS.orchestrator.stepSlaDays`, the value the late-step alerts use).
 */
export function projectWaiting(
  facts: ProjectFacts,
  viewer: WaitingViewer,
  now: Date,
  slaDays: number,
): ProjectWait {
  const clock = facts.flow === 'standard' ? standardClock(facts, now, slaDays) : undefined;
  const since =
    clock !== undefined && facts.state === 'active' ? clock.since : standingSince(facts);
  const match = firstMatch(facts, viewer, now);
  return {
    waiting: {
      own: false,
      since: since.toISOString(),
      reason: null,
      by: null,
      gate: null,
      handedInOn: null,
      papers: [],
      fromCustomer: [],
      askOutcome: null,
      toFile: 0,
      visit: null,
      goods: null,
      ...match,
    },
    daysWaited: Math.max(0, istDaysBetween(since, now)),
    late: clock?.late ?? false,
    daysLate: clock?.daysLate ?? 0,
  };
}

/** Whether the project belongs in Needs attention: our turn, or late. */
export function needsAttention(wait: ProjectWait): boolean {
  return wait.waiting.turn === 'ours' || wait.late;
}
