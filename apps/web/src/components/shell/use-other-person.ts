'use client';

import { useRouter } from 'next/navigation';
import { useEffect, useEffectEvent, useLayoutEffect, useRef, useState } from 'react';
import { signedInNow } from '../../actions/signed-in';
import { LAST_PERSON, lastPerson, notePerson } from '../screens/last-person';
import { coverPage, isCovered, LOOK, personChanged } from '../screens/this-page';

/** How often a covered page in view asks who is signed in: its person may be back. */
export const ASK_AGAIN_MS = 10_000;

/** What the cover says: who is signed in now, nobody, or that it is being asked. */
export type Cover =
  { is: 'asking'; tried: boolean } | { is: 'nobody' } | { is: 'other'; name: string };

type Answer = { is: 'mine'; at: number } | Exclude<Cover, { is: 'asking' }> | undefined;

/** Asks the server. Not through `settle()`, which hands on nothing that is about somebody else. */
async function whoIsIn(mine: string): Promise<Answer> {
  try {
    const answer = await signedInNow();
    if (!answer.ok) return answer.error === 'unauthorized' ? { is: 'nobody' } : undefined;
    if (answer.person === mine) return { is: 'mine', at: answer.data.at };
    return { is: 'other', name: answer.data.name };
  } catch {
    return undefined;
  }
}

/**
 * Keeps a tab the person's it was opened for (docs/07-security.md §3.1). The sign-in is a cookie all
 * tabs share, so somebody else can sign in in another one. This tab learns of it from the note the
 * other's pages leave (`last-person.ts`): at once, when it comes back to the front, and when Back
 * brings it as it stood; and from an answer or a page that was made for somebody else
 * (`personChanged()`). The page is covered first and the server asked then. It is uncovered only
 * when its own person is signed in again, with everything as they left it.
 *
 * `person` is whom the server last drew the frame for, and `drawnAt` when.
 */
export function useOtherPerson({ person, drawnAt }: { person: string; drawnAt: number }) {
  const router = useRouter();
  const [mine] = useState(person);
  const [cover, setCover] = useState<Cover | undefined>();
  const asked = useRef(0);

  const ask = useEffectEvent(() => {
    const turn = ++asked.current;
    void whoIsIn(mine).then((answer) => {
      if (turn !== asked.current) return;
      if (answer?.is === 'mine') {
        notePerson(mine, answer.at);
        coverPage(false);
        setCover(undefined);
        // What the server drew or left out meanwhile is drawn for this person again, around what
        // they typed, and for the company now in view, which went with the other's sign-in.
        router.refresh();
      } else {
        setCover((now) => answer ?? (now?.is === 'other' ? now : { is: 'asking', tried: true }));
      }
    });
  });

  /** The page is covered by now: says so, and asks who it is. */
  const covered = useEffectEvent(() => {
    setCover((now) => now ?? { is: 'asking', tried: false });
    ask();
  });

  /** Looks at the note. Without one nothing is known, and the page's own answers will tell. */
  const look = useEffectEvent(() => {
    const last = lastPerson();
    if (isCovered() || (last !== undefined && last.person !== mine)) personChanged();
  });

  useLayoutEffect(() => {
    const listeners = new AbortController();
    const { signal } = listeners;
    window.addEventListener(
      LOOK,
      () => {
        if (isCovered()) covered();
      },
      { signal },
    );
    window.addEventListener(
      'storage',
      (event) => {
        if (event.key === LAST_PERSON || event.key === null) look();
      },
      { signal },
    );
    const back = () => {
      if (document.visibilityState === 'visible') look();
    };
    document.addEventListener('visibilitychange', back, { signal });
    window.addEventListener('focus', back, { signal });
    window.addEventListener('online', back, { signal });
    // The browser may keep the page as it stands and bring it back by Back, and what it shows first
    // is what it kept: so it keeps it covered, and nothing is seen before the note was read.
    let before = false;
    window.addEventListener(
      'pagehide',
      (event) => {
        if (!event.persisted) return;
        before = isCovered();
        coverPage(true);
      },
      { signal },
    );
    window.addEventListener(
      'pageshow',
      (event) => {
        if (!event.persisted) return;
        coverPage(before);
        look();
      },
      { signal },
    );
    return () => {
      listeners.abort();
    };
  }, []);

  // After the listeners, which hear what it finds. A frame drawn for somebody else is not shown
  // (`PageOfProvider`), and says that they are signed in.
  useLayoutEffect(() => {
    notePerson(person, drawnAt);
    if (person === mine) look();
    else personChanged();
  }, [person, mine, drawnAt]);
  useEffect(
    () => () => {
      coverPage(false);
    },
    [],
  );

  const on = cover !== undefined;
  useEffect(() => {
    if (!on) return undefined;
    const timer = setInterval(() => {
      if (document.visibilityState === 'visible') ask();
    }, ASK_AGAIN_MS);
    return () => {
      clearInterval(timer);
    };
  }, [on]);

  return {
    cover,
    /** Goes on as the person signed in now. */
    goOn: () => {
      if (!window.navigator.onLine) {
        setCover({ is: 'asking', tried: true });
        return;
      }
      window.sessionStorage.clear();
      // The first person's unsaved work must not have the browser ask the second about it.
      window.addEventListener(
        'beforeunload',
        (event) => {
          event.stopImmediatePropagation();
        },
        { capture: true },
      );
      // The page's place alone: a search or a filter in the address may be the first one's words.
      // Replaced and not loaded again, for which a browser may bring back what was typed.
      window.location.replace(window.location.pathname);
    },
  };
}
