import { addColumns, createTable, schemaMigrations } from '@nozbe/watermelondb/Schema/migrations';
import {
  F3_TABLES,
  F4_TABLES,
  OUTBOX_PARENT_COLUMN,
  OUTBOX_PHOTOS_COLUMN,
  PHOTO_ACCURACY_COLUMN,
  SYNC_TABLES,
} from './schema';

/**
 * The store's schema migrations, so a phone keeps its outbox across an update of the app. Version
 * 2 (F4): the offices and hubs, the expense claims and the photos, and the photos an outbox
 * command waits for. Version 3 (F3): the visits, checklists, quality checks, surveys and their
 * photos, deliveries and the signatures taken on the phone, a photo's accuracy, and the record an
 * outbox command belongs to.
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
  ],
});
