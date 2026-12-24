import type { Database } from '@nozbe/watermelondb';

/*
 * A phone the office ordered emptied (`auth/empty-phone.ts`): its whole store goes, and nothing the
 * app had under way (a sync, a photo being kept, a form being typed, an upload) may write into it
 * afterwards. Work begun before never writes again; what is begun after, for whoever signs in next,
 * writes as ever. A plain sign-out is not this: there a photo being kept still lands, for its
 * person's next sign-in.
 */

/** How often each store was emptied whole since the app started. */
const timesEmptied = new WeakMap<Database, number>();
const soFar = (database: Database) => timesEmptied.get(database) ?? 0;

/** The store was emptied while the work that wanted to write was under way. */
export class StoreEmptiedError extends Error {
  constructor() {
    super('the store was emptied while the work was under way');
    this.name = 'StoreEmptiedError';
  }
}

/** Ends every work begun until now: from here on none of it writes. */
export function endWorkUnderWay(database: Database): void {
  timesEmptied.set(database, soFar(database) + 1);
}

/** The store's writes for work that begins now, and whether the store was emptied since. */
export function writesUntilEmptied(database: Database) {
  const at = soFar(database);
  const gone = () => soFar(database) !== at;
  return {
    gone,
    write: <T>(work: () => Promise<T>): Promise<T> =>
      database.write(async () => {
        if (gone()) throw new StoreEmptiedError();
        return work();
      }),
  };
}
