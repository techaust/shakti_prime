import type { LeadListItemDto, PipelineDto, ScoreChanger } from '@shakti/contracts';
import type { LeadPage } from '@shakti/domain';

/**
 * A lead as its row in the list shows it. The page's fifty rows are sent twice, as the first
 * page's HTML and as the data its buttons work on, so a row holds what the list shows and links to
 * and nothing else (the weight of `/leads`, js-budget.json).
 */
export interface LeadRow {
  id: string;
  entityId: number;
  accountId: string;
  customer: string;
  /** Null only while the customer has no owner contact. */
  contact: string | null;
  phone: string | null;
  /**
   * Whether the number is offered for a call: not when it is on the do-not-disturb list, nor when
   * the customer withdrew consent to calls.
   */
  callable: boolean;
  stageId: string;
  state: LeadListItemDto['state'];
  score: number;
  reasons: { factor: string; points: number }[];
  scoreChangedAt: string | null;
  scoreChangedBy: ScoreChanger | null;
  updatedAt: string;
}

export interface LeadRowPage {
  items: LeadRow[];
  nextCursor: string | null;
}

/** A page of leads as the list's rows. */
export function toLeadRows(page: LeadPage): LeadRowPage {
  return {
    items: page.items.map((l) => ({
      id: l.id,
      entityId: l.entityId,
      accountId: l.account.id,
      customer: l.account.name,
      contact: l.contact?.name ?? null,
      phone: l.contact?.phone ?? null,
      callable: !l.phoneIsDnd && !l.callConsentWithdrawn,
      stageId: l.stageId,
      state: l.state,
      score: l.score,
      reasons: l.scoreReasons.map(({ factor, points }) => ({ factor, points })),
      scoreChangedAt: l.scoreChangedAt,
      scoreChangedBy: l.scoreChangedBy,
      updatedAt: l.updatedAt,
    })),
    nextCursor: page.nextCursor,
  };
}

/** The name of every stage a lead can stand at, by its id. */
export function stageNames(pipelines: readonly PipelineDto[]): Record<string, string> {
  return Object.fromEntries(pipelines.flatMap((p) => p.stages.map((s) => [s.id, s.name])));
}
