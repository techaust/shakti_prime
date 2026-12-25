import type {
  ProjectGoods,
  ProjectWaitingDto,
  ProjectWaitingKind,
  SoldWaiting,
  SubsidyGateKey,
  SubsidyGateState,
  SubsidyStage,
} from '@shakti/contracts';
import { projectWaiting, type ProjectFacts, type WaitingViewer } from './waiting';

/**
 * What a project waits for, in the word its seller says to the customer
 * (docs/runs/phase7/fu-seller-sees.md). The rule is `projectWaiting()`, the one the project's own
 * page is worked out by: this hands it what `app.sold_projects()` answers, plain yes and no in
 * place of the papers, people, times and reasons, and folds its kind into one of the words of
 * `SOLD_WAITING_KINDS`. A test holds the two equal on the same project.
 */
export interface SoldFacts {
  state: 'active' | 'on_hold';
  flow: 'standard' | 'surya_ghar';
  /** The step's key, or the rooftop's stage; null while none is open or started. */
  stepKey: string | null;
  gateState: SubsidyGateState | null;
  loadMissing: boolean;
  checkState: 'submitted' | 'rejected' | null;
  checkOwed: boolean;
  /** Papers the customer sent wait to be filed. */
  papersCame: boolean;
  /** The step misses a paper the customer gives; one that others file. */
  customerPapersMissing: boolean;
  ourPapersMissing: boolean;
  /** Today's ask for the customer's papers went out, or is on its way. */
  customerAsked: boolean;
  /** A visit is kept and not confirmed; one of this step is to come; one of this step was made. */
  visitKept: boolean;
  visitBooked: boolean;
  visitMade: boolean;
  goods: ProjectGoods | null;
}

/** Nobody: the word is the same whoever asks, and offers nothing to do. */
const NOBODY: WaitingViewer = {
  id: '',
  write: false,
  writeCompany: false,
  filePapers: false,
  approve: false,
  signOff: false,
  schedule: false,
};

const HOUR_MS = 3_600_000;

/** The facts as the rule reads them. What the seller is not told is left empty. */
function ruleFacts(facts: SoldFacts, now: Date): ProjectFacts {
  const rooftop = facts.flow === 'surya_ghar';
  const soon = { startsAt: now, endsAt: new Date(now.getTime() + HOUR_MS) };
  const over = { startsAt: new Date(now.getTime() - HOUR_MS), endsAt: now };
  const visit = { who: null, forStep: true, stepOver: false };
  return {
    state: facts.state,
    flow: facts.flow,
    holdReason: null,
    createdAt: now,
    stateChangedAt: now,
    stage:
      rooftop && facts.stepKey !== null
        ? { key: facts.stepKey as SubsidyStage, changedAt: now }
        : null,
    step: !rooftop && facts.stepKey !== null ? { id: '', key: facts.stepKey, position: 0 } : null,
    lastStepDoneAt: null,
    gate:
      facts.gateState === null
        ? null
        : {
            key: facts.stepKey as SubsidyGateKey,
            state: facts.gateState,
            changedAt: now,
            submittedAt: null,
            submittedBy: null,
            submittedByName: null,
            handedInOn: null,
            rejectionReason: null,
          },
    loadMissing: facts.loadMissing,
    check:
      facts.checkState === null
        ? null
        : {
            state: facts.checkState,
            submittedAt: now,
            submittedBy: '',
            submittedByName: null,
            decidedAt: null,
            rejectReason: null,
          },
    checkOwed: facts.checkOwed,
    toFile: facts.papersCame ? { count: 1, since: now } : null,
    // One paper of each side stands for all of them: the rule asks only who gives them.
    missingPapers: [
      ...(facts.customerPapersMissing ? (['electricity_bill'] as const) : []),
      ...(facts.ourPapersMissing ? (['commissioning_report'] as const) : []),
    ],
    askedToday: facts.customerAsked ? { at: now, outcome: null } : null,
    visits: [
      ...(facts.visitKept
        ? [{ ...visit, ...soon, id: 'kept', state: 'proposed' as const, forStep: false }]
        : []),
      ...(facts.visitBooked
        ? [{ ...visit, ...soon, id: 'booked', state: 'confirmed' as const }]
        : []),
      ...(facts.visitMade ? [{ ...visit, ...over, id: 'made', state: 'done' as const }] : []),
    ],
    goods: facts.goods,
  };
}

/** The seller's word for each kind; the two that depend on more are answered by `soldWord()`. */
const WORD_OF: Readonly<
  Record<Exclude<ProjectWaitingKind, 'papers_missing' | 'with_authority'>, SoldWaiting>
> = {
  on_hold: 'held',
  flow_to_start: 'subsidy_start',
  approval_returned: 'our_papers',
  papers_to_file: 'our_papers',
  load_missing: 'our_papers',
  approval_to_send: 'our_papers',
  check_returned: 'check',
  check_to_sign: 'check',
  check_to_fill: 'check',
  visit_to_confirm: 'visit_to_arrange',
  visit_to_book: 'visit_to_arrange',
  visit_booked: 'visit',
  step_ready: 'next_step',
  project_ready: 'next_step',
  customer_asked: 'customer_papers',
  goods: 'goods',
  subsidy: 'subsidy',
};

/** The seller's word for what the rule found. */
export function soldWord(
  waiting: Pick<ProjectWaitingDto, 'kind' | 'gate' | 'fromCustomer'>,
): SoldWaiting {
  if (waiting.kind === 'papers_missing') {
    return waiting.fromCustomer.length > 0 ? 'customer_papers' : 'our_papers';
  }
  if (waiting.kind === 'with_authority') {
    return waiting.gate === 'portal_registration' ? 'portal' : 'electricity_company';
  }
  return WORD_OF[waiting.kind];
}

/** What a project in progress or on hold waits for, for its seller. */
export function soldWaiting(facts: SoldFacts, now: Date): SoldWaiting {
  // The days play no part in the word, so any limit does.
  return soldWord(projectWaiting(ruleFacts(facts, now), NOBODY, now, 1).waiting);
}
