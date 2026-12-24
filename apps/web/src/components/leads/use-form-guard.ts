import {
  useCallback,
  useEffect,
  useEffectEvent,
  useRef,
  useState,
  useSyncExternalStore,
  type ReactNode,
  type RefObject,
} from 'react';
import { askBeforeLeaving } from '../screens/unsaved';
import { useLeaveGuard } from '../screens/use-leave-guard';

type Box = HTMLInputElement | HTMLSelectElement | HTMLTextAreaElement;

const boxesIn = (form: HTMLElement) => [...form.querySelectorAll<Box>('input, select, textarea')];
const isTick = (box: Box) =>
  box instanceof HTMLInputElement && (box.type === 'checkbox' || box.type === 'radio');

/** What the boxes of a form hold now, in one string, so two moments can be compared. */
export function boxesOf(form: HTMLElement): string {
  return JSON.stringify(
    boxesIn(form).map((box) => (isTick(box) ? (box as HTMLInputElement).checked : box.value)),
  );
}

/** What the boxes held as the server wrote them into the page. */
function boxesAsSent(form: HTMLElement): string {
  return JSON.stringify(
    boxesIn(form).map((box) => {
      if (box instanceof HTMLSelectElement) {
        const options = [...box.options];
        return (options.find((option) => option.defaultSelected) ?? options[0])?.value ?? '';
      }
      return isTick(box) ? (box as HTMLInputElement).defaultChecked : box.defaultValue;
    }),
  );
}

const nothing = () => () => undefined;

/**
 * Runs `take` once, as the page's own code arrives, and only for a form the server wrote: a person
 * on a slow phone may have chosen and typed before that, which the boxes show and nothing heard.
 */
export function useTypedEarly<T extends HTMLElement>(
  form: RefObject<T | null>,
  take: (form: T) => void,
): void {
  const sent = useSyncExternalStore(
    nothing,
    () => false,
    () => true,
  );
  // The first pass over a page the server wrote is the one in which this is true.
  const early = useRef(sent);
  const taken = useEffectEvent(take);
  useEffect(() => {
    if (!early.current) return;
    early.current = false;
    if (form.current !== null) taken(form.current);
  }, [form]);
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
  useTypedEarly(form, (box) => {
    before.current ??= boxesAsSent(box);
    if (boxesOf(box) !== before.current) setUnsaved(true);
  });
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
