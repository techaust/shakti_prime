import { Database } from '@nozbe/watermelondb';
import type { DatabaseAdapter } from '@nozbe/watermelondb/adapters/type';
import LokiJSAdapter from '@nozbe/watermelondb/adapters/lokijs';
import { MODEL_CLASSES } from './models';
import { fieldSchema } from './schema';

/** The store over an adapter: SQLite with JSI on the phone (`native-database.ts`), LokiJS in tests. */
export function createDatabase(adapter: DatabaseAdapter): Database {
  return new Database({ adapter, modelClasses: MODEL_CLASSES });
}

/** An in-memory store on LokiJS, for the jest tests in Node. */
export function memoryDatabase(name = 'field-test'): Database {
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
