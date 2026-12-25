import { DomainError, type FileReservation } from '@shakti/contracts';
import type { CommandContext } from '../command/context';
import { sha256Hex, type FileStore } from '../ports/file-store';
import { pagesFolder, namedKeys, type KeyedFile } from './stored-keys';

/*
 * The one place that puts bytes in the file store (docs/04-architecture.md §9). An erasure, a
 * retention period and the clean start all find a file by its row, so bytes are stored only under
 * a key whose row stands already: `storeRowFirst()` for a file the platform makes or fetches, and
 * `storeBeside()` for what the checks keep beside an upload. A source rule
 * (`apps/web/src/files/store-writes.test.ts`) fails on a store's `put` anywhere else.
 */

/** The bytes a row is about to vouch for are not in the store, or not the ones it names. */
export class StoredBytesMissing extends DomainError {
  constructor(key: string) {
    super('integration_unavailable', `the store holds other bytes than recorded, or none: ${key}`);
    this.name = 'StoredBytesMissing';
  }
}

/**
 * The bytes under the key, or what their row says of them, are another try's: they must go before
 * this one stores and records its own.
 */
export class StoredBytesOther extends StoredBytesMissing {}

/**
 * Called by the command that makes a file `ready`, after it wrote the row and so holds it until
 * its transaction ends: the store has exactly the bytes the row names. Bytes are deleted only by
 * whoever holds the row, so once this passes nobody deletes them before the row is `ready`.
 */
export async function assertBytesStored(
  ctx: Pick<CommandContext, 'fileStore'>,
  file: { bucket: string; key: string; size: number; sha256: string },
): Promise<void> {
  const store = ctx.fileStore;
  if (store === undefined) {
    throw new DomainError('internal', 'a stored file is recorded only with its store at hand');
  }
  if (store.bucket !== file.bucket) {
    throw new DomainError('internal', 'a stored file is recorded with the store that holds it');
  }
  const stored = await store.head(file.key);
  if (stored?.size !== file.size || stored.sha256 !== file.sha256) {
    throw new StoredBytesMissing(file.key);
  }
}

export interface RowFirst<T> {
  store: FileStore;
  key: string;
  bytes: Uint8Array;
  contentType: string;
  /** Writes the file's row, `pending`, or says why no bytes are wanted. */
  reserve: () => Promise<FileReservation>;
  /** Makes the row `ready` for exactly these bytes (`assertBytesStored()` in its command). */
  record: (stored: Uint8Array) => Promise<T>;
  /**
   * Has the bytes under the key deleted (`files.file.drop_bytes`), unless the row holds them:
   * - `again`: they are another try's, and this one goes on to store its own;
   * - otherwise nothing could be recorded. What it throws then is passed to `dropFailed` and goes
   *   no further. The store may still carry that deletion out, so a file whose key a later try uses
   *   again is marked there (`files.file.record_refused`), and that try waits a minute.
   * Left out where the caller may not delete, and what it stores says the same on every try: what
   * another try stored is recorded as it is, and after a failure the row stays `pending`, and the
   * hourly files sweep takes both a day later.
   */
  drop?: (again: boolean) => Promise<unknown>;
  dropFailed?: (error: unknown) => void | Promise<void>;
}

export type RowFirstOutcome<T> =
  | { outcome: 'stored'; recorded: T; bytes: Uint8Array }
  /** An earlier try, or one beside this, stored and recorded the file. */
  | { outcome: 'recorded' }
  /** The file was deleted or refused meanwhile (an erasure, a newer file): nothing is stored. */
  | { outcome: 'refused' };

/** How often a run stores again when its bytes were dropped, or were not the ones that lay there. */
const TRIES = 5;

/**
 * Stores a file's bytes: its row first, then the bytes, then the row made `ready`. What is left
 * when the process dies on the way, and what finds it:
 * - after the row: a `pending` row and no bytes; the next delivery goes on from it, and the hourly
 *   files sweep refuses it a day later;
 * - after the bytes: a `pending` row and its bytes; the same two, and an erasure that knows the
 *   customer by the row;
 * - after the record: nothing is left to do.
 * The store keeps the first bytes put under a key, and what a paper says may change between two
 * tries (a customer is erased, a person's records grow), so a run never records what another left
 * there: it has it dropped under the row and stores its own.
 * Two runs of one file may be anywhere in here at once. A run whose bytes another dropped finds that
 * out while it holds the row (`StoredBytesMissing`), and stores them again; once one is recorded, the
 * other's next reservation says so.
 */
export async function storeRowFirst<T>(file: RowFirst<T>): Promise<RowFirstOutcome<T>> {
  const drop = async () => {
    try {
      await file.drop?.(false);
    } catch (error) {
      await file.dropFailed?.(error);
    }
  };
  for (let attempt = 1; ; attempt += 1) {
    const reservation = await file.reserve();
    if (reservation !== 'reserved') return { outcome: reservation };
    try {
      await file.store.put(file.key, file.bytes, file.contentType);
      const stored = await storedAs(file);
      return { outcome: 'stored', recorded: await file.record(stored), bytes: stored };
    } catch (error) {
      let cause = error;
      if (error instanceof StoredBytesMissing && attempt < TRIES) {
        try {
          if (error instanceof StoredBytesOther) await file.drop?.(true);
          continue;
        } catch (refused) {
          cause = refused;
        }
      }
      await drop();
      throw cause;
    }
  }
}

/** The bytes under a key just put there: these, or another try's where nobody may delete them. */
async function storedAs<T>({ store, key, bytes, drop }: RowFirst<T>): Promise<Uint8Array> {
  const there = await store.head(key);
  if (there?.size === bytes.length && there.sha256 === sha256Hex(bytes)) return bytes;
  if (drop !== undefined) throw new StoredBytesOther(key);
  const stored = await store.get(key);
  if (stored === undefined) throw new StoredBytesMissing(key);
  return stored;
}

/** Where the store keeps the number of its last whole round (`docs/05-database.md` §7). */
export const ROUND_MARKS = 'stored-files-round/';
const ROUND_MARK = /^stored-files-round\/([0-9]{10})[.]json$/;

/** The number of the last whole round this store knows of; undefined before the first. */
export async function storedRoundMark(store: FileStore): Promise<number | undefined> {
  let last: number | undefined;
  for (let after: string | undefined; ;) {
    const page = await store.list(ROUND_MARKS, after === undefined ? {} : { after });
    for (const { key } of page.keys) {
      const number = Number(ROUND_MARK.exec(key)?.[1] ?? 0);
      if (number > (last ?? 0)) last = number;
    }
    if (page.next === undefined) return last;
    after = page.next;
  }
}

/**
 * Leaves a whole round's number and day in the store, the one thing stored with no row: it is what a
 * database put back from a copy does not know. The new one is stored before the older ones go, so
 * the store is never without.
 */
export async function keepRoundMark(store: FileStore, round: number, at: Date): Promise<void> {
  const key = `${ROUND_MARKS}${String(round).padStart(10, '0')}.json`;
  const text = JSON.stringify({ round, finishedAt: at.toISOString() });
  await store.put(key, new TextEncoder().encode(text), 'application/json');
  const { keys } = await store.list(ROUND_MARKS);
  for (const older of keys) if (older.key < key) await store.delete(older.key);
}

/**
 * Stores what the checks keep beside an upload whose row stands: its checked copy, or a masked
 * page of it. The key must be one the row answers for (`stored-keys.ts`), so an erasure or a
 * refusal that comes meanwhile deletes it with the rest. The checks may make another copy on another
 * try, so where one lies there already, `dropOther` has it deleted under the upload's row and these
 * bytes take its place; the command that records the copy looks once more (`assertBytesStored()`).
 */
export async function storeBeside(
  store: FileStore,
  file: KeyedFile,
  key: string,
  bytes: Uint8Array,
  contentType: string,
  dropOther?: () => Promise<unknown>,
): Promise<void> {
  const page = file.contentType === 'application/pdf' && key.startsWith(pagesFolder(file));
  if (!page && !namedKeys(file).includes(key)) {
    throw new DomainError('internal', 'a file’s checks store only under the keys its row names');
  }
  await store.put(key, bytes, contentType);
  if (dropOther === undefined) return;
  const there = await store.head(key);
  if (there?.size === bytes.length && there.sha256 === sha256Hex(bytes)) return;
  await dropOther();
  await store.put(key, bytes, contentType);
}
