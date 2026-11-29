import type { Database } from '@nozbe/watermelondb';
import LokiJSAdapter from '@nozbe/watermelondb/adapters/lokijs';
import { createDatabase } from '../sync/database';
import { fieldSchema } from '../sync/schema';

/** An in-memory store on WatermelonDB's LokiJS adapter, for the jest tests in Node. */
export function memoryDatabase(name: string): Database {
  return createDatabase(
    new LokiJSAdapter({
      schema: fieldSchema,
      dbName: name,
      useWebWorker: false,
      // The current behaviour; in Node, with no IndexedDB, LokiJS keeps the store in memory.
      useIncrementalIndexedDB: true,
      extraLokiOptions: { autosave: false },
    }),
  );
}
