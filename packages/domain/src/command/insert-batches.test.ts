import { schema } from '@shakti/db';
import { getTableColumns } from 'drizzle-orm';
import { describe, expect, it } from 'vitest';
import { insertBatches, MAX_BIND_VALUES } from './insert-batches';

const rows = (n: number) => Array.from({ length: n }, (_, i) => i);

describe('insertBatches', () => {
  const tables = { bins: schema.bins, auditLogs: schema.auditLogs, outbox: schema.outboxEvents };

  it.each(Object.entries(tables))(
    'fills each %s batch up to the limit and no further',
    (_name, table) => {
      const columns = Object.keys(getTableColumns(table)).length;
      const full = Math.floor(MAX_BIND_VALUES / columns);
      // The largest batch binds no more than the limit; one more row would pass it.
      expect(full * columns).toBeLessThanOrEqual(MAX_BIND_VALUES);
      expect((full + 1) * columns).toBeGreaterThan(MAX_BIND_VALUES);
      expect(insertBatches(table, rows(full)).map((b) => b.length)).toEqual([full]);
      expect(insertBatches(table, rows(full + 1)).map((b) => b.length)).toEqual([full, 1]);
      expect(insertBatches(table, rows(3 * full)).map((b) => b.length)).toEqual([full, full, full]);
    },
  );

  it('keeps every row once, in order, and makes no batch of nothing', () => {
    const many = rows(20_000);
    const batches = insertBatches(schema.auditLogs, many);
    expect(batches.flat()).toEqual(many);
    expect(insertBatches(schema.auditLogs, [])).toEqual([]);
  });

  it('takes a lower limit, and refuses one below a single row', () => {
    const columns = Object.keys(getTableColumns(schema.bins)).length;
    expect(insertBatches(schema.bins, rows(5), 2 * columns).map((b) => b.length)).toEqual([
      2, 2, 1,
    ]);
    expect(() => insertBatches(schema.bins, rows(1), columns - 1)).toThrow(RangeError);
  });
});
