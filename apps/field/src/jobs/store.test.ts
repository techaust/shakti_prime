import { Q } from '@nozbe/watermelondb';
import LokiJSAdapter from '@nozbe/watermelondb/adapters/lokijs';
import { appSchema, tableSchema } from '@nozbe/watermelondb/Schema';
import { schemaMigrations } from '@nozbe/watermelondb/Schema/migrations';
import logger from '@nozbe/watermelondb/utils/common/logger';
import { recordCheckIn } from '../capture/check-in';
import { createDatabase } from '../sync/database';
import { createSyncEngine } from '../sync/engine';
import { fieldMigrations } from '../sync/migrations';
import type { PhotoModel } from '../sync/models';
import { F3_TABLES, fieldSchema, PHOTO_UPLOAD_COLUMNS, SYNC_TABLES } from '../sync/schema';
import { ENTITY, fakeOffice, PERSON } from '../test/fake-office';
import { withUploads } from '../test/with-uploads';

logger.silence();

// F3's store (version 3): a phone on F4's version 2 keeps its outbox and gains F3's tables, a
// photo's accuracy and an outbox command's parent record through one migration step, and the
// schema the app opens is that version.

describe('the store’s version 3', () => {
  it('is reached from version 2 by a migration of its own', () => {
    const steps = fieldMigrations.sortedMigrations;
    expect(steps.map((m) => m.toVersion)).toEqual([2, 3, 4]);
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

// F5's store (version 4): each photo's place in the uploader's queue. A phone updated with
// commands and photos waiting keeps every one, and they reach the office after the update.

/** The store as F3 left it: version 3, the photos without F5's columns. */
const UPLOAD_NAMES = new Set<string>(PHOTO_UPLOAD_COLUMNS.map((c) => c.name));
const versionThree = appSchema({
  version: 3,
  tables: Object.values(fieldSchema.tables).map((table) =>
    table.name === SYNC_TABLES.photos
      ? tableSchema({
          name: table.name,
          columns: table.columnArray.filter((c) => !UPLOAD_NAMES.has(c.name)),
        })
      : table,
  ),
});

describe('the store’s version 4 (F5)', () => {
  it('is the schema the app opens, adding only the photo’s upload columns', () => {
    expect(fieldSchema.version).toBe(4);
    const four = fieldMigrations.sortedMigrations.find((m) => m.toVersion === 4)?.steps ?? [];
    expect(four).toEqual([
      expect.objectContaining({
        type: 'add_columns',
        table: SYNC_TABLES.photos,
        columns: PHOTO_UPLOAD_COLUMNS.map((c) => expect.objectContaining({ name: c.name })),
      }),
    ]);
    for (const column of PHOTO_UPLOAD_COLUMNS) expect(column.isOptional).toBe(true);
  });

  it('keeps the commands and photos waiting across the update, and sends them after it', async () => {
    const office = fakeOffice();
    const before = new LokiJSAdapter({
      schema: versionThree,
      migrations: schemaMigrations({
        migrations: fieldMigrations.sortedMigrations.filter((m) => m.toVersion <= 3),
      }),
      dbName: 'store-v3',
      useWebWorker: false,
      useIncrementalIndexedDB: true,
      // In Node the store is kept in LokiJS's memory adapter; saved on close, so the clone below
      // (the app opened again after the update) reads the same rows.
      extraLokiOptions: { autosave: true, autosaveInterval: 60_000 },
    });
    const old = createSyncEngine(createDatabase(before), office.transport(PERSON), {
      owner: PERSON,
      now: office.now,
    });
    office.setOnline(false);
    const checkInId = await recordCheckIn(old, {
      type: 'office_in',
      entityId: ENTITY,
      photo: {
        uri: 'file:///photos/selfie.jpg',
        contentType: 'image/jpeg',
        size: 120_000,
        sha256: 'f'.repeat(64),
      },
      position: { lat: 26.4508, lng: 74.6399, accuracyM: 12 },
      at: new Date(office.now()).toISOString(),
    });
    expect((await old.waitingCommands()).length).toBe(1);

    // The app is updated: the same store opened at version 4. The clone reads what closing the
    // old store saved and saves nothing itself: Loki's autosave timer would keep jest running.
    const after = await before.testClone({
      schema: fieldSchema,
      migrations: fieldMigrations,
      extraLokiOptions: { autosave: false },
    });
    const database = createDatabase(after);
    const photos = await database.get<PhotoModel>(SYNC_TABLES.photos).query().fetch();
    expect(photos).toHaveLength(1);
    const [kept] = photos;
    expect(kept?.fileId).toBeNull();
    // A photo from before the update is sent under its own id, with no tries yet.
    expect(kept?.uploadKey).toBe(kept?.id);
    expect(kept?.tries).toBe(0);
    expect(kept?.lastReason).toBeNull();
    expect(
      await database.get(SYNC_TABLES.outbox).query(Q.where('status', 'pending')).fetchCount(),
    ).toBe(1);

    office.setOnline(true);
    const transport = office.transport(PERSON);
    const engine = withUploads(
      createSyncEngine(database, transport, { owner: PERSON, now: office.now }),
      transport.photos,
      { now: office.now },
    );
    expect(await engine.syncOnce()).toMatchObject({ kind: 'done', sent: 1 });
    expect([...office.checkIns.keys()]).toEqual([checkInId]);
    expect(office.uploads.size).toBe(1);
  });
});
