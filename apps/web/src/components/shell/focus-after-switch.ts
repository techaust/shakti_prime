'use client';

import { useEffect, type RefObject } from 'react';

/**
 * The company a change is on its way to (`use-company-switch.ts`). Kept outside the shell, since
 * the change ends in a redirect, after which Next.js draws the shell afresh and the keyboard focus
 * is on nothing.
 */
let onItsWay: { entityId: number | undefined } | undefined;

/** Notes the company a change is on its way to; without one the change did not happen. */
export function noteSwitch(to: { entityId: number | undefined } | undefined): void {
  onItsWay = to;
}

/**
 * Once the company chosen is shown, gives the focus to the switcher's button, unless the person
 * has already gone on to something else on the page.
 */
export function useFocusAfterSwitch(
  shown: number | undefined,
  button: RefObject<HTMLButtonElement | null>,
): void {
  useEffect(() => {
    if (onItsWay === undefined || onItsWay.entityId !== shown) return;
    onItsWay = undefined;
    if (document.activeElement === null || document.activeElement === document.body) {
      button.current?.focus();
    }
  }, [shown, button]);
}
