'use client';

import { useState } from 'react';

/** What the watch reads of the page and of a place on it; the tests hand it stand-ins. */
type Page = Pick<EventTarget, 'addEventListener' | 'removeEventListener'>;
export type Place = Pick<Node, 'contains'>;

/** The signs that a person went somewhere: a press, by finger or pointer, and a move of the focus. */
const SIGNS = ['pointerdown', 'focusin'] as const;

/**
 * Follows the person from now until the answer is called: true while the last thing they pressed
 * or gave the focus to is inside `place`. It reads what they did, not where the focus is, because
 * Safari gives no focus to a button that is pressed, and a press on an empty part of the page moves
 * no focus on a phone.
 */
function watchPlace(place: readonly Place[], page: Page): () => boolean {
  let here = true;
  const look = (event: Event) => {
    here = place.some((el) => el.contains(event.target as Node | null));
  };
  for (const sign of SIGNS) page.addEventListener(sign, look, true);
  return () => {
    for (const sign of SIGNS) page.removeEventListener(sign, look, true);
    return here;
  };
}

/** A part of a screen fetched on its first use, apart from React so its rules can be tested. */
export function createDeferredPart<T>(
  load: () => Promise<T>,
  onPending: (pending: boolean) => void,
  page: () => Page = () => document,
) {
  let running = false;
  return {
    /** Starts the download early and keeps quiet about a failure, since nobody asked yet. */
    preload: () => {
      load().catch(() => undefined);
    },
    /**
     * Runs `then` with the part, or `onFailed` when it cannot be fetched; the next request tries
     * again. `place` is what the person pressed: a part that arrives after they have gone
     * elsewhere stays shut, so it never takes the focus from what they do now, and opens at once
     * on the next press. A request made while one is running is the same press again: ignored.
     */
    request: (place: readonly Place[], then: (part: T) => void, onFailed: () => void) => {
      if (running) return;
      running = true;
      onPending(true);
      const stillThere = watchPlace(place, page());
      load()
        .then(
          (part) => {
            if (stillThere()) then(part);
          },
          () => {
            stillThere();
            onFailed();
          },
        )
        .finally(() => {
          running = false;
          onPending(false);
        });
    },
  };
}

/**
 * `createDeferredPart` for the life of a component. `pending` is for the button that asked: it
 * shows the kit's waiting look (`Button`'s `pending`) until the part has arrived.
 */
export function useDeferredPart<T>(load: () => Promise<T>) {
  const [pending, setPending] = useState(false);
  const [part] = useState(() => createDeferredPart(load, setPending));
  return { pending, ...part };
}
