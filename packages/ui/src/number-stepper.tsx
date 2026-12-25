'use client';

import { useState, type KeyboardEvent, type ReactNode } from 'react';
import { Button } from './button';
import { AddIcon, LessIcon } from './icons';
import { boxText, decimalsOf, stepped, typedValue } from './number-value';
import { UnitInput } from './unit-input';

/**
 * A number with a minus and a plus (docs/08-design-system.md §6), for a small count such as the pumps
 * on an order line. It can be typed, and the up and down arrows change it. The steps are for the
 * two buttons and the arrows: a number that is typed stays as it was typed and is handed over as it
 * is, one outside the range too. The caller refuses such a number in words, with the field's
 * `error` (`numberProblem()` in `number-value.ts` and `commaProblem()` in `commas.ts` find it). It
 * stands inside a `Field`, which names it.
 */
export function NumberStepper({
  value,
  onValueChange,
  min,
  max,
  step = 1,
  decimals = decimalsOf(step),
  unit,
  lessLabel,
  moreLabel,
  name,
}: {
  /** Null while no number stands in the box. */
  value: number | null;
  /** `typed` is what stands in the box, for the words of a number that cannot be taken. */
  onValueChange: (value: number | null, typed?: string) => void;
  /** The ends of the two buttons. */
  min?: number;
  max?: number;
  step?: number;
  /** How many digits after the point may be typed, where they are more than the step's. */
  decimals?: number;
  /** What is counted, in the box and read out with its name: "pumps", "kW". */
  unit?: ReactNode;
  /** The names of the two buttons: "One less", "One more". */
  lessLabel: string;
  moreLabel: string;
  name?: string;
}) {
  // What is in the box while a person types: "7." is on its way to a number and must stay.
  const [typed, setTyped] = useState<string>();
  // A number that a button or an arrow changed is read out: the box says only what is typed in it.
  const [said, setSaid] = useState('');
  const change = (direction: 1 | -1) => {
    const next = stepped(value, direction, { min, max, step });
    setTyped(undefined);
    setSaid(String(next));
    if (next !== value) onValueChange(next);
  };
  const atEnd = (direction: 1 | -1) => {
    const end = direction === 1 ? max : min;
    return value !== null && end !== undefined && (end - value) * direction <= 0;
  };
  const button = (direction: 1 | -1) => {
    const ends = atEnd(direction);
    const Icon = direction === 1 ? AddIcon : LessIcon;
    return (
      <Button
        variant="secondary"
        size="icon"
        aria-label={direction === 1 ? moreLabel : lessLabel}
        // Not `disabled`: the focus would fall to the page at the last press.
        aria-disabled={ends || undefined}
        onClick={() => {
          if (!ends) change(direction);
        }}
      >
        <Icon aria-hidden />
      </Button>
    );
  };
  return (
    // The minus, the box and the plus are one thing, and stay on one line: the box gives way.
    <div className="flex min-w-0 items-center gap-2">
      {button(-1)}
      <UnitInput
        unit={unit}
        name={name}
        inputMode={decimals === 0 ? 'numeric' : 'decimal'}
        autoComplete="off"
        value={boxText(typed, value)}
        onChange={(event) => {
          setTyped(event.target.value);
          onValueChange(typedValue(event.target.value), event.target.value);
        }}
        onKeyDown={(event: KeyboardEvent) => {
          if (event.key !== 'ArrowUp' && event.key !== 'ArrowDown') return;
          event.preventDefault();
          const direction = event.key === 'ArrowUp' ? 1 : -1;
          if (!atEnd(direction)) change(direction);
        }}
        className={
          unit === undefined
            ? 'w-20 min-w-12 shrink text-center tabular-nums'
            : 'w-14 min-w-10 shrink text-center'
        }
      />
      {button(1)}
      <span aria-live="polite" className="sr-only">
        {said}
      </span>
    </div>
  );
}
