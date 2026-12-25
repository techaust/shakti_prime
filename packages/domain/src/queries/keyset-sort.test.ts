import { newId } from '@shakti/contracts';
import { sql, type SQL } from 'drizzle-orm';
import { PgDialect } from 'drizzle-orm/pg-core';
import { describe, expect, it } from 'vitest';
import {
  afterCursor,
  keysetOrder,
  mergeParts,
  nextCursor,
  orderTerms,
  type SortKeys,
} from './keyset-sort';
import { encodeCursor } from './parse-input';

const dialect = new PgDialect();
const text = (q: SQL) => dialect.sqlToQuery(q).sql;

const keys: SortKeys<'name' | 'seen' | 'on'> = {
  name: { expr: sql`"name"`, type: 'text', nullable: false },
  seen: { expr: sql`"seen_at"`, type: 'timestamptz', nullable: true },
  on: { expr: sql`"is_on"`, type: 'boolean', nullable: false },
};
const id = sql`"id"`;
type Column = 'name' | 'seen' | 'on';
const listOrder: { column: Column; direction: 'asc' | 'desc' } = {
  column: 'name',
  direction: 'asc',
};
const byName = keysetOrder(keys, id, undefined, listOrder);
const bySeenDown = keysetOrder(keys, id, { column: 'seen', direction: 'desc' }, listOrder);

describe('keysetOrder', () => {
  it('takes the asked-for column, or the list’s own order', () => {
    expect(byName.name).toBe('name');
    expect(bySeenDown).toMatchObject({ name: 'seen', direction: 'desc' });
  });
});

describe('orderTerms', () => {
  it('puts empty values last only for a column that can be empty, and ties by id', () => {
    expect(orderTerms(byName).map(text)).toEqual(['"name" asc', '"id" asc']);
    expect(orderTerms(bySeenDown).map(text)).toEqual(['"seen_at" desc nulls last', '"id" desc']);
  });
});

describe('afterCursor and nextCursor', () => {
  it('compares the value and id as a tuple, with empty values after the rest', () => {
    const cursor = nextCursor(bySeenDown, true, {
      value: '2026-09-28 10:00:00.123456+00',
      id: newId(),
    });
    expect(cursor).not.toBeNull();
    const where = afterCursor(bySeenDown, cursor ?? undefined);
    expect(where === undefined ? '' : text(where)).toBe(
      '(("seen_at", "id") < ($1::text::timestamptz, $2::uuid) or "seen_at" is null)',
    );
  });

  it('continues among empty values by id after an empty one', () => {
    const cursor = nextCursor(bySeenDown, true, { value: null, id: newId() });
    const where = afterCursor(bySeenDown, cursor ?? undefined);
    expect(where === undefined ? '' : text(where)).toBe('("seen_at" is null and "id" < $1::uuid)');
  });

  it('gives no cursor on the last page, and no condition on the first', () => {
    expect(nextCursor(byName, false, { value: 'Asha', id: newId() })).toBeNull();
    expect(nextCursor(byName, true, undefined)).toBeNull();
    expect(afterCursor(byName, undefined)).toBeUndefined();
  });

  it('refuses a cursor made for another order, or one whose value is not of the column’s kind', () => {
    const named = nextCursor(byName, true, { value: 'Asha', id: newId() }) ?? '';
    expect(() => afterCursor(bySeenDown, named)).toThrow(
      expect.objectContaining({ code: 'validation_failed' }),
    );
    const onOrder = keysetOrder(keys, id, { column: 'on', direction: 'asc' }, listOrder);
    const forged = encodeCursor({ s: 'on.asc', v: 'yes', id: newId() });
    expect(() => afterCursor(onOrder, forged)).toThrow(
      expect.objectContaining({ code: 'validation_failed' }),
    );
    expect(() => afterCursor(byName, 'bm90IGEgY3Vyc29y')).toThrow(
      expect.objectContaining({ code: 'validation_failed' }),
    );
  });
});

describe('mergeParts', () => {
  const mergeable: SortKeys<'changed' | 'score' | 'name'> = {
    changed: { expr: sql`"updated_at"`, type: 'timestamptz', nullable: false },
    score: { expr: sql`"score"`, type: 'integer', nullable: false },
    name: { expr: sql`"name"`, type: 'text', nullable: false },
  };
  const order = (column: 'changed' | 'score' | 'name', direction: 'asc' | 'desc') =>
    keysetOrder(mergeable, id, { column, direction }, { column, direction });
  const row = (value: string, rowId: string) => ({ place: { value, id: rowId } });
  const idsOf = (rows: { place: { id: string } }[]) => rows.map((r) => r.place.id);

  it('orders timestamps to the microsecond, with or without a fraction, and ties by id', () => {
    const parts = [
      {
        rows: [
          row('2026-12-22 10:00:01+00', 'e'),
          row('2026-12-22 10:00:00.12+00', 'c'),
          row('2026-12-22 10:00:00+00', 'a'),
        ],
        more: false,
      },
      {
        rows: [row('2026-12-22 10:00:00.123456+00', 'd'), row('2026-12-22 10:00:00.12+00', 'b')],
        more: false,
      },
    ];
    expect(idsOf(mergeParts(order('changed', 'desc'), parts, 10).rows)).toEqual([
      'e',
      'd',
      'c',
      'b',
      'a',
    ]);
    const up = parts.map((p) => ({ ...p, rows: [...p.rows].reverse() }));
    expect(idsOf(mergeParts(order('changed', 'asc'), up, 10).rows)).toEqual([
      'a',
      'b',
      'c',
      'd',
      'e',
    ]);
  });

  it('orders a number as a number, not as text', () => {
    const parts = [
      { rows: [row('100', 'a'), row('9', 'b')], more: false },
      { rows: [row('50', 'c')], more: false },
    ];
    expect(idsOf(mergeParts(order('score', 'desc'), parts, 10).rows)).toEqual(['a', 'c', 'b']);
  });

  it('cuts at the page and says more follow when a row, or a part, was left out', () => {
    const parts = [
      { rows: [row('9', 'a'), row('7', 'b')], more: false },
      { rows: [row('8', 'c')], more: false },
    ];
    expect(mergeParts(order('score', 'desc'), parts, 2)).toMatchObject({ more: true });
    expect(idsOf(mergeParts(order('score', 'desc'), parts, 2).rows)).toEqual(['a', 'c']);
    expect(mergeParts(order('score', 'desc'), parts, 3).more).toBe(false);
    const cut = parts.map((p, i) => ({ ...p, more: i === 0 }));
    expect(mergeParts(order('score', 'desc'), cut, 3).more).toBe(true);
  });

  it('refuses an order it cannot repeat', () => {
    const parts = [{ rows: [row('Asha', 'a'), row('asha', 'b')], more: false }];
    expect(() => mergeParts(order('name', 'asc'), parts, 2)).toThrow(/not merged/);
    expect(() => mergeParts(bySeenDown, parts, 2)).toThrow(/not merged/);
  });

  it('takes a row two parts hold once, as the first part has it', () => {
    const parts = [
      {
        rows: [
          { ...row('9', 'a'), from: 1 },
          { ...row('7', 'b'), from: 1 },
        ],
        more: false,
      },
      {
        rows: [
          { ...row('9', 'a'), from: 2 },
          { ...row('5', 'c'), from: 2 },
        ],
        more: false,
      },
    ];
    const merged = mergeParts(order('score', 'desc'), parts, 3);
    expect(merged.rows.map((r) => [r.place.id, r.from])).toEqual([
      ['a', 1],
      ['b', 1],
      ['c', 2],
    ]);
    // Three rows are the whole page, not the four the parts brought.
    expect(merged.more).toBe(false);
  });

  it('orders by further columns before the id, each by its own type', () => {
    const at = (value: string, seen: string, rowId: string) => ({
      place: { value, then: [seen], id: rowId },
    });
    const surest = { key: mergeable.score, direction: 'desc', then: ['timestamptz'] } as const;
    const parts = [
      {
        rows: [at('90', '2026-12-22 10:00:00+00', 'a'), at('9', '2026-12-22 12:00:00+00', 'd')],
        more: false,
      },
      {
        rows: [at('90', '2026-12-22 09:00:00+00', 'c'), at('90', '2026-12-22 09:00:00+00', 'b')],
        more: false,
      },
    ];
    expect(idsOf(mergeParts(surest, parts, 10).rows)).toEqual(['a', 'c', 'b', 'd']);
  });

  it('puts texts where the database put them, and refuses a row it did not place', () => {
    const parts = [
      { rows: [row('Élan', 'a'), row('Zed', 'b')], more: false },
      { rows: [row('obrien', 'c')], more: false },
    ];
    const places = new Map([
      ['a', 0],
      ['c', 1],
      ['b', 2],
    ]);
    expect(idsOf(mergeParts(order('name', 'asc'), parts, 10, places).rows)).toEqual([
      'a',
      'c',
      'b',
    ]);
    expect(() => mergeParts(order('name', 'asc'), parts, 10, new Map([['a', 0]]))).toThrow(
      /no place/,
    );
  });
});
