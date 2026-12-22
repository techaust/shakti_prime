import type { Database } from '@nozbe/watermelondb';
import SQLiteAdapter from '@nozbe/watermelondb/adapters/sqlite';
import { createDatabase } from './database';
import { fieldMigrations } from './migrations';
import { fieldSchema } from './schema';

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
