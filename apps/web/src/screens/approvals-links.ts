// The addresses of Papers and approvals. Apart from `approvals.ts`, so a page that only leads there
// does not carry the kinds of papers with it. Browser code: types only.

import type { ApprovalsGroup, ApprovalsSide } from '@shakti/contracts';
import type { Route } from 'next';
import { addressOf } from './visit-links';

/** What the address narrows the queue by, as its read takes it. */
export interface ApprovalsFilters {
  entityId?: number;
  group?: ApprovalsGroup;
  q?: string;
}

const withFilters = (
  path: string,
  { entityId, group, q }: ApprovalsFilters,
  side?: ApprovalsSide,
): Route =>
  addressOf(path, {
    side,
    kind: group,
    company: entityId === undefined ? undefined : String(entityId),
    q,
  });

/** One of the two lists, with what it is narrowed by; *For you to do* needs no name. */
export function approvalsHref(side: ApprovalsSide, filters: ApprovalsFilters = {}): Route {
  return withFilters('/projects/approvals', filters, side === 'todo' ? undefined : side);
}

/** One paper, with the queue's filters it was opened under: its next one and its way back keep them. */
export function paperHref(
  paper: { entityId: number; intakeId: string },
  filters: ApprovalsFilters = {},
): Route {
  return withFilters(`/projects/approvals/${String(paper.entityId)}/${paper.intakeId}`, filters);
}
