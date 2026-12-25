import type {
  CustomerDocumentsDto,
  DocumentFlow,
  DocumentRequirementDto,
  ProjectDocumentAsksDto,
  ProjectRowDto,
} from '@shakti/contracts';
import { DOCUMENT_STEP_KEYS } from './document-values';
import { formatDate } from './format';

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
 * What a project waits for from its customer: the papers its first unfinished step still misses,
 * with the last time they were asked for them. A step is asked for once a day, the day in India.
 */
export function papersWanted(
  asks: Pick<ProjectDocumentAsksDto, 'steps'>,
  now: string,
): (ProjectDocumentAsksDto['steps'][number] & { askedToday: boolean }) | undefined {
  const step = asks.steps.find(({ missing }) => missing.length > 0);
  if (step === undefined) return undefined;
  return {
    ...step,
    askedToday: step.lastAsk !== null && formatDate(step.lastAsk.requestedAt) === formatDate(now),
  };
}
