'use client';

import { formAsDrawn } from '@shakti/ui/form-ready';
import { useCallback, useEffect, useRef, useState } from 'react';

/** What a form's boxes hold, by name; boxes of one name, such as ticks, count as one. */
function valuesOf(form: HTMLFormElement): Record<string, string> {
  const data = new FormData(form);
  return Object.fromEntries(
    [...new Set(data.keys())].map((name) => [name, JSON.stringify(data.getAll(name))]),
  );
}

/** How many boxes differ between the two; one that is in only one of them, as a tick is, differs. */
export function changedBoxes(
  before: Readonly<Record<string, string>>,
  now: Readonly<Record<string, string>>,
): number {
  return [...new Set([...Object.keys(before), ...Object.keys(now)])].filter(
    (name) => before[name] !== now[name],
  ).length;
}

/**
 * How many boxes of a form differ from when it was drawn, for the count of what is not saved and
 * for the question before it is left. The boxes keep their own values: only `ref` and `onInput` go
 * on the form, each by its name, and a box put back as it was counts no more. The count follows the
 * drawing of what was typed: a date is sent by a hidden box, which holds it only then.
 */
export function useFormChanges(): {
  changes: number;
  ref: (form: HTMLFormElement | null) => void;
  onInput: () => void;
} {
  const form = useRef<HTMLFormElement | null>(null);
  const drawn = useRef<Record<string, string>>({});
  const [changes, setChanges] = useState(0);
  const [typed, setTyped] = useState(0);
  const ref = useCallback((node: HTMLFormElement | null) => {
    form.current = node;
    if (node !== null) drawn.current = valuesOf(formAsDrawn(node));
  }, []);
  const onInput = useCallback(() => {
    setTyped((n) => n + 1);
  }, []);
  useEffect(() => {
    if (form.current !== null) setChanges(changedBoxes(drawn.current, valuesOf(form.current)));
  }, [typed]);
  return { changes, ref, onInput };
}
