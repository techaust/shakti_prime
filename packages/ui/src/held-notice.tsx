'use client';

import {
  useEffect,
  useId,
  useLayoutEffect,
  useRef,
  useState,
  type HTMLAttributes,
  type RefObject,
} from 'react';
import { Band } from './band';
import { Button } from './button';

/** The whole seconds until `endsAt`, never under one: the notice goes when its time is up. */
export const secondsLeft = (endsAt: number, now: number): number =>
  Math.max(1, Math.ceil((endsAt - now) / 1000));

export interface HeldNoticeProps {
  /** What waits to be sent, or null when nothing does; its key tells one press from the next. */
  held: { key: string } | null;
  /** When it goes (`Date.now()`'s clock); null while the clock stands still. */
  endsAt: number | null;
  /** How long a press waits, which is what is read out. */
  seconds: number;
  /**
   * Stop the clock while the pointer or the focus is on the notice. They stand on its place, which
   * stays when a notice goes, so each coming is followed by its leaving, also after Undo, when
   * nothing is held any more: a leaving starts the clock only while something is.
   */
  pauseProps: Pick<
    HTMLAttributes<HTMLElement>,
    'onPointerEnter' | 'onPointerLeave' | 'onFocus' | 'onBlur'
  >;
  /** What will happen and when, without a full stop: "The reply goes in 7 seconds". */
  text: (seconds: number) => string;
  /**
   * That the clock waits for the person: "The clock stands still while you are here." Left out for
   * a finger, which cannot rest on the notice.
   */
  hint: string;
  /**
   * The key that takes it back from anywhere on the page: "Press U to undo." Read out with the
   * notice, since Undo itself may stand many presses of Tab away. Left out for a finger too.
   */
  keyHint?: string;
  undoLabel: string;
  /** Takes the press back, and puts the focus on what is open again. */
  onUndo: () => void;
}

/** One press, from its first second to its last; made anew for the next one. */
function Counting({
  endsAt,
  seconds,
  text,
  hint,
  keyHint,
  undoLabel,
  onUndo,
  hadFocus,
}: Omit<HeldNoticeProps, 'held' | 'pauseProps'> & { hadFocus: RefObject<boolean> }) {
  const id = useId();
  const box = useRef<HTMLDivElement>(null);
  const [left, setLeft] = useState(seconds);
  useEffect(() => {
    // Standing still, it keeps the last number it showed.
    if (endsAt === null) return undefined;
    const tick = () => {
      setLeft(secondsLeft(endsAt, Date.now()));
    };
    tick();
    const timer = setInterval(tick, 200);
    return () => {
      clearInterval(timer);
    };
  }, [endsAt]);
  useLayoutEffect(() => {
    const element = box.current;
    return () => {
      hadFocus.current = element?.contains(document.activeElement) ?? false;
    };
  }, [hadFocus]);
  return (
    <div ref={box}>
      <Band
        look="plain"
        // The seconds are for the eye; what is read out is said once, beside the notice.
        title={
          <span id={id} aria-hidden className="tabular-nums">
            {text(left)}
          </span>
        }
        detail={
          <span className="pointer-coarse:hidden">
            {keyHint === undefined ? hint : `${keyHint} ${hint}`}
          </span>
        }
        action={
          <Button variant="secondary" aria-describedby={id} onClick={onUndo}>
            {undoLabel}
          </Button>
        }
      />
    </div>
  );
}

/**
 * Something the person pressed that has not been sent yet (docs/08-design-system.md §6): what will
 * happen, in how many seconds, and Undo. It draws what `useHeld` gives (`held`, `endsAt`, `undo`
 * and `pauseProps`); the waiting and the sending are the hook's. It stays on the page with
 * nothing held too, so that a screen reader hears each press once, and not each second. The
 * caller stands it where Undo comes soon after what was pressed.
 */
export function HeldNotice({ held, pauseProps, ...props }: HeldNoticeProps) {
  const place = useRef<HTMLDivElement>(null);
  const hadFocus = useRef(false);
  const key = held?.key;
  useEffect(() => {
    // It went with the focus on it, and the caller put the focus nowhere: the place is kept.
    if (hadFocus.current && document.activeElement === document.body) place.current?.focus();
    hadFocus.current = false;
  }, [key]);
  return (
    <div ref={place} tabIndex={-1} className="outline-none" {...pauseProps}>
      <p role="status" className="sr-only">
        {key === undefined ? null : (
          <span key={key}>
            {`${props.text(props.seconds)}. ${props.undoLabel}`}
            {props.keyHint === undefined ? null : (
              <span className="pointer-coarse:hidden">{`. ${props.keyHint}`}</span>
            )}
          </span>
        )}
      </p>
      {key === undefined ? null : <Counting key={key} {...props} hadFocus={hadFocus} />}
    </div>
  );
}
