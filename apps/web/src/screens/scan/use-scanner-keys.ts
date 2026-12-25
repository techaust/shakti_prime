'use client';

import { useEffect, useEffectEvent } from 'react';

/** The keys of one code follow each other within this long: a scanner types, a person does not. */
const GAP_MS = 80;

/** A code is at least this long; fewer keys are somebody's own. */
const LEAST = 4;

const typesInto = (target: EventTarget | null): target is HTMLElement =>
  target instanceof HTMLElement &&
  (target.isContentEditable || target.matches('input, textarea, select'));

/**
 * Hands over a code that a handheld scanner types where no box waits for one: with the item's card
 * in hand after a save, or into the box of a quantity (`numberBox`, its id), so that none is lost.
 * The keys of a scanner come quickly and end with Enter, which then presses nothing. In the
 * quantity's box a code typed by hand is one too, since a quantity has no letters. Every other box
 * takes its own keys, and so does a dialog.
 */
export function useScannerKeys(numberBox: string, onCode: (code: string) => void): void {
  const give = useEffectEvent(onCode);
  useEffect(() => {
    let keys = '';
    let last = -Infinity;
    const onKeyDown = (event: KeyboardEvent) => {
      const { target, key } = event;
      const inNumber = target instanceof HTMLInputElement && target.id === numberBox;
      if (
        event.isComposing ||
        event.ctrlKey ||
        event.metaKey ||
        event.altKey ||
        (typesInto(target) && !inNumber) ||
        document.querySelector('[role="dialog"], [role="alertdialog"]') !== null
      ) {
        keys = '';
        return;
      }
      const quick = event.timeStamp - last <= GAP_MS;
      if (key.length === 1) {
        keys = quick ? keys + key : key;
        last = event.timeStamp;
        return;
      }
      if (key !== 'Enter') return;
      const typed = inNumber && /\p{L}/u.test(target.value) ? target.value : '';
      const code = (quick && keys.length >= LEAST ? keys : typed).trim();
      keys = '';
      if (code.length < LEAST) return;
      event.preventDefault();
      event.stopPropagation();
      give(code);
    };
    window.addEventListener('keydown', onKeyDown, { capture: true });
    return () => {
      window.removeEventListener('keydown', onKeyDown, { capture: true });
    };
  }, [numberBox]);
}
