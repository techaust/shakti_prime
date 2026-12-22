import {
  isSensitiveKind,
  type DocumentClassification,
  type DocumentKind,
  type DocumentRequirementKey,
  type DocumentReviewReason,
} from '@shakti/contracts';

/*
 * J7 (docs/03-roadmap-appendix/phase4.md §2 question 9, §7.5 point 3): whether the platform files a
 * document a customer sent on WhatsApp, or leaves it for a person. Pure: the command reads the
 * facts, this decides, the machine's guards and the filing definer check again.
 */

/** A requirement of the request's step, in position order, with the kinds it takes. */
export interface RequestedRequirement {
  requirementKey: DocumentRequirementKey;
  acceptedKinds: readonly DocumentKind[];
}

export interface FilingFacts {
  /** The company's trial: every document waits for a person. */
  trial: boolean;
  /** The chat's number belonged to the project's customer when the file came in. */
  senderIsCustomer: boolean;
  /** The masking step hid an identity or bank number in the file. */
  identityPaper: boolean;
  /** The classifier's answer, held to the closed list and 0 to 1; null when it was not sure. */
  answer: DocumentClassification | null;
  /** The confidence at or above which the platform files (`WORKSHOP_DEFAULTS.documents`). */
  threshold: number;
  /** The requirements the request asked for that are still active, in position order. */
  requested: readonly RequestedRequirement[];
}

export type FilingDecision =
  | {
      file: true;
      kind: DocumentKind;
      confidence: number;
      requirementKey: DocumentRequirementKey;
    }
  | { file: false; because: DocumentReviewReason };

/**
 * Files only a sure answer (at or above the threshold) of a kind the request asked for, from a
 * number of the project's customer, outside the trial; an identity or bank paper only as one.
 * Otherwise the document waits for a person, with the first cause that holds, the sender before
 * the answer and the trial last, so a person in the trial still sees what the platform would have
 * done.
 */
export function decideFiling(facts: FilingFacts): FilingDecision {
  if (!facts.senderIsCustomer) return { file: false, because: 'sender_not_customer' };
  const answer = facts.answer;
  if (answer === null) return { file: false, because: 'not_sure' };
  if (!(answer.confidence >= facts.threshold)) return { file: false, because: 'low_confidence' };
  if (facts.identityPaper && !isSensitiveKind(answer.kind)) {
    return { file: false, because: 'identity_paper' };
  }
  const requirement = facts.requested.find((r) => r.acceptedKinds.includes(answer.kind));
  if (requirement === undefined) return { file: false, because: 'kind_not_requested' };
  if (facts.trial) return { file: false, because: 'trial' };
  return {
    file: true,
    kind: answer.kind,
    confidence: answer.confidence,
    requirementKey: requirement.requirementKey,
  };
}
