'use client';

import { useState, type KeyboardEvent, type ReactNode } from 'react';
import { Button } from './button';
import { AddIcon, LessIcon } from './icons';
import { settled, stepped, typedNumber } from './number-value';
import { UnitInput } from './unit-input';

/**
 * A number with a minus and a plus (docs/08-design-system.md §6), for a small count such as the pumps
 * on an order line. It can be typed, and the up and down arrows change it. The caller is only ever
 * given a number that is allowed: one outside the range or between two steps goes to the nearest
 * when the box is left, or at Enter before the form is sent. It stands inside a `Field`, which
 * names it.
 */
export function NumberStepper({
  value,
  onValueChange,
  min,
  max,
  step = 1,
  unit,
  lessLabel,
  moreLabel,
  name,
}: {
  /** Null while the box is empty. */
  value: number | null;
  onValueChange: (value: number | null) => void;
  min?: number;
  max?: number;
  step?: number;
  /** What is counted, in the box and read out with its name: "pumps", "kW". */
  unit?: ReactNode;
  /** The names of the two buttons: "One less", "One more". */
  lessLabel: string;
  moreLabel: string;
  name?: string;
}) {
  // What is in the box while a person types: "7." is on its way to a number and must stay.
  const [typing, setTyping] = useState<string>();
  // A number that a button or Enter changed is read out: the box says only what is typed in it.
  const [said, setSaid] = useState('');
  const range = { min, max, step };
  const change = (direction: 1 | -1) => {
    const next = stepped(value, direction, range);
    setTyping(undefined);
    setSaid(String(next));
    if (next !== value) onValueChange(next);
  };
  /** Ends the typing: the box shows the number the caller has, and it is one that is allowed. */
  const settle = () => {
    const typed = typing === undefined ? value : typedNumber(typing);
    setTyping(undefined);
    // What is no number is dropped, and the one before it stays.
    const number = typed === undefined ? value : typed;
    const next = number === null ? null : settled(number, range);
    if (next !== number) setSaid(String(next));
    if (next !== value) onValueChange(next);
  };
  const button = (direction: 1 | -1) => {
    const end = direction === 1 ? max : min;
    const atEnd = value !== null && end !== undefined && (end - value) * direction <= 0;
    const Icon = direction === 1 ? AddIcon : LessIcon;
    return (
      <Button
        variant="secondary"
        size="icon"
        aria-label={direction === 1 ? moreLabel : lessLabel}
        // Not `disabled`: the focus would fall to the page at the last press.
        aria-disabled={atEnd || undefined}
        onClick={() => {
          if (!atEnd) change(direction);
        }}
      >
        <Icon aria-hidden />
      </Button>
    );
  };
  return (
    <div className="flex flex-wrap items-center gap-2">
      {button(-1)}
      <UnitInput
        unit={unit}
        name={name}
        inputMode={Number.isInteger(step) ? 'numeric' : 'decimal'}
        autoComplete="off"
        value={typing ?? (value === null ? '' : String(value))}
        onChange={(event) => {
          setTyping(event.target.value);
          const number = typedNumber(event.target.value);
          if (number === null || (number !== undefined && settled(number, range) === number)) {
            onValueChange(number);
          }
        }}
        onBlur={settle}
        onKeyDown={(event: KeyboardEvent) => {
          // The form goes after this key, so it takes the number that is allowed.
          if (event.key === 'Enter') settle();
          if (event.key !== 'ArrowUp' && event.key !== 'ArrowDown') return;
          event.preventDefault();
          change(event.key === 'ArrowUp' ? 1 : -1);
        }}
        className={unit === undefined ? 'w-20 text-center tabular-nums' : 'w-14 text-center'}
      />
      {button(1)}
      <span aria-live="polite" className="sr-only">
        {said}
      </span>
    </div>
  );
}
