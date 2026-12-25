import { Database, Q } from '@nozbe/watermelondb';
import LokiJSAdapter from '@nozbe/watermelondb/adapters/lokijs';
import { appSchema, tableSchema } from '@nozbe/watermelondb/Schema';
import { schemaMigrations } from '@nozbe/watermelondb/Schema/migrations';
import logger from '@nozbe/watermelondb/utils/common/logger';
import { recordCheckIn } from '../capture/check-in';
import { draftsKey } from '../capture/draft-people';
import { keptDrafts } from '../capture/drafts';
import { createDatabase } from '../sync/database';
import { createSyncEngine } from '../sync/engine';
import { fieldMigrations } from '../sync/migrations';
import { MODEL_CLASSES, type OutboxModel, type PhotoModel } from '../sync/models';
import {
  ATTENDANCE_EVENTS_TABLE,
  F3_TABLES,
  fieldSchema,
  PHOTO_UPLOAD_COLUMNS,
  SYNC_TABLES,
} from '../sync/schema';
import { ENTITY, fakeOffice, officeId, PERSON } from '../test/fake-office';
import { withUploads } from '../test/with-uploads';

logger.silence();

// F3's store (version 3): a phone on F4's version 2 keeps its outbox and gains F3's tables, a
// photo's accuracy and an outbox command's parent record through one migration step, and the
// schema the app opens is that version.

describe('the store’s version 3', () => {
  it('is reached from version 2 by a migration of its own', () => {
    const steps = fieldMigrations.sortedMigrations;
    expect(steps.map((m) => m.toVersion)).toEqual([2, 3, 4, 5]);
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

/** The tables there were before the check-ins'. */
const before5 = Object.values(fieldSchema.tables).filter(
  (table) => table.name !== SYNC_TABLES.attendanceEvents,
);

/** A store as an app of those versions opened it, with the models of its tables. */
const olderDatabase = (adapter: LokiJSAdapter) =>
  new Database({
    adapter,
    modelClasses: MODEL_CLASSES.filter((model) => model.table !== SYNC_TABLES.attendanceEvents),
  });

/** The store as F3 left it: version 3, the photos without F5's columns. */
const UPLOAD_NAMES = new Set<string>(PHOTO_UPLOAD_COLUMNS.map((c) => c.name));
const versionThree = appSchema({
  version: 3,
  tables: before5.map((table) =>
    table.name === SYNC_TABLES.photos
      ? tableSchema({
          name: table.name,
          columns: table.columnArray.filter((c) => !UPLOAD_NAMES.has(c.name)),
        })
      : table,
  ),
});

describe('the store’s version 4 (F5)', () => {
  it('adds only the photo’s upload columns', () => {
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
    const old = createSyncEngine(olderDatabase(before), office.transport(PERSON), {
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

// Version 5: the person's own check-ins. An app updated with everything it can hold unsent opens
// with all of it: the commands, one of them waiting for the person's choice, the photo, the
// signature, and what was typed and not saved, the claim under its own id from then on.

const versionFour = appSchema({
  version: 4,
  tables: before5.map((table) => tableSchema({ name: table.name, columns: table.columnArray })),
});

describe('the store’s version 5', () => {
  it('is the schema the app opens, adding only the check-ins’ table', () => {
    expect(fieldSchema.version).toBe(5);
    const five = fieldMigrations.sortedMigrations.find((m) => m.toVersion === 5)?.steps ?? [];
    expect(five).toEqual([
      expect.objectContaining({
        type: 'create_table',
        schema: expect.objectContaining({ name: ATTENDANCE_EVENTS_TABLE.name }),
      }),
    ]);
  });

  it('opens a version 4 store with its drafts and its unsent work whole', async () => {
    const office = fakeOffice();
    const before = new LokiJSAdapter({
      schema: versionFour,
      migrations: schemaMigrations({
        migrations: fieldMigrations.sortedMigrations.filter((m) => m.toVersion <= 4),
      }),
      dbName: 'store-v4',
      useWebWorker: false,
      useIncrementalIndexedDB: true,
      extraLokiOptions: { autosave: true, autosaveInterval: 60_000 },
    });
    const oldStore = olderDatabase(before);
    const old = createSyncEngine(oldStore, office.transport(PERSON), {
      owner: PERSON,
      now: office.now,
    });
    const photoId = await old.addPhoto({
      purpose: 'expense_receipt',
      entityId: ENTITY,
      uri: 'file:///photos/bill.jpg',
      name: 'bill.jpg',
      contentType: 'image/jpeg',
      size: 90_000,
      sha256: 'e'.repeat(64),
      takenAt: new Date(office.now()).toISOString(),
    });
    const stepId = officeId();
    for (const recordId of [stepId, officeId()]) {
      await old.enqueue({
        recordId,
        collection: 'project_milestones',
        name: 'projects.milestone.complete',
        input: { entityId: ENTITY, projectId: officeId(), milestoneKey: 'step_1' },
      });
    }
    const claim = {
      id: officeId(),
      entityId: ENTITY,
      known: false,
      lines: [
        {
          id: officeId(),
          category: 'fuel',
          spentOn: '2026-11-27',
          amount: '640',
          description: 'Diesel',
          receiptFileId: photoId,
          projectId: null,
        },
      ],
    };
    const claimWork = { claim, saved: null, localPhotos: [photoId] };
    const jobId = officeId();
    const survey = { staticLevelM: { text: '120', at: 1 } };
    await oldStore.write(async () => {
      const [first] = await oldStore
        .get<OutboxModel>(SYNC_TABLES.outbox)
        .query(Q.where('record_id', stepId))
        .fetch();
      // As version 4 kept a conflict: the office's record, with nobody named in it.
      await first?.update((r) => {
        r._setRaw('status', 'conflict');
        r._setRaw('reason', 'state_changed');
        r._setRaw('server', JSON.stringify({ state: 'skipped' }));
      });
      await oldStore.localStorage.set(draftsKey(PERSON), {
        'claim:': { kind: 'claim', projectId: null, value: claimWork },
        [`survey:${jobId}`]: {
          kind: 'survey',
          projectId: jobId,
          // It said that the office keeps the remarks of a box left blank.
          value: { ...survey, remarks: { text: '', at: 1 } },
        },
      });
    });

    const database = createDatabase(
      await before.testClone({
        schema: fieldSchema,
        migrations: fieldMigrations,
        extraLokiOptions: { autosave: false },
      }),
    );
    expect(await database.get(SYNC_TABLES.attendanceEvents).query().fetchCount()).toBe(0);
    const engine = createSyncEngine(database, office.transport(PERSON), {
      owner: PERSON,
      now: office.now,
    });
    expect(await engine.waitingCommands()).toHaveLength(1);
    expect((await engine.toCheck()).map((row) => row.server)).toEqual([{ state: 'skipped' }]);
    const photos = await database.get<PhotoModel>(SYNC_TABLES.photos).query().fetch();
    expect(photos.map((p) => p.id)).toEqual([photoId]);
    // The claim's days, which that version kept as the office writes them, are as they are typed.
    const lines = claim.lines.map((line) => ({ ...line, spentOn: '27-11-2026' }));
    const typed = { ...claimWork, claim: { ...claim, lines } };
    expect(await keptDrafts(engine)).toEqual([
      { kind: `claim:${claim.id}`, projectId: null, value: typed },
      { kind: 'survey', projectId: jobId, value: survey },
    ]);
  });
});
