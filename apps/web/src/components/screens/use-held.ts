'use client';

import { useEffect, useState, useSyncExternalStore, type HTMLAttributes } from 'react';
import {
  createHold,
  type HeldAction,
  type HoldClock,
  type HoldOptions,
  type HoldPage,
  type HoldView,
} from './held-action';
import { useOpenedFor } from './opened-for';
import { heldPresses } from './unsaved';
import { leaveIfSignedOut } from './use-command';

export { heldWith, HOLD_MS, type HeldAction, type HoldOptions } from './held-action';

/** What the page holds and what it can do about it. */
export interface Hold<I> extends HoldView<I> {
  /**
   * `again`: a refused press, whose key an unchanged input keeps. Send again holds the press as it
   * came back, `hold(press.input, press)`, never an input built anew.
   */
  hold: (input: I, again?: HeldAction<I>) => void;
  /** The press back, never sent; null once its sending has begun. */
  undo: () => HeldAction<I> | null;
  /**
   * For the notice: its clock stands still while the pointer or the keyboard is on it, also when
   * one press takes the place of another. So one notice stays on the page from press to press: it
   * takes no `key` of the press, which would draw it anew under a pointer that then leaves unseen.
   */
  pauseProps: Pick<
    HTMLAttributes<HTMLElement>,
    'onPointerEnter' | 'onPointerLeave' | 'onFocus' | 'onBlur'
  >;
}

const browserClock: HoldClock = {
  now: () => Date.now(),
  after: (ms, then) => {
    const timer = setTimeout(then, ms);
    return () => {
      clearTimeout(timer);
    };
  },
};

/** The page of the browser. `pagehide` stands beside the change of tab: a phone may send it alone. */
export const browserPage: HoldPage = {
  hidden: () => document.visibilityState === 'hidden',
  watch: ({ hidden, closing, leaving }) => {
    const onVisibility = () => {
      if (document.visibilityState === 'hidden') hidden();
    };
    const onClosing = (event: BeforeUnloadEvent) => {
      if (closing()) event.preventDefault();
    };
    document.addEventListener('visibilitychange', onVisibility);
    window.addEventListener('pagehide', hidden);
    window.addEventListener('beforeunload', onClosing);
    const presses = { sendFirst: leaving };
    heldPresses.add(presses);
    return () => {
      document.removeEventListener('visibilitychange', onVisibility);
      window.removeEventListener('pagehide', hidden);
      window.removeEventListener('beforeunload', onClosing);
      heldPresses.delete(presses);
    };
  },
  signIn: () => {
    leaveIfSignedOut('unauthorized');
  },
};

/** The notice's handlers: a move of the focus inside the notice does not leave it. */
export function pausePropsOf(hold: {
  pause: (by: 'pointer' | 'keyboard') => void;
  resume: (by: 'pointer' | 'keyboard') => void;
}): Hold<unknown>['pauseProps'] {
  return {
    onPointerEnter: () => {
      hold.pause('pointer');
    },
    onPointerLeave: () => {
      hold.resume('pointer');
    },
    onFocus: () => {
      hold.pause('keyboard');
    },
    onBlur: (event) => {
      if (event.currentTarget.contains(event.relatedTarget)) return;
      hold.resume('keyboard');
    },
  };
}

/**
 * Holds a person's press for ten seconds with an Undo, then sends it once (`createHold` holds the
 * rules). It draws nothing, and the page draws again only when something changes, not each second:
 * the notice counts to `endsAt` by itself.
 *
 * The same details pressed again while they are held are one press. Once they are `sending` they
 * would be another with its own key, so a screen takes the button away until the answer. Words for
 * the person say "goes in 10 seconds", and "sent" only from `onSent`: a closing page may lose the
 * call without an answer.
 *
 * The time of a press is `pressedAt` of what `send` gets, never a field of `input`: a time there
 * would make the same press, sent again after a lost answer, a new one.
 *
 * To the browser a `tel:` or a `mailto:` link closes the page: it asks its question, the press goes
 * at once and Undo is gone. A page that holds a press has no such link, or opens it in a new window.
 */
export function useHeld<I, T>(options: HoldOptions<I, T>): Hold<I> {
  const openedFor = useOpenedFor();
  const [{ logic, pauseProps }] = useState(() => {
    const newKey = () => crypto.randomUUID();
    const made = createHold(options, browserClock, browserPage, newKey, openedFor);
    return { logic: made, pauseProps: pausePropsOf(made) };
  });
  const view = useSyncExternalStore(logic.subscribe, logic.view, logic.view);

  // Every render, as the screen's callbacks close over what it shows now.
  useEffect(() => {
    logic.follow(options);
  });
  useEffect(() => {
    logic.enter();
    return logic.leave;
  }, [logic]);

  return { ...view, hold: logic.hold, undo: logic.undo, pauseProps };
}
