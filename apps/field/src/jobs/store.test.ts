import { fieldMigrations } from '../sync/migrations';
import { F3_TABLES, fieldSchema, SYNC_TABLES } from '../sync/schema';

// F3's store (version 3): a phone on F4's version 2 keeps its outbox and gains F3's tables, a
// photo's accuracy and an outbox command's parent record through one migration step, and the
// schema the app opens is that version.

describe('the store’s version 3', () => {
  it('is the schema the app opens, reached from version 2 by a migration of its own', () => {
    expect(fieldSchema.version).toBe(3);
    const steps = fieldMigrations.sortedMigrations;
    expect(steps.map((m) => m.toVersion)).toEqual([2, 3]);
    const three = steps.find((m) => m.toVersion === 3)?.steps ?? [];
    const created = three.flatMap((s) => (s.type === 'create_table' ? [s.schema.name] : []));
    expect(created.sort()).toEqual(F3_TABLES.map((t) => t.name).sort());
    expect(three).toContainEqual(
      expect.objectContaining({
        type: 'add_columns',
        table: SYNC_TABLES.photos,
        columns: [expect.objectContaining({ name: 'accuracy_m' })],
      }),
    );
    expect(three).toContainEqual(
      expect.objectContaining({
        type: 'add_columns',
        table: SYNC_TABLES.outbox,
        columns: [expect.objectContaining({ name: 'parent_id' })],
      }),
    );
  });

  it('keeps the photo’s accuracy, the command’s parent and each F3 table in the schema', () => {
    expect(Object.keys(fieldSchema.tables[SYNC_TABLES.photos]?.columns ?? {})).toContain(
      'accuracy_m',
    );
    expect(Object.keys(fieldSchema.tables[SYNC_TABLES.outbox]?.columns ?? {})).toContain(
      'parent_id',
    );
    for (const table of F3_TABLES) expect(fieldSchema.tables[table.name]).toBeDefined();
  });
});
