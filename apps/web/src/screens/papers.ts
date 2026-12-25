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

/** The kind of file a paper is by its name, which a new one starts with. */
export function kindOf(paper: DocumentRequirementKey): DocumentKind | undefined {
  return DOCUMENT_KINDS.find((kind) => paper === kind || paper === `${kind}s`);
}
