import { useCallback, useEffect, useRef, useState, type ReactNode, type RefObject } from 'react';
import { askBeforeLeaving } from '../screens/unsaved';
import { useLeaveGuard } from '../screens/use-leave-guard';

/** What the boxes of a form hold now, in one string, so two moments can be compared. */
export function boxesOf(form: HTMLElement): string {
  const boxes = form.querySelectorAll<HTMLInputElement | HTMLSelectElement | HTMLTextAreaElement>(
    'input, select, textarea',
  );
  return JSON.stringify(
    [...boxes].map((box) =>
      box instanceof HTMLInputElement && (box.type === 'checkbox' || box.type === 'radio')
        ? box.checked
        : box.value,
    ),
  );
}

/**
 * Runs `go`, which puts another part, lead or chat in the place of one that may hold words nobody
 * saved, once the person agrees to lose them. Should `go` not get through (no signal), what stays
 * on the page is asked about again.
 */
export function askFirst(go: () => void): void {
  askBeforeLeaving((stayed) => {
    stayed();
    go();
  });
}

/**
 * Asks before what a person typed in a form is lost, by a link, Back, another company, Sign out or
 * `askFirst()`. It asks only while a box differs from how it was when the person came to the form,
 * so a number the screen filled in, or a word typed and taken out again, asks nothing.
 *
 * `form` is the element round the boxes; `onFocus` and `onInput` go on it, `question` outside it,
 * and `saved()` is called when what it holds is stored.
 */
export function useFormGuard<T extends HTMLElement>(
  form: RefObject<T | null>,
): {
  boxes: { onFocus: () => void; onInput: () => void };
  saved: () => void;
  question: ReactNode;
} {
  const before = useRef<string>(undefined);
  const [unsaved, setUnsaved] = useState(false);
  const guard = useLeaveGuard(unsaved);
  const timers = useRef(new Set<number>());
  useEffect(() => {
    const waiting = timers.current;
    return () => {
      for (const timer of waiting) window.clearTimeout(timer);
    };
  }, []);

  /** Once the page shows what was just chosen: one box may empty another. */
  const soon = useCallback(
    (act: (now: string) => void) => {
      const timer = window.setTimeout(() => {
        timers.current.delete(timer);
        if (form.current !== null) act(boxesOf(form.current));
      }, 0);
      timers.current.add(timer);
    },
    [form],
  );

  return {
    boxes: {
      onFocus: () => {
        if (form.current !== null) before.current ??= boxesOf(form.current);
      },
      onInput: () => {
        soon((now) => {
          setUnsaved(now !== before.current);
        });
      },
    },
    saved: () => {
      setUnsaved(false);
      soon((now) => {
        before.current = now;
        setUnsaved(false);
      });
    },
    question: guard.question,
  };
}
