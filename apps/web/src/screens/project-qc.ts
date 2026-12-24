// J6's screens (docs/03-roadmap-appendix/phase4.md §7.3): the project page's QC and Costs tabs and
// Settings › Checklists. Pure functions, so the screens and their tests share them. Browser code:
// types only from the contracts. No screen computes an amount: the commands do.

import type { ChecklistItem, QcInspectionDto } from '@shakti/contracts';
import { withoutCommas } from '@shakti/ui/number-value';

const QUANTITY_TYPED = /^\d{1,9}(\.\d{1,3})?$/;

/**
 * A quantity as typed (`2.5`, `1,000`) as the command takes it, or undefined when it is not a
 * quantity above zero with at most three decimals.
 */
export function quantityFromTyped(typed: string): string | undefined {
  const cleaned = withoutCommas(typed.replaceAll(/\s/g, '')) ?? '';
  if (!QUANTITY_TYPED.test(cleaned) || Number(cleaned) <= 0) return undefined;
  return cleaned;
}

/** A stored quantity (`2.500`, `-1.000`) as people read it: `2.5`, `-1`. */
export function quantityShown(stored: string): string {
  return stored.includes('.') ? stored.replace(/0+$/, '').replace(/\.$/, '') : stored;
}

/**
 * A number answer as typed, or undefined when it is no number or outside the item's bounds.
 */
export function numberAnswer(typed: string, item: ChecklistItem): number | undefined {
  const cleaned = withoutCommas(typed.replaceAll(/\s/g, '')) ?? '';
  if (!/^-?\d+(\.\d+)?$/.test(cleaned)) return undefined;
  const value = Number(cleaned);
  if (!Number.isFinite(value)) return undefined;
  if (item.min !== null && value < item.min) return undefined;
  if (item.max !== null && value > item.max) return undefined;
  return value;
}

/** A bound as typed in the checklist editor: empty is none, else a number. */
export function boundFromTyped(typed: string): number | null | undefined {
  const cleaned = withoutCommas(typed);
  if (cleaned === undefined) return undefined;
  if (cleaned === '') return null;
  if (!/^-?\d+(\.\d+)?$/.test(cleaned)) return undefined;
  return Number(cleaned);
}

/** The step's inspection that waits or is signed off, if any (the newest that is not sent back). */
export function liveInspection(
  inspections: readonly QcInspectionDto[],
): QcInspectionDto | undefined {
  return inspections.find((i) => i.state !== 'rejected');
}

/** Whether the viewer may sign off or send back the inspection: a holder who did not submit it. */
export function mayDecide(
  inspection: QcInspectionDto,
  viewerId: string,
  holdsSignoff: boolean,
): boolean {
  return holdsSignoff && inspection.state === 'submitted' && inspection.submittedBy !== viewerId;
}

/** The cost form's problems, by the field each belongs to. */
export const COST_PROBLEM_FIELDS = {
  quantityWrong: 'quantity',
  rateWrong: 'rate',
  contractorMissing: 'vendorId',
} as const;
export type CostProblem = keyof typeof COST_PROBLEM_FIELDS;

/**
 * The cost form's problem once a field changed: the problem of that field is cleared, so a sentence
 * is never shown beside a value it no longer describes; another field's problem stays.
 */
export function costProblemAfterEdit(
  problem: CostProblem | undefined,
  field: (typeof COST_PROBLEM_FIELDS)[CostProblem],
): CostProblem | undefined {
  return problem !== undefined && COST_PROBLEM_FIELDS[problem] === field ? undefined : problem;
}

/** A form's problems by field once one field changed: that field's problem cleared. */
export function withoutProblem<P>(
  problems: Readonly<Record<string, P>>,
  field: string,
): Record<string, P> {
  if (!(field in problems)) return { ...problems };
  return Object.fromEntries(Object.entries(problems).filter(([key]) => key !== field));
}
