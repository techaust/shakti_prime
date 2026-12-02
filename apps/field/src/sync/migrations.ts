import { addColumns, createTable, schemaMigrations } from '@nozbe/watermelondb/Schema/migrations';
import { F4_TABLES, OUTBOX_PHOTOS_COLUMN, SYNC_TABLES } from './schema';

/**
 * The store's schema migrations, so a phone keeps its outbox across an update of the app. Version
 * 2 (F4): the offices and hubs, the expense claims and the photos, and the photos an outbox
 * command waits for.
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
  ],
});
