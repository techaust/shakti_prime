import { Database } from '@nozbe/watermelondb';
import type { DatabaseAdapter } from '@nozbe/watermelondb/adapters/type';
import { MODEL_CLASSES } from './models';

/** The store over an adapter: SQLite with JSI on the phone (`native-database.ts`), LokiJS in tests. */
export function createDatabase(adapter: DatabaseAdapter): Database {
  return new Database({ adapter, modelClasses: MODEL_CLASSES });
}
