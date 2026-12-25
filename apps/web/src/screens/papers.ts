// The papers of a customer and of Settings › Papers to collect: pure functions the pages and their
// tests share.

import type {
  CustomerDocumentsDto,
  DocumentFlow,
  DocumentKind,
  DocumentRequirementDto,
  DocumentRequirementKey,
  PaperAskDto,
  ProjectPapersDto,
  ProjectRowDto,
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

type Flows = typeof DOCUMENT_STEP_KEYS;
/** A paper that a step of a project asks for; the step is one the app has words for. */
export type PaperAsked = DocumentRequirementDto & {
  stepKey: { [F in keyof Flows]: Flows[F][number] }[keyof Flows];
};

/**
 * What a project of one kind still asks of a customer, in the order of its steps: the papers it
 * cannot go on without, and those that may be added. A paper that is there already is in neither.
 */
export function papersFor(
  view: Pick<CustomerDocumentsDto, 'requirements' | 'missing' | 'documents'>,
  flow: DocumentFlow,
): { missing: PaperAsked[]; optional: PaperAsked[] } {
  const inOrder = DOCUMENT_STEP_KEYS[flow].flatMap((stepKey) =>
    view.requirements
      .filter((r): r is PaperAsked => r.flow === flow && r.stepKey === stepKey)
      .sort((a, b) => a.position - b.position),
  );
  const isMissing = (r: DocumentRequirementDto) =>
    view.missing.some(
      (m) =>
        m.flow === r.flow &&
        m.stepKey === r.stepKey &&
        m.requirementKeys.includes(r.requirementKey),
    );
  const isFiled = (r: DocumentRequirementDto) =>
    view.documents.some(
      (d) =>
        d.unfiledAt === null &&
        d.requirementKey === r.requirementKey &&
        r.acceptedKinds.includes(d.kind),
    );
  return {
    missing: inOrder.filter((r) => r.mandatory && isMissing(r)),
    optional: inOrder.filter((r) => !r.mandatory && !isFiled(r)),
  };
}

/** A project that goes on, so its customer can be asked for its papers. */
export const isLive = (project: Pick<ProjectRowDto, 'state'>): boolean =>
  project.state === 'active' || project.state === 'on_hold';

/**
 * The papers of the first step that still needs any, from the step a project stands at on: what its
 * customer's page names, with the last time they were asked for them.
 */
export function papersWanted(
  papers: Pick<ProjectPapersDto, 'stepKey' | 'neededLater' | 'missingOf' | 'asks'>,
):
  { stepKey: string; missing: DocumentRequirementKey[]; ask: PaperAskDto | undefined } | undefined {
  const stepKey = [papers.stepKey, ...papers.neededLater.map((need) => need.stepKey)].find(
    (key) => key !== null && (papers.missingOf[key] ?? []).length > 0,
  );
  if (stepKey == null) return undefined;
  return { stepKey, missing: papers.missingOf[stepKey] ?? [], ask: papers.asks[stepKey] };
}
