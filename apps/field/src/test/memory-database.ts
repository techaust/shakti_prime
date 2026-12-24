import type { Database } from '@nozbe/watermelondb';
import LokiJSAdapter from '@nozbe/watermelondb/adapters/lokijs';
import { createDatabase } from '../sync/database';
import { fieldMigrations } from '../sync/migrations';
import type { StoreInside } from '../sync/native-database';
import { fieldSchema } from '../sync/schema';

/** An in-memory store on WatermelonDB's LokiJS adapter, for the jest tests in Node. */
export function memoryDatabase(name: string): Database {
  return createDatabase(
    new LokiJSAdapter({
      schema: fieldSchema,
      migrations: fieldMigrations,
      dbName: name,
      useWebWorker: false,
      // The current behaviour; in Node, with no IndexedDB, LokiJS keeps the store in memory.
      useIncrementalIndexedDB: true,
      extraLokiOptions: { autosave: false },
    }),
  );
}

/** Loki's own schema version, which SQLite keeps outside its tables (`pragma user_version`). */
const LOKI_VERSION = '_loki_schema_version';

interface MemoryStore {
  collections: { name: string; data: Record<string, unknown>[] }[];
}

/** Every row of the store as it lies in memory, by its table; the key-value part among them. */
export async function rawRows(
  database: Database,
): Promise<ReadonlyMap<string, readonly Record<string, unknown>[]>> {
  const rows = new Map<string, Record<string, unknown>[]>();
  await database.adapter.unsafeExecute({
    loki: (store) => {
      for (const { name, data } of (store as unknown as MemoryStore).collections) {
        rows.set(
          name,
          data.filter((row) => row.key !== LOKI_VERSION),
        );
      }
    },
  });
  return rows;
}

/** What `phoneStoreInside` does for SQLite, for the store in memory. */
export const memoryStoreInside: StoreInside = {
  async names(database) {
    return ((await rawRows(database)).get('local_storage') ?? []).map((row) => String(row.key));
  },
  settle: () => Promise.resolve(),
};
