import type {
  CustomerMergePreviewDto,
  DuplicatePairDto,
  DuplicateRowDto,
  DuplicateSideDto,
} from '@shakti/contracts';
import type { StatusTone } from '@shakti/ui';
import type { Route } from 'next';

// Two records that may be one (docs/runs/phase7/vs-customers.md, point 14): pure helpers of the
// list and of a pair's page. Browser code, so only types come from the contracts.

/** A pair on its own page. */
export function pairHref(entityId: number, candidateId: string): Route {
  return `/duplicates/${String(entityId)}/${candidateId}` as Route;
}

/** The pairs, as a view of the customers list. */
export const PAIRS_HREF = '/customers?view=may_be_same' as Route;

/** How sure a match is, in words: a figure out of a hundred is no decision for anybody. */
export function sureness(confidence: number): {
  key: 'very' | 'likely' | 'maybe';
  tone: StatusTone;
} {
  if (confidence >= 85) return { key: 'very', tone: 'warning' };
  return confidence >= 60 ? { key: 'likely', tone: 'info' } : { key: 'maybe', tone: 'neutral' };
}

/**
 * The lead a pair of an open lead and a lead in Follow up later must keep: the open one, being
 * worked on (`merge_leads_keep_open`). Any other pair is the reader's choice.
 */
export function openLeadOf(row: DuplicateRowDto): 'first' | 'second' | undefined {
  if (row.kind !== 'lead') return undefined;
  const { first, second } = row;
  if (first.opportunityState === 'open' && second.opportunityState === 'nurture') return 'first';
  if (first.opportunityState === 'nurture' && second.opportunityState === 'open') return 'second';
  return undefined;
}

/** What moves when two customers are joined, in the order a sentence names it. */
const MOVES = [
  'leads',
  'archivedLeads',
  'quotes',
  'orders',
  'projects',
  'documents',
  'products',
  'claims',
  'contacts',
  'sites',
  'tasks',
  'consents',
] as const satisfies readonly (keyof CustomerMergePreviewDto)[];

/** What the question names: only what there is any of, as far as the reader sees. */
export function movesNamed(
  moved: CustomerMergePreviewDto,
): { key: (typeof MOVES)[number]; count: number }[] {
  return MOVES.flatMap((key) => (moved[key] > 0 ? [{ key, count: moved[key] }] : []));
}

/** The record of a pair that was there before the other. */
export function addedFirst(row: DuplicateRowDto): 'first' | 'second' {
  return row.first.addedAt <= row.second.addedAt ? 'first' : 'second';
}

/** A line of the comparison: its name and what each side says; null where nothing is known. */
export interface PairFact {
  key:
    | 'added'
    | 'lookedAfterBy'
    | 'lead'
    | 'leads'
    | 'quotes'
    | 'orders'
    | 'papers'
    | 'lastContact'
    | 'phone'
    | 'village'
    | 'company';
  first: string;
  second: string;
}

/** Puts the lines that differ before those that are the same, each in its own order. */
export function differingFirst(facts: readonly PairFact[]): PairFact[] {
  return [
    ...facts.filter((fact) => fact.first !== fact.second),
    ...facts.filter((fact) => fact.first === fact.second),
  ];
}

export interface PairSide {
  side: DuplicateSideDto;
  facts: DuplicatePairDto['facts']['first'];
}
