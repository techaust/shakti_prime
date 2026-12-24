import type { Database } from '@nozbe/watermelondb';
import { phoneStoreInside } from './native-database';

// The adapter for the phone is native, so what it is told is checked here and the file itself on a
// phone (docs/runs/phase7/fu-phone-empty.md, the pilot's steps).

jest.mock('./database', () => ({ createDatabase: () => undefined }));
jest.mock('@nozbe/watermelondb/adapters/sqlite', () => ({ default: jest.fn() }));

describe('the inside of the phone’s store', () => {
  it('names every key kept beside the tables, by reading the library’s own table', async () => {
    const query = jest.fn(() => ({
      unsafeFetchRaw: () => Promise.resolve([{ id: 'sync.owner' }, { id: 'drafts.people' }]),
    }));
    const database = { get: () => ({ query }) } as unknown as Database;
    expect(await phoneStoreInside.names(database)).toEqual(['sync.owner', 'drafts.people']);
    expect(JSON.stringify(query.mock.calls)).toContain('from \\"local_storage\\"');
  });

  it('folds the log beside the file into it and cuts it to nothing', async () => {
    const unsafeExecute = jest.fn(() => Promise.resolve());
    await phoneStoreInside.settle({ adapter: { unsafeExecute } } as unknown as Database);
    expect(unsafeExecute.mock.calls).toEqual([[{ sqlString: 'pragma wal_checkpoint(truncate)' }]]);
  });
});
