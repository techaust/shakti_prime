import {
  createElement,
  useCallback,
  useEffect,
  useEffectEvent,
  useRef,
  useState,
  useSyncExternalStore,
  type ReactNode,
  type RefObject,
} from 'react';
import { whenHere } from '../calling/when-here';
import { leavesFor } from '../screens/leaving';
import type { LeaveGuard } from './leave-guard';

const loadGuard = whenHere(() => import('./leave-guard'));
// It comes beside the form's own code and is on no page's first load; a form that was opened may be
// changed and left with no signal, so nobody waits for the first change to ask for it.
if (typeof window !== 'undefined') loadGuard().catch(() => undefined);

/**
 * The guard, there before the first change is made. On a slow line its code can come after a change
 * all the same: a press on a link then waits for it, and is asked about once it is here.
 */
function useLateGuard(unsaved: boolean): typeof LeaveGuard | undefined {
  // `null` when it cannot come: then nothing is held back.
  const [Guard, setGuard] = useState<typeof LeaveGuard | null>();
  const pressed = useRef<HTMLAnchorElement>(undefined);
  useEffect(() => {
    loadGuard().then(
      (m) => {
        setGuard(() => m.LeaveGuard);
      },
      () => {
        setGuard(null);
      },
    );
  }, []);
  // The guard's own effects run before these, so the press meets it.
  useEffect(() => {
    if (!unsaved || Guard !== undefined) {
      pressed.current?.click();
      pressed.current = undefined;
      return;
    }
    const hold = (event: MouseEvent) => {
      const link =
        event.target instanceof Element && event.target.closest<HTMLAnchorElement>('a[href]');
      if (!link || leavesFor(event, link, window.location) === undefined) return;
      event.preventDefault();
      pressed.current = link;
    };
    window.addEventListener('click', hold, true);
    return () => {
      window.removeEventListener('click', hold, true);
    };
  }, [unsaved, Guard]);
  return Guard ?? undefined;
}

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
  const Guard = useLateGuard(unsaved);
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
    question: Guard === undefined ? null : createElement(Guard, { unsaved }),
  };
}
