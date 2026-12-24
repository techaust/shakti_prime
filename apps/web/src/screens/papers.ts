// Settings › Papers to collect: pure functions the pages and their tests share.

import type {
  DocumentFlow,
  DocumentKind,
  DocumentRequirementDto,
  DocumentRequirementKey,
} from '@shakti/contracts';
import { DOCUMENT_KINDS, DOCUMENT_STEP_KEYS } from './document-values';

/** The papers of one step, in their order. */
export function papersOfStep(
  papers: readonly DocumentRequirementDto[],
  flow: DocumentFlow,
  stepKey: string,
): DocumentRequirementDto[] {
  return papers
    .filter((p) => p.flow === flow && p.stepKey === stepKey)
    .sort(
      (a, b) => a.position - b.position || a.requirementKey.localeCompare(b.requirementKey, 'en'),
    );
}

/** Whether `step` is one of `flow`'s. */
export function isStepOf<F extends DocumentFlow>(
  flow: F,
  step: string | undefined,
): step is (typeof DOCUMENT_STEP_KEYS)[F][number] {
  return step !== undefined && (DOCUMENT_STEP_KEYS[flow] as readonly string[]).includes(step);
}

/**
 * The papers whose place changes when the one at `index` moves up or down, each with its new place
 * (1 first). A list numbered 1 to n gives the two that change places; one with the same number
 * twice is numbered afresh on the way.
 */
export function placesAfterMove(
  papers: readonly DocumentRequirementDto[],
  index: number,
  by: -1 | 1,
): { paper: DocumentRequirementDto; position: number }[] {
  const to = index + by;
  const moved = papers[index];
  if (moved === undefined || to < 0 || to >= papers.length) return [];
  const order = papers.filter((p) => p !== moved);
  order.splice(to, 0, moved);
  return order
    .map((paper, i) => ({ paper, position: i + 1 }))
    .filter(({ paper, position }) => paper.position !== position);
}

/** The kind of file a paper is by its name, which a new one starts with. */
export function kindOf(paper: DocumentRequirementKey): DocumentKind | undefined {
  return DOCUMENT_KINDS.find((kind) => paper === kind || paper === `${kind}s`);
}
