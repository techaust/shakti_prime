// J4 PM Surya Ghar and subsidy gates (docs/03-roadmap-appendix/phase4.md §7.1): the Subsidy tab's
// and `/projects/subsidy`'s badges, links and the stage move each stage offers, and to whom. Pure
// functions, so the screens and their tests share them. Browser code: types only from the
// contracts.

import type { SubsidyGateKey, SubsidyGateState, SubsidyStage } from '@shakti/contracts';
import type { StatusTone } from '@shakti/ui';
import { withoutCommas } from '@shakti/ui/commas';
import type { Route } from 'next';

/** How each state of a gate reads as a badge. */
export const GATE_STATE_TONE: Record<SubsidyGateState, StatusTone> = {
  pending: 'neutral',
  submitted: 'accent',
  approved: 'success',
  rejected: 'warning',
};

/** `/projects/subsidy` of one company. */
export function subsidyQueueHref(entityId: number): Route {
  return `/projects/subsidy?company=${String(entityId)}` as Route;
}

/** A load in kW as typed, above zero and with up to two decimals, or undefined. */
export function loadFromTyped(typed: string): string | undefined {
  const plain = withoutCommas(typed) ?? '';
  return /^\d{1,6}(\.\d{1,2})?$/.test(plain) && Number(plain) > 0 ? plain : undefined;
}

/** The stages with a gate of their own: the project leaves them by the gate's approval. */
const GATED: ReadonlySet<SubsidyStage> = new Set<SubsidyGateKey>([
  'portal_registration',
  'feasibility',
  'net_metering',
]);

export function isGatedStage(stage: SubsidyStage): stage is SubsidyGateKey {
  return GATED.has(stage);
}

/** The move a stage offers as a button, by the key that names it in `subsidy.actions`. */
export type StageMove =
  | 'surveyDone'
  | 'startLoadIncrease'
  | 'loadSanctioned'
  | 'agreementSigned'
  | 'materialDelivered'
  | 'installationDone'
  | 'signOffQc'
  | 'subsidyReceived';

/** Who may make a move: whoever writes the project, a QC signer, or a manager of the company. */
export type MoveHolder = 'writer' | 'qc' | 'manager';

/**
 * The one move the stage offers, and who may make it; none at a gated stage (its gate's approval
 * moves it) or once the flow has ended. At the survey the load decision picks the move.
 */
export function stageMove(
  stage: SubsidyStage,
  loadEnhancementRequired: boolean,
): { move: StageMove; holder: MoveHolder } | undefined {
  switch (stage) {
    case 'survey':
      return {
        move: loadEnhancementRequired ? 'startLoadIncrease' : 'surveyDone',
        holder: 'writer',
      };
    case 'load_enhancement':
      return { move: 'loadSanctioned', holder: 'writer' };
    case 'agreement':
      return { move: 'agreementSigned', holder: 'writer' };
    case 'material':
      return { move: 'materialDelivered', holder: 'writer' };
    case 'installation':
      return { move: 'installationDone', holder: 'writer' };
    case 'qc':
      return { move: 'signOffQc', holder: 'qc' };
    case 'dbt_tracking':
      return { move: 'subsidyReceived', holder: 'manager' };
    default:
      return undefined;
  }
}

/** What the caller may do on the tab, from their grants and whether they are on the project. */
export interface SubsidyRights {
  /** Writes the project: a manager of the company, or the person on it. */
  write: boolean;
  /** `projects.write` for the company: opens, credits and cancels. */
  manage: boolean;
  /** `projects.gate.approve`: approves and returns gates. */
  decide: boolean;
  /** `projects.qc.signoff`: signs off the quality check. */
  signQc: boolean;
}

export function mayMove(holder: MoveHolder, rights: SubsidyRights): boolean {
  if (holder === 'qc') return rights.signQc;
  if (holder === 'manager') return rights.manage;
  return rights.write;
}
