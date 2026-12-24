'use client';

import { useEffect, useLayoutEffect, useRef, useSyncExternalStore, type RefObject } from 'react';
import { PRESSED_EARLY, TYPED_EARLY } from './early-press';

type Box = HTMLInputElement | HTMLSelectElement | HTMLTextAreaElement;

/** A box that no longer holds what the server wrote into it. */
interface Typed {
  box: Box;
  was: string | boolean;
  now: string | boolean;
}

/** React's own note of what a box held when it last looked, by which it knows a change. */
interface Noted {
  _valueTracker?: { setValue: (value: string) => void };
}

const isBox = (element: Element): element is Box =>
  element instanceof HTMLInputElement ||
  element instanceof HTMLSelectElement ||
  element instanceof HTMLTextAreaElement;

const isTick = (box: Box): box is HTMLInputElement =>
  box.type === 'checkbox' || box.type === 'radio';

const heldBy = (box: Box) => (isTick(box) ? box.checked : box.value);

function sentIn(box: Box): string | boolean {
  if (isTick(box)) return box.defaultChecked;
  if (!(box instanceof HTMLSelectElement)) return box.defaultValue;
  const options = [...box.options];
  return (options.find((option) => option.defaultSelected) ?? options[0])?.value ?? '';
}

function typedIn(elements: Iterable<Element>): Typed[] {
  return [...elements].filter(isBox).flatMap((box) => {
    const was = sentIn(box);
    const now = (box as { [TYPED_EARLY]?: string })[TYPED_EARLY] ?? heldBy(box);
    // Of a set of choices only the one chosen has something to say.
    return now === was || (box.type === 'radio' && now === false) ? [] : [{ box, was, now }];
  });
}

/** Two buttons may send one form: what was typed in it is told once. */
const told = new WeakSet<Box>();

/** Has the page hear what a box holds, as if it were typed or chosen now. */
function tell({ box, was, now }: Typed) {
  if (told.has(box)) return;
  told.add(box);
  // The page was drawn again meanwhile, and put back what it knew of.
  if (heldBy(box) === was) {
    if (isTick(box)) box.checked = now === true;
    else box.value = String(now);
  }
  // Typed on meanwhile, which the page heard.
  if (heldBy(box) !== now) return;
  (box as Noted)._valueTracker?.setValue(String(was));
  // A bare `click` tells React of a tick, and does not change it as a press would.
  for (const type of [...(isTick(box) ? ['click'] : []), 'input', 'change']) {
    box.dispatchEvent(new Event(type, { bubbles: true }));
  }
}

const never = () => () => undefined;

/**
 * What a person did in a form before the page's code arrived, on a slow phone, counts once it is
 * here: the page hears what was typed and chosen, and the button they pressed is pressed again,
 * once however often they did, so the form goes with what its boxes then hold and by its own checks.
 * It draws nothing, and does nothing for a form drawn in the browser, a dialog's say.
 *
 * A submit button holds one for its form, and `FormPage` one for the boxes of its page; `inside` is
 * anything within the button or the page.
 */
export function EarlyForm({ inside }: { inside: RefObject<HTMLElement | null> }) {
  const taking = useSyncExternalStore(
    never,
    () => false,
    () => true,
  );
  /** True until the page the server wrote has been taken over. */
  const early = useRef(taking);
  const typed = useRef<Typed[]>([]);

  // Before anything draws the page again and empties a box nobody told it of.
  useLayoutEffect(() => {
    if (!early.current) return;
    const button = inside.current?.closest('button');
    const page = inside.current?.closest('[data-form-page]');
    typed.current = typedIn(
      button ? (button.form?.elements ?? []) : (page?.querySelectorAll('*') ?? []),
    );
  }, [inside]);

  useEffect(() => {
    if (!early.current) return;
    early.current = false;
    // Once every part of the page has made itself ready.
    queueMicrotask(() => {
      typed.current.forEach(tell);
      typed.current = [];
    });
    const button = inside.current?.closest('button');
    if (button?.hasAttribute(PRESSED_EARLY) !== true) return;
    window.setTimeout(() => {
      // The mark is gone when the person pressed again before this.
      if (!button.hasAttribute(PRESSED_EARLY)) return;
      button.removeAttribute(PRESSED_EARLY);
      button.click();
    }, 0);
  }, [inside]);
  return null;
}
