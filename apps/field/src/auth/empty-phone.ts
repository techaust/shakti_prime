import { Q, type Database } from '@nozbe/watermelondb';
import { forgetAllDrafts, handedOverInDrafts } from '../capture/drafts';
import { forgetLook } from '../look-store';
import { reportNotEmptied } from '../observability/sentry';
import { takePendingAlert } from '../push/alert-taps';
import { clearShownAlerts, dropAlertToken } from '../push/alerts';
import type { StoreInside } from '../sync/native-database';
import type { OutboxModel } from '../sync/models';
import { SYNC_TABLES } from '../sync/schema';
import { endWorkUnderWay } from '../sync/store-emptied';
import { forgetAppUploader } from '../uploads/app-uploader';
import { PHOTO_MISSING } from './api';

/*
 * What a phone removes when the office has ordered it emptied (docs/03-roadmap-appendix/phase4.md
 * §6.4, INCIDENTS §19): everything Shakti Field keeps on it, for everyone who used it, unsent work
 * included. Each place is emptied whole and then looked at, never by a list of what is in it, so
 * what a later version keeps there goes too. The secure store is the session's to empty
 * (`token-store.ts`), last, since it holds what the app goes on from when it is closed halfway.
 */

/**
 * What had not reached the office: the changes made on the phone and the photos taken with it. Null
 * is a phone that could not count them, which is never told as nothing.
 */
export interface Unsent {
  changes: number | null;
  photos: number | null;
}

export interface PhoneStores {
  /**
   * Everyone's: every change the office has not taken, those to check too, one that was handed over
   * and stands in a draft, and every photo; a form only begun is not counted. What is under way
   * ends here: nothing is kept after the count that would go without being in it.
   */
  unsent(): Promise<Unsent>;
  /** Removes everything outside the secure store; whether it then found nothing. */
  empty(): Promise<boolean>;
  /** Tells the developers, once a run of the app, that something could not be removed. */
  report(): void;
}

export interface PhoneParts {
  database: () => Database;
  inside: StoreInside;
  files: { empty(): Promise<boolean> };
}

async function unsentIn(database: Database): Promise<Unsent> {
  endWorkUnderWay(database);
  // After every write that had begun, which still lands, and is counted.
  return database.read(async () => {
    const waiting = database
      .get<OutboxModel>(SYNC_TABLES.outbox)
      .query(Q.where('status', Q.notEq('sent')));
    const inDrafts = await handedOverInDrafts(database);
    // The app can be closed between a draft and the command that takes its place: they are one.
    if (inDrafts.size > 0) for (const row of await waiting.fetch()) inDrafts.delete(row.recordId);
    const [changes, photos] = await Promise.all([
      waiting.fetchCount(),
      database
        .get(SYNC_TABLES.photos)
        .query(Q.where('file_id', null), Q.where('last_reason', Q.notEq(PHOTO_MISSING)))
        .fetchCount(),
    ]);
    return { changes: changes + inDrafts.size, photos };
  });
}

/** The whole store: its tables, its key-value part and its file. */
async function emptyStore(database: Database, inside: StoreInside): Promise<boolean> {
  endWorkUnderWay(database);
  forgetAllDrafts(database);
  const { adapter } = database;
  try {
    await database.write(() => database.unsafeResetDatabase());
  } finally {
    // The library leaves a store it failed to reset out of use until the app is started again.
    database.adapter = adapter;
  }
  await inside.settle(database);
  const left = await Promise.all(
    Object.keys(database.schema.tables).map(async (table) => {
      const rows = await database.get(table).query().fetchCount();
      return rows + (await adapter.getDeletedRecords(database.get(table).table)).length;
    }),
  );
  return left.every((rows) => rows === 0) && (await inside.names(database)).length === 0;
}

/** The stores of the phone the app runs on; each part is tried whatever becomes of the others. */
export function phoneStores({ database, inside, files }: PhoneParts): PhoneStores {
  let reported = false;
  return {
    unsent: async () => unsentIn(database()),
    async empty() {
      forgetAppUploader();
      takePendingAlert();
      const parts = await Promise.allSettled([
        (async () => emptyStore(database(), inside))(),
        (async () => files.empty())(),
        dropAlertToken(),
        (async () => Promise.resolve(forgetLook()))(),
      ]);
      // As at every sign-out, one the phone will not take down holds nothing up: it says nothing.
      await clearShownAlerts().catch(() => undefined);
      return parts.every((part) => part.status === 'fulfilled' && part.value);
    },
    report() {
      if (reported) return;
      reported = true;
      reportNotEmptied();
    },
  };
}
