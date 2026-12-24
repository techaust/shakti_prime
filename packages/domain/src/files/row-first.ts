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
   * Has the bytes deleted when they could not be recorded (`files.file.drop_bytes`), unless the
   * row holds them after all. What it throws is passed to `dropFailed` and goes no further. Left
   * out where the caller may not delete: the row stays `pending`, and the hourly files sweep takes
   * both a day later.
   */
  drop?: () => Promise<unknown>;
  dropFailed?: (error: unknown) => void;
}

export type RowFirstOutcome<T> =
  | { outcome: 'stored'; recorded: T; bytes: Uint8Array }
  /** An earlier try, or one beside this, stored and recorded the file. */
  | { outcome: 'recorded' }
  /** The file was deleted or refused meanwhile (an erasure, a newer file): nothing is stored. */
  | { outcome: 'refused' };

/** How often a run stores again when another run of the same file dropped its bytes meanwhile. */
const TRIES = 3;

/**
 * Stores a file's bytes: its row first, then the bytes, then the row made `ready`. What is left
 * when the process dies on the way, and what finds it:
 * - after the row: a `pending` row and no bytes; the next delivery goes on from it, and the hourly
 *   files sweep refuses it a day later;
 * - after the bytes: a `pending` row and its bytes; the same two, and an erasure that knows the
 *   customer by the row;
 * - after the record: nothing is left to do.
 * Two runs of one file may be anywhere in here at once. The store keeps the first bytes put under
 * a key, so a run records what is there and not what it made; and a run whose bytes another run
 * dropped finds that out while it holds the row (`StoredBytesMissing`), and stores them again.
 */
export async function storeRowFirst<T>(file: RowFirst<T>): Promise<RowFirstOutcome<T>> {
  const drop = async () => {
    try {
      await file.drop?.();
    } catch (error) {
      file.dropFailed?.(error);
    }
  };
  for (let attempt = 1; ; attempt += 1) {
    const reservation = await file.reserve();
    if (reservation !== 'reserved') return { outcome: reservation };
    try {
      await file.store.put(file.key, file.bytes, file.contentType);
      const stored = await storedAs(file.store, file.key, file.bytes);
      return { outcome: 'stored', recorded: await file.record(stored), bytes: stored };
    } catch (error) {
      if (error instanceof StoredBytesMissing && attempt < TRIES) continue;
      await drop();
      throw error;
    }
  }
}

/** The bytes under a key just put there: these, or the ones another run put there first. */
async function storedAs(store: FileStore, key: string, bytes: Uint8Array): Promise<Uint8Array> {
  const there = await store.head(key);
  if (there?.size === bytes.length && there.sha256 === sha256Hex(bytes)) return bytes;
  const stored = await store.get(key);
  if (stored === undefined) throw new StoredBytesMissing(key);
  return stored;
}

/**
 * Stores what the checks keep beside an upload whose row stands: its checked copy, or a masked
 * page of it. The key must be one the row answers for (`stored-keys.ts`), so an erasure or a
 * refusal that comes meanwhile deletes it with the rest.
 */
export async function storeBeside(
  store: FileStore,
  file: KeyedFile,
  key: string,
  bytes: Uint8Array,
  contentType: string,
): Promise<void> {
  const page = file.contentType === 'application/pdf' && key.startsWith(pagesFolder(file));
  if (!page && !namedKeys(file).includes(key)) {
    throw new DomainError('internal', 'a file’s checks store only under the keys its row names');
  }
  await store.put(key, bytes, contentType);
}
