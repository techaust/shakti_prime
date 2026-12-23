import type { Database } from '@nozbe/watermelondb';
import { useEffect } from 'react';
import { AppState } from 'react-native';
import { dropAlertToken } from '../push/alerts';
import { forgetRecords } from '../sync/engine';
import { startSyncLoop, type LoopOutcome } from '../sync/loop';
import type { Session } from './session';
import { useSession } from './session-context';

/*
 * What a phone does once it is signed out, whoever ended the sign-in (docs/07-security.md §2,
 * Mobile): the records pulled from the office leave it, its Firebase token is dropped, and the
 * office hears of a sign-out it was not told of. Each is found again from what the phone keeps, so
 * an app closed halfway, or a phone with no signal, goes on at its next start or its next try.
 */

type SignedOut = Pick<Session, 'sendOwedSignOut'>;

/** One try of all three; none waits for another, or is stopped by its failure. */
export async function signedOutWork(session: SignedOut, database: Database): Promise<LoopOutcome> {
  const [emptied, dropped, told] = await Promise.allSettled([
    forgetRecords(database),
    dropAlertToken(),
    session.sendOwedSignOut(),
  ]);
  if (told.status === 'fulfilled' && told.value.kind !== 'done') return told.value;
  const done =
    emptied.status === 'fulfilled' &&
    dropped.status === 'fulfilled' &&
    dropped.value &&
    told.status === 'fulfilled';
  return done ? { kind: 'done' } : { kind: 'offline' };
}

/**
 * Runs it while the sign-in screen shows, with the sync loop's own waits: at once, back on the
 * screen, every 30 seconds with no signal, and after a back-off when the office cannot answer.
 */
export function useSignedOutWork(database: Database): void {
  const session = useSession();
  useEffect(
    () =>
      startSyncLoop(
        { syncOnce: () => signedOutWork(session, database) },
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
    [session, database],
  );
}
