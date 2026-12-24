import type { Database } from '@nozbe/watermelondb';
import { useCallback, useEffect } from 'react';
import { AppState } from 'react-native';
import { dropOldDrafts } from '../capture/drafts';
import type { PhotoFiles } from '../jobs/photo-files';
import { clearShownAlerts, dropAlertToken } from '../push/alerts';
import { forgetRecords } from '../sync/engine';
import { startSyncLoop, type LoopOutcome } from '../sync/loop';
import type { Session } from './session';
import { useSession } from './session-context';

/*
 * What a phone does once it is signed out, whoever ended the sign-in (docs/07-security.md §2,
 * Mobile): the records pulled from the office leave it, with the unsaved forms of anyone signed out
 * for 30 days, its Firebase token is dropped, the alerts it shows are taken down, and the office
 * hears of a sign-out it was not told of. Each is found again from what the phone keeps, so
 * an app closed halfway, or a phone with no signal, goes on at its next start or its next try.
 * Beside it a phone nobody has open asks the office whether it is signed out, and whether it is to
 * empty itself of the unsent work too (`empty-phone.ts`), which only the office can order.
 */

type SignedOut = Pick<Session, 'sendOwedSignOut' | 'checkWithOffice'>;

/** One try of it all; no part waits for another, or is stopped by its failure. */
export async function signedOutWork(
  session: SignedOut,
  database: Database,
  { files, now = Date.now }: { files?: PhotoFiles; now?: () => number } = {},
): Promise<LoopOutcome> {
  const empty = async () => {
    // First, since it notes when the person left: their forms wait 30 days from then.
    await forgetRecords(database, now());
    await dropOldDrafts({ database, now, files });
  };
  const [emptied, dropped, told, asked] = await Promise.allSettled([
    empty(),
    dropAlertToken(),
    session.sendOwedSignOut(),
    session.checkWithOffice(),
    clearShownAlerts(),
  ]);
  for (const heard of [told, asked]) {
    if (heard.status === 'fulfilled' && heard.value.kind !== 'done') return heard.value;
  }
  const done =
    emptied.status === 'fulfilled' &&
    dropped.status === 'fulfilled' &&
    dropped.value &&
    told.status === 'fulfilled' &&
    asked.status === 'fulfilled';
  return done ? { kind: 'done' } : { kind: 'offline' };
}

/**
 * Runs `work` with the sync loop's own waits: at once, back on the screen, every 5 minutes, every
 * 30 seconds with no signal, and after a back-off when the office cannot answer.
 */
function useOfficeLoop(work: () => Promise<LoopOutcome>): void {
  useEffect(
    () =>
      startSyncLoop(
        { syncOnce: work },
        {
          onForeground(listener) {
            const subscription = AppState.addEventListener('change', (next) => {
              if (next === 'active') listener();
            });
            return () => {
              subscription.remove();
            };
          },
          endsSession: () => false,
        },
      ),
    [work],
  );
}

/** While the sign-in screen shows. */
export function useSignedOutWork(database: Database, files?: PhotoFiles): void {
  const session = useSession();
  const work = useCallback(
    () => signedOutWork(session, database, files === undefined ? {} : { files }),
    [session, database, files],
  );
  useOfficeLoop(work);
}

/**
 * While the unlock or the update screen shows, where no other call would tell a phone that the
 * office signed it out: whoever holds it may have no PIN.
 */
export function useOfficeCheck(): void {
  useOfficeLoop(useSession().checkWithOffice);
}
