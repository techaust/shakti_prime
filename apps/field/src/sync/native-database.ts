import { Q, type Database } from '@nozbe/watermelondb';
import SQLiteAdapter from '@nozbe/watermelondb/adapters/sqlite';
import { createDatabase } from './database';
import { fieldMigrations } from './migrations';
import { fieldSchema, SYNC_TABLES } from './schema';

/**
 * The phone's store: WatermelonDB's own SQLite adapter with JSI (ADR 0012), its native module in
 * the development build. Loaded only by the app's frame, never by a test.
 */
let database: Database | undefined;

export function phoneDatabase(): Database {
  database ??= createDatabase(
    new SQLiteAdapter({
      schema: fieldSchema,
      migrations: fieldMigrations,
      dbName: 'shakti-field',
      jsi: true,
    }),
  );
  return database;
}

/** What the library's own calls cannot reach in a store: its key-value part, and its file. */
export interface StoreInside {
  /** Every name kept beside the tables (`database.localStorage`). */
  names(database: Database): Promise<readonly string[]>;
  /** Leaves nothing removed in the store's files. */
  settle(database: Database): Promise<void>;
}

/**
 * For the phone's SQLite. Emptying the store writes the emptied pages to its log first
 * (`journal_mode = WAL`), so the file beside it holds the old ones until the log is folded in,
 * which also cuts both to their new size.
 */
export const phoneStoreInside: StoreInside = {
  async names(database) {
    const rows = (await database
      .get(SYNC_TABLES.outbox)
      .query(Q.unsafeSqlQuery('select "key" as "id" from "local_storage"'))
      .unsafeFetchRaw()) as { id: string }[];
    return rows.map((row) => row.id);
  },
  settle: (database) =>
    database.adapter.unsafeExecute({ sqlString: 'pragma wal_checkpoint(truncate)' }),
};
