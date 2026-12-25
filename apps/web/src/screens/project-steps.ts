// Settings › Project steps and Checklists: pure functions the pages and their tests share.

import type {
  ChecklistItem,
  ChecklistItemKind,
  ChecklistsDto,
  DocumentRequirementDto,
  ProjectSegment,
  ProjectStep,
} from '@shakti/contracts';
import { DOCUMENT_STEP_KEYS } from './document-values';
import { boundFromTyped } from './project-qc';
import { stepKeyFrom } from './step-key';

/** What a step asks for before it is done. */
export interface StepAsks {
  /** How many items its checklist holds. */
  checks: number;
  /** How many papers wait at it; undefined for a step the papers do not know. */
  papers: number | undefined;
}

/** What each step asks for, from the company's checklists and its papers for an installation. */
export function stepAsks(
  checklists: ChecklistsDto,
  papers: readonly Pick<DocumentRequirementDto, 'flow' | 'stepKey' | 'active'>[],
): (segment: ProjectSegment, stepKey: string) => StepAsks {
  const known: readonly string[] = DOCUMENT_STEP_KEYS.standard;
  return (segment, stepKey) => ({
    checks:
      checklists.segments.find((s) => s.segment === segment)?.steps.find((s) => s.key === stepKey)
        ?.current?.items.length ?? 0,
    papers: known.includes(stepKey)
      ? papers.filter((p) => p.flow === 'standard' && p.active && p.stepKey === stepKey).length
      : undefined,
  });
}

/** A step as a row of the form: its key once it has one, from the version shown. */
export interface StepDraft {
  rowId: string;
  key: string | undefined;
  name: string;
  requires: string[];
}

export function stepDrafts(steps: readonly ProjectStep[]): StepDraft[] {
  return steps.map((s) => ({
    rowId: s.key,
    key: s.key,
    name: s.title,
    requires: [...s.requires],
  }));
}

/**
 * The rows with a key for each: the one it has, else the key `known` has for its name, else one made
 * from its name. `known` holds what was in the list and the standard ones, the first of a name
 * counting: a step taken out and typed again is the same step, with its checklist and its papers,
 * which are kept by the key.
 */
export function withKeys<T extends { key: string | undefined; name: string }>(
  rows: readonly T[],
  known: readonly { key: string; name: string }[] = [],
): (T & { key: string })[] {
  const taken = new Set(rows.flatMap((r) => (r.key === undefined ? [] : [r.key])));
  const plain = (name: string) => name.trim().toLowerCase();
  const own = (name: string) =>
    known.find((k) => plain(k.name) === plain(name) && !taken.has(k.key))?.key;
  return rows.map((row) => {
    const key = row.key ?? own(row.name) ?? stepKeyFrom(row.name, taken);
    taken.add(key);
    return { ...row, key };
  });
}

/** What was typed since, with the keys the rows were stored under. */
export function keysOnto<T extends { rowId: string; key: string | undefined }>(
  typed: readonly T[],
  stored: readonly { rowId: string; key: string }[],
): T[] {
  const keys = new Map(stored.map((r) => [r.rowId, r.key]));
  return typed.map((r) => ({ ...r, key: r.key ?? keys.get(r.rowId) }));
}

/** An item of a checklist as a row of the form. */
export interface ItemDraft {
  rowId: string;
  key: string | undefined;
  name: string;
  kind: ChecklistItemKind;
  min: string;
  max: string;
}

const typedBound = (n: number | null) => (n === null ? '' : String(n));

export function itemDrafts(items: readonly ChecklistItem[]): ItemDraft[] {
  return items.map((i) => ({
    rowId: i.key,
    key: i.key,
    name: i.label,
    kind: i.kind,
    min: typedBound(i.min),
    max: typedBound(i.max),
  }));
}

export type ItemProblem = 'labelMissing' | 'boundsWrong';

/** What is wrong with the items before they are sent, by row. */
export function itemProblems(rows: readonly ItemDraft[]): Map<string, ItemProblem> {
  const problems = new Map<string, ItemProblem>();
  for (const { rowId, name, kind, min, max } of rows) {
    if (name.trim() === '') {
      problems.set(rowId, 'labelMissing');
      continue;
    }
    if (kind !== 'number') continue;
    const low = boundFromTyped(min);
    const high = boundFromTyped(max);
    if (low === undefined || high === undefined || (low !== null && high !== null && low > high)) {
      problems.set(rowId, 'boundsWrong');
    }
  }
  return problems;
}

/** The items a form publishes; only a number keeps its range. */
export function itemsOf(rows: readonly (ItemDraft & { key: string })[]): ChecklistItem[] {
  return rows.map(({ key, name, kind, min, max }) => ({
    key,
    label: name.trim(),
    kind,
    min: kind === 'number' ? (boundFromTyped(min) ?? null) : null,
    max: kind === 'number' ? (boundFromTyped(max) ?? null) : null,
  }));
}

/** How many items of each kind a checklist holds, in the order the kinds are offered. */
export function kindCounts(
  items: readonly Pick<ChecklistItem, 'kind'>[],
  kinds: readonly ChecklistItemKind[],
): { kind: ChecklistItemKind; count: number }[] {
  return kinds
    .map((kind) => ({ kind, count: items.filter((i) => i.kind === kind).length }))
    .filter(({ count }) => count > 0);
}
