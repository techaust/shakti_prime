'use client';

import { useState, type KeyboardEvent, type ReactNode } from 'react';
import { Button } from './button';
import { AddIcon, LessIcon } from './icons';
import { Input } from './input';
import { stepped, typedNumber, within } from './number-value';

/**
 * A number with a minus and a plus (docs/08-design-system.md §6), for a small count such as the pumps
 * on an order line. It can be typed, and the up and down arrows change it. A number outside the
 * range comes back into it when the box is left. It stands inside a `Field`, which names it.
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
  /** What is counted, beside the box: "pumps", "kW". */
  unit?: ReactNode;
  /** The names of the two buttons: "One less", "One more". */
  lessLabel: string;
  moreLabel: string;
  name?: string;
}) {
  // What is in the box while a person types: "7." is on its way to a number and must stay.
  const [typing, setTyping] = useState<string>();
  // A press on a button changes a box that has no focus, so the new number is read out.
  const [said, setSaid] = useState('');
  const range = { min, max, step };
  const change = (direction: 1 | -1) => {
    const next = stepped(value, direction, range);
    setTyping(undefined);
    setSaid(String(next));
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
      <Input
        name={name}
        inputMode={Number.isInteger(step) ? 'numeric' : 'decimal'}
        autoComplete="off"
        value={typing ?? (value === null ? '' : String(value))}
        onChange={(event) => {
          setTyping(event.target.value);
          const number = typedNumber(event.target.value);
          if (number !== undefined) onValueChange(number);
        }}
        onBlur={() => {
          setTyping(undefined);
          if (value !== null && within(value, range) !== value) onValueChange(within(value, range));
        }}
        onKeyDown={(event: KeyboardEvent) => {
          if (event.key !== 'ArrowUp' && event.key !== 'ArrowDown') return;
          event.preventDefault();
          change(event.key === 'ArrowUp' ? 1 : -1);
        }}
        className="w-20 text-center tabular-nums"
      />
      {button(1)}
      {unit === undefined ? null : <span className="text-text-muted">{unit}</span>}
      <span aria-live="polite" className="sr-only">
        {said}
      </span>
    </div>
  );
}
