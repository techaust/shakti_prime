'use client';

import { formAsDrawn } from '@shakti/ui/form-ready';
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

/** Takes into `first` the boxes that changed with nobody typing in them. */
export function follow(
  first: Map<string, string>,
  before: ReadonlyMap<string, string>,
  now: ReadonlyMap<string, string>,
): void {
  for (const name of new Set([...before.keys(), ...now.keys()])) {
    const value = now.get(name);
    if (before.get(name) === value) continue;
    if (value === undefined) first.delete(name);
    else first.set(name, value);
  }
}

/**
 * How many boxes of a form a person has changed, for the header that counts them and the question
 * before they are lost. The form gives `ref` and `onInput`; its boxes keep their own values. With
 * another `stands`, what the record holds by now, the boxes that followed it are no change of the
 * person's.
 */
export function useFormChanges(stands?: string) {
  const form = useRef<HTMLFormElement>(null);
  const first = useRef<Map<string, string> | undefined>(undefined);
  const last = useRef<{ stands: string | undefined; boxes: Map<string, string> }>(undefined);
  const [changes, setChanges] = useState(0);
  const [typed, onInput] = useReducer((n: number) => n + 1, 0);
  // After the boxes a choice adds or takes away are drawn.
  useEffect(() => {
    if (form.current === null) return;
    const now = boxesOf(form.current);
    first.current ??= boxesOf(formAsDrawn(form.current));
    if (last.current !== undefined && last.current.stands !== stands) {
      follow(first.current, last.current.boxes, now);
    }
    last.current = { stands, boxes: now };
    setChanges(changesBetween(first.current, now));
  }, [typed, stands]);
  /** Puts the keyboard on the first box that is wrong, once the form has said which. */
  const toFirstWrong = useCallback(() => {
    requestAnimationFrame(() => {
      form.current?.querySelector<HTMLElement>('[aria-invalid="true"]')?.focus();
    });
  }, []);
  return { form, changes, onInput, toFirstWrong };
}
