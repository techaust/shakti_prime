import type { CustomerDocumentsDto, DocumentFlow, DocumentRequirementDto } from '@shakti/contracts';
import { DOCUMENT_STEP_KEYS } from './document-values';

/**
 * What a project of one kind still asks of a customer, in the order of its steps: the papers it
 * cannot go on without, and those that may be added. A paper that is there already is in neither.
 */
export function papersFor(
  view: Pick<CustomerDocumentsDto, 'requirements' | 'missing' | 'documents'>,
  flow: DocumentFlow,
): { missing: DocumentRequirementDto[]; optional: DocumentRequirementDto[] } {
  const inOrder = DOCUMENT_STEP_KEYS[flow].flatMap((stepKey) =>
    view.requirements
      .filter((r) => r.flow === flow && r.stepKey === stepKey)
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
