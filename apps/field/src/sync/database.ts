import { Database, Q, type Model } from '@nozbe/watermelondb';
import { sanitizedRaw, type DirtyRaw } from '@nozbe/watermelondb/RawRecord';
import type { DatabaseAdapter } from '@nozbe/watermelondb/adapters/type';
import { MODEL_CLASSES } from './models';

/** The rows of each store that hold a change the store refused, until they are read from it again. */
const refused = new WeakMap<Database, Set<Model>>();

/**
 * The store over an adapter: SQLite with JSI on the phone (`native-database.ts`), LokiJS in tests.
 *
 * WatermelonDB changes a row in memory before its batch is written, and leaves the change there when
 * the phone has no room for it: the next sync would send what the disk does not hold, and a page
 * show it. So whatever writes, a refused batch has its rows read from the store again.
 */
export function createDatabase(adapter: DatabaseAdapter): Database {
  const database = new Database({ adapter, modelClasses: MODEL_CLASSES });
  const batch = database.batch.bind(database);
  database.batch = async (...records: Parameters<typeof batch>) => {
    const changed = records
      .flat()
      .filter((row) => isModel(row) && CHANGES_A_ROW.has(row._preparedState ?? ''));
    try {
      await batch(...records);
    } catch (error) {
      const rows = refused.get(database) ?? new Set();
      for (const row of changed) if (isModel(row)) rows.add(row);
      refused.set(database, rows);
      // Unreadable just now, they are read before anything is sent (`readRefusedAgain`).
      await readRefusedAgain(database).catch(() => undefined);
      throw error;
    }
  };
  return database;
}

/** A row taken away is marked as gone in memory too, and nothing may change it from then on. */
const CHANGES_A_ROW: ReadonlySet<string> = new Set(['update', 'destroyPermanently']);

const isModel = (row: unknown): row is Model => typeof row === 'object' && row !== null;

/**
 * Reads again from the store the rows of a refused write that could not be read as it was refused.
 * Whatever sends or changes them asks this first, and fails with it.
 */
export async function readRefusedAgain(database: Database): Promise<void> {
  for (const row of refused.get(database) ?? []) {
    const { collection } = row;
    const [raw] = (await collection.query(Q.where('id', row.id)).unsafeFetchRaw()) as DirtyRaw[];
    if (raw !== undefined) row._raw = sanitizedRaw(raw, collection.schema);
    refused.get(database)?.delete(row);
  }
}
