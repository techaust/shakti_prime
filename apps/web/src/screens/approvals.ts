// Papers and approvals (docs/runs/phase7/vs-visits.md, points 11 to 14): the addresses of its two
// lists and of one paper, and what a paper can be filed as. Pure functions, so the pages, the
// lists and their tests share them. Browser code: types only from the contracts.

import type {
  ApprovalsGroup,
  ApprovalsSide,
  DocumentKind,
  DocumentRequirementKey,
  PaperToCheckDto,
} from '@shakti/contracts';
import type { Route } from 'next';
import { companyParam, isOneOf } from './customers';
import { DOCUMENT_KINDS, SENSITIVE_DOCUMENT_KINDS } from './document-values';

export const APPROVALS_SIDES = ['todo', 'waiting'] as const satisfies readonly ApprovalsSide[];
export const APPROVALS_GROUPS = [
  'approval',
  'paper',
  'check',
] as const satisfies readonly ApprovalsGroup[];

/** The least and the most letters the search takes (`ApprovalsQueueInput`). */
export const APPROVALS_SEARCH_LEAST = 2;
const SEARCH_MOST = 100;

type Query = Readonly<Record<string, string | string[] | undefined>>;

/** What the address narrows the queue by, as its read takes it. */
export interface ApprovalsFilters {
  entityId?: number;
  group?: ApprovalsGroup;
  q?: string;
}

const text = (value: string | string[] | undefined): string | undefined =>
  typeof value === 'string' && value !== '' ? value : undefined;

/** The address of `/projects/approvals`; a value it does not know narrows nothing. */
export function approvalsAddress(query: Query): {
  side: ApprovalsSide;
  filters: ApprovalsFilters;
} {
  const entityId = companyParam(query.company);
  const group = text(query.kind);
  const q = text(query.q)?.trim();
  return {
    side: query.side === 'waiting' ? 'waiting' : 'todo',
    filters: {
      ...(entityId === undefined ? {} : { entityId }),
      ...(group !== undefined && isOneOf(APPROVALS_GROUPS, group) ? { group } : {}),
      ...(q !== undefined && q.length >= APPROVALS_SEARCH_LEAST && q.length <= SEARCH_MOST
        ? { q }
        : {}),
    },
  };
}

function withFilters(path: string, { entityId, group, q }: ApprovalsFilters, side?: string): Route {
  const params = new URLSearchParams();
  if (side !== undefined) params.set('side', side);
  if (group !== undefined) params.set('kind', group);
  if (entityId !== undefined) params.set('company', String(entityId));
  if (q !== undefined) params.set('q', q);
  const query = params.toString();
  return (query === '' ? path : `${path}?${query}`) as Route;
}

/** One of the two lists, with what it is narrowed by; *For you to do* needs no name. */
export function approvalsHref(side: ApprovalsSide, filters: ApprovalsFilters = {}): Route {
  return withFilters('/projects/approvals', filters, side === 'todo' ? undefined : side);
}

/** One paper, with the queue's filters it was opened under: its next one and its way back keep them. */
export function paperHref(
  paper: { entityId: number; intakeId: string },
  filters: ApprovalsFilters = {},
): Route {
  return withFilters(
    `/projects/approvals/${String(paper.entityId)}/${paper.intakeId}`,
    filters,
  );
}

const isSensitive = (kind: DocumentKind) =>
  (SENSITIVE_DOCUMENT_KINDS as readonly DocumentKind[]).includes(kind);

/** The kinds this reader may file the paper as: an identity or bank paper only as one. */
export function kindsFor({
  sensitive,
  mayFileSensitive,
}: Pick<PaperToCheckDto, 'sensitive' | 'mayFileSensitive'>): DocumentKind[] {
  return DOCUMENT_KINDS.filter((kind) =>
    sensitive ? isSensitive(kind) : mayFileSensitive || !isSensitive(kind),
  );
}

/**
 * The papers a kind can count for: those of the step still missing first, as `accepts` has them.
 * None when nothing asked for takes it, and the paper is then kept with the customer's.
 */
export function countsFor(
  { accepts }: Pick<PaperToCheckDto, 'accepts'>,
  kind: DocumentKind,
): DocumentRequirementKey[] {
  return accepts.filter((one) => one.kinds.includes(kind)).map((one) => one.requirementKey);
}

/** A kind offered by itself: what we think it is, else one that is still missing. */
export interface PaperChoice {
  kind: DocumentKind;
  why: 'suggested' | 'asked' | 'needed';
}

/** What the paper most likely is, in order: our own guess, what was asked for, what the step needs. */
export function paperChoices(paper: PaperToCheckDto): PaperChoice[] {
  const allowed = new Set(kindsFor(paper));
  const choices = new Map<DocumentKind, PaperChoice>();
  const add = (kind: DocumentKind, why: PaperChoice['why']) => {
    if (allowed.has(kind) && !choices.has(kind)) choices.set(kind, { kind, why });
  };
  if (paper.suggestedKind !== null) add(paper.suggestedKind, 'suggested');
  const missing = paper.accepts.filter((one) => paper.needed.includes(one.requirementKey));
  for (const why of ['asked', 'needed'] as const) {
    for (const { requirementKey, kinds } of missing) {
      if (paper.askedFor.includes(requirementKey) !== (why === 'asked')) continue;
      for (const kind of kinds) add(kind, why);
    }
  }
  return [...choices.values()];
}
