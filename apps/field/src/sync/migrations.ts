import { addColumns, createTable, schemaMigrations } from '@nozbe/watermelondb/Schema/migrations';
import {
  ATTENDANCE_EVENTS_TABLE,
  F3_TABLES,
  F4_TABLES,
  OUTBOX_PARENT_COLUMN,
  OUTBOX_PHOTOS_COLUMN,
  PHOTO_ACCURACY_COLUMN,
  PHOTO_UPLOAD_COLUMNS,
  SYNC_TABLES,
} from './schema';

/**
 * The store's schema migrations, so a phone keeps its outbox across an update of the app. Version
 * 2 (F4): the offices and hubs, the expense claims and the photos, and the photos an outbox
 * command waits for. Version 3 (F3): the visits, checklists, quality checks, surveys and their
 * photos, deliveries and the signatures taken on the phone, a photo's accuracy, and the record an
 * outbox command belongs to. Version 4 (F5): each photo's place in the uploader's queue; every
 * command and photo waiting on the phone stays as it was. Version 5: the person's own check-ins.
 */
export const fieldMigrations = schemaMigrations({
  migrations: [
    {
      toVersion: 2,
      steps: [
        ...F4_TABLES.map((table) => createTable(table)),
        addColumns({ table: SYNC_TABLES.outbox, columns: [OUTBOX_PHOTOS_COLUMN] }),
      ],
    },
    {
      toVersion: 3,
      steps: [
        ...F3_TABLES.map((table) => createTable(table)),
        addColumns({ table: SYNC_TABLES.photos, columns: [PHOTO_ACCURACY_COLUMN] }),
        addColumns({ table: SYNC_TABLES.outbox, columns: [OUTBOX_PARENT_COLUMN] }),
      ],
    },
    {
      toVersion: 4,
      steps: [addColumns({ table: SYNC_TABLES.photos, columns: [...PHOTO_UPLOAD_COLUMNS] })],
    },
    { toVersion: 5, steps: [createTable(ATTENDANCE_EVENTS_TABLE)] },
  ],
});
