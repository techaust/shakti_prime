'use client';

import { useCallback, useEffect, useReducer, useRef, useState } from 'react';

/** What each box of a form holds, by its name; an empty box and none at all are the same. */
function boxesOf(form: HTMLFormElement): Map<string, string> {
  const boxes = new Map<string, string>();
  for (const [name, value] of new FormData(form)) {
    if (typeof value === 'string' && value !== '') boxes.set(name, value);
  }
  return boxes;
}

/** How many boxes hold something else than when the form opened. */
export function changesBetween(
  first: ReadonlyMap<string, string>,
  now: ReadonlyMap<string, string>,
): number {
  const names = new Set([...first.keys(), ...now.keys()]);
  return [...names].filter((name) => first.get(name) !== now.get(name)).length;
}

/**
 * How many boxes of a form a person has changed, for the header that counts them and the question
 * before they are lost. The form gives `ref` and `onInput`; its boxes keep their own values.
 */
export function useFormChanges() {
  const form = useRef<HTMLFormElement>(null);
  const first = useRef<Map<string, string> | undefined>(undefined);
  const [changes, setChanges] = useState(0);
  const [typed, onInput] = useReducer((n: number) => n + 1, 0);
  // After the boxes a choice adds or takes away are drawn.
  useEffect(() => {
    if (form.current === null) return;
    const now = boxesOf(form.current);
    first.current ??= now;
    setChanges(changesBetween(first.current, now));
  }, [typed]);
  /** Puts the keyboard on the first box that is wrong, once the form has said which. */
  const toFirstWrong = useCallback(() => {
    requestAnimationFrame(() => {
      form.current?.querySelector<HTMLElement>('[aria-invalid="true"]')?.focus();
    });
  }, []);
  return { form, changes, onInput, toFirstWrong };
}
