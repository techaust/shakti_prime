// The Targets grid while a person types in it (docs/runs/phase7/vs-insight.md point 9): what a box
// holds, which boxes are changed and to what, and what Copy last month fills in. Pure, so the grid
// and its tests share it.

import type { TargetMetric, TargetsGridRowDto } from '@shakti/contracts';
import { withoutCommas } from '@shakti/ui/commas';
import { TARGET_VALUE_MAX } from './contract-values';

/** What is typed in the boxes of one person or team, by measure; a box left alone is not here. */
export type RowEdits = Readonly<Partial<Record<TargetMetric, string>>>;
/** The same for the whole grid, by the person or team. */
export type GridEdits = Readonly<Record<string, RowEdits>>;

/** Targets that were saved since the grid was read, by the person or team; null for one taken away. */
export type SavedTargets = Readonly<
  Record<string, Readonly<Partial<Record<TargetMetric, number | null>>>>
>;

/**
 * The grid with what was saved since it was read, so that a saved box is no change any more, even
 * when the grid cannot be read again at once. A row with nothing saved is the same row.
 */
export const withSaved = (
  rows: readonly TargetsGridRowDto[],
  saved: SavedTargets,
): readonly TargetsGridRowDto[] =>
  rows.map((row) => {
    const own = saved[row.id];
    if (own === undefined) return row;
    return {
      ...row,
      cells: row.cells.map((cell) => {
        const target = own[cell.metric];
        return target === undefined ? cell : { ...cell, target };
      }),
    };
  });

/** One target to send: `value` is null for one taken away. */
export interface TargetChange {
  row: TargetsGridRowDto;
  metric: TargetMetric;
  value: number | null;
  /** What stands now; null for no target. */
  was: number | null;
}

/** A target as its box shows it: grouped as the screens write numbers, empty for none. */
export const boxText = (target: number | null): string =>
  target === null ? '' : target.toLocaleString('en-IN', { maximumFractionDigits: 2 });

const TYPED = /^\d+(?:\.\d{1,2})?$/;

/**
 * What a box holds: a target, null for none (an empty box, or nought), or undefined for what is no
 * target: letters, a minus, a comma that parts no thousands, more than two decimals, or more than a
 * target may be.
 */
export function typedTarget(text: string): number | null | undefined {
  const plain = withoutCommas(text);
  if (plain === '') return null;
  if (plain === undefined || !TYPED.test(plain)) return undefined;
  const value = Number(plain);
  if (value > TARGET_VALUE_MAX) return undefined;
  return value === 0 ? null : value;
}

/** Whether what is typed differs from the target that stands; what is no target does. */
export const isChanged = (text: string | undefined, target: number | null): boolean =>
  text !== undefined && typedTarget(text) !== target;

/** The boxes that hold a change to send, in the grid's order, and those that hold no target. */
export function changesIn(
  rows: readonly TargetsGridRowDto[],
  edits: GridEdits,
): { changes: TargetChange[]; wrong: { row: TargetsGridRowDto; metric: TargetMetric }[] } {
  const changes: TargetChange[] = [];
  const wrong: { row: TargetsGridRowDto; metric: TargetMetric }[] = [];
  for (const row of rows) {
    for (const { metric, target } of row.cells) {
      const text = edits[row.id]?.[metric];
      if (text === undefined) continue;
      const value = typedTarget(text);
      if (value === undefined) wrong.push({ row, metric });
      else if (value !== target) changes.push({ row, metric, value, was: target });
    }
  }
  return { changes, wrong };
}

/**
 * The boxes that Copy last month fills: each target that stood at the start of the period before
 * and is another one now. A target set since, where there was none then, stays as it is: a copy
 * takes nothing away. `stood` counts every target of then.
 */
export function copiedEdits(rows: readonly TargetsGridRowDto[]): {
  edits: GridEdits;
  filled: number;
  stood: number;
} {
  const edits: Record<string, Partial<Record<TargetMetric, string>>> = {};
  let filled = 0;
  let stood = 0;
  for (const row of rows) {
    for (const { metric, target, lastTarget } of row.cells) {
      if (lastTarget === null) continue;
      stood += 1;
      if (lastTarget === target) continue;
      filled += 1;
      edits[row.id] = { ...edits[row.id], [metric]: boxText(lastTarget) };
    }
  }
  return { edits, filled, stood };
}
