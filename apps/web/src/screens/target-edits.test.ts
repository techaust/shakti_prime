import type { TargetMetric, TargetsGridRowDto } from '@shakti/contracts';
import { describe, expect, it } from 'vitest';
import { boxText, changesIn, copiedEdits, isChanged, typedTarget, withSaved } from './target-edits';

const row = (
  id: string,
  cells: Partial<Record<TargetMetric, [target: number | null, last?: number | null]>>,
): TargetsGridRowDto => ({
  id,
  name: id,
  scope: 'caller',
  teamId: 'team',
  cells: (['calls', 'qualified', 'orders', 'kw'] as const).map((metric) => {
    const [target = null, lastTarget = null] = cells[metric] ?? [];
    return { metric, target, actual: 0, fraction: null, behind: false, lastTarget };
  }),
});

describe('what a box holds', () => {
  it('is a target with at most two decimals, with or without its commas', () => {
    expect(typedTarget('900')).toBe(900);
    expect(typedTarget(' 2,700 ')).toBe(2700);
    expect(typedTarget('12.5')).toBe(12.5);
    expect(typedTarget('1000000')).toBe(1_000_000);
  });

  it('takes a comma between thousands alone, and never reads 7,5 as 75', () => {
    expect(typedTarget('1,25,000')).toBe(125_000);
    for (const typed of ['7,5', '12,34', '1,250,000', '0,75', '1,', '9 00']) {
      expect(typedTarget(typed), typed).toBeUndefined();
    }
  });

  it('is no target when it is empty or nought', () => {
    for (const none of ['', '  ', '0', '0.00']) expect(typedTarget(none), none).toBeNull();
  });

  it('is refused when it is no number a target may be', () => {
    for (const wrong of ['nine', '-5', '1.234', '1000000.01', '1e3', '5.', '.5']) {
      expect(typedTarget(wrong), wrong).toBeUndefined();
    }
  });

  it('is written as the screens write numbers, and read back the same', () => {
    for (const target of [2700, 12.5, 150000, null]) {
      expect(typedTarget(boxText(target)), String(target)).toBe(target);
    }
    expect(boxText(150000)).toBe('1,50,000');
  });

  it('is a change only when it says another target', () => {
    expect(isChanged(undefined, 900)).toBe(false);
    expect(isChanged('900.0', 900)).toBe(false);
    expect(isChanged('', null)).toBe(false);
    expect(isChanged('750', 900)).toBe(true);
    expect(isChanged('', 900)).toBe(true);
    expect(isChanged('nine', 900)).toBe(true);
  });
});

describe('the changes to send', () => {
  it('are each changed box once, in the grid’s order, with what cannot be sent apart', () => {
    const rows = [row('Neha', { calls: [900], kw: [60] }), row('Rakesh', { calls: [900] })];
    const { changes, wrong } = changesIn(rows, {
      Rakesh: { calls: '', qualified: '60', orders: 'many' },
      Neha: { calls: '900', kw: '75' },
      Gone: { calls: '5' },
    });
    expect(changes.map((c) => [c.row.id, c.metric, c.was, c.value])).toEqual([
      ['Neha', 'kw', 60, 75],
      ['Rakesh', 'calls', 900, null],
      ['Rakesh', 'qualified', null, 60],
    ]);
    expect(wrong.map((w) => [w.row.id, w.metric])).toEqual([['Rakesh', 'orders']]);
  });
});

describe('what was saved since the grid was read', () => {
  it('is what stands, so a saved box is no change, and other rows stay the same rows', () => {
    const rows = [row('Neha', { calls: [900], kw: [60] }), row('Rakesh', { calls: [900] })];
    const now = withSaved(rows, { Neha: { calls: null, kw: 75 } });
    expect(now[0]?.cells.map((c) => c.target)).toEqual([null, null, null, 75]);
    expect(now[1]).toBe(rows[1]);
    const typed = { Neha: { calls: '', kw: '75' }, Rakesh: { calls: '750' } };
    expect(changesIn(now, typed).changes.map((c) => [c.row.id, c.value])).toEqual([
      ['Rakesh', 750],
    ]);
  });
});

describe('Copy last month', () => {
  it('fills the boxes whose target is another one now, and takes nothing away', () => {
    const rows = [
      row('Neha', { calls: [900, 800], qualified: [60, 60] }),
      // Taken away since: it comes back. Set since: it stays.
      row('Rakesh', { calls: [null, 750], kw: [70, null] }),
    ];
    const { edits, filled, stood } = copiedEdits(rows);
    expect(edits).toEqual({ Neha: { calls: '800' }, Rakesh: { calls: '750' } });
    expect([filled, stood]).toEqual([2, 3]);
    expect(changesIn(rows, edits).changes.map((c) => c.value)).toEqual([800, 750]);
  });

  it('fills nothing when the targets carried over as they were', () => {
    expect(copiedEdits([row('Neha', { calls: [900, 900] })])).toEqual({
      edits: {},
      filled: 0,
      stood: 1,
    });
  });
});
