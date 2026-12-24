'use client';

import { useId, type ReactNode } from 'react';
import { ChoiceError, tickClasses, tickLabelClasses } from './checkbox';
import { DoneIcon, ICON_SIZE } from './icons';
import { join } from './join';

export interface RadioOption<V extends string> {
  value: V;
  label: ReactNode;
  detail?: ReactNode;
  disabled?: boolean;
}

/**
 * One of a few (docs/08-design-system.md §6): the browser's own radio buttons, so the arrow keys
 * move the choice. As a `list` each option may carry a line of detail; as `cards` each is a box of
 * its own, side by side where there is room, for a choice that a page turns on. As `chips` they
 * stand in one row, for a choice of two to four short words among the filters of a list; as a
 * `switch` they are the two or three parts of one bar, for what the part of the page under it
 * shows. A longer list is a `Select`.
 */
export function RadioField<V extends string>({
  legend,
  legendHidden = false,
  name,
  value,
  onValueChange,
  options,
  look = 'list',
  error,
}: {
  legend: ReactNode;
  /** Keeps the legend for screen readers alone, where the row explains itself (a period). */
  legendHidden?: boolean;
  /** The name in the form, one to a group on the page. */
  name: string;
  /** The option chosen; undefined while none is. */
  value: V | undefined;
  onValueChange: (value: V) => void;
  options: readonly RadioOption<V>[];
  look?: 'list' | 'cards' | 'chips' | 'switch';
  error?: ReactNode;
}) {
  const id = useId();
  const wrong = error !== undefined && error !== null;
  // By its place, not its value: an id with a space in it is two ids, and the name is lost.
  const words = (i: number) => `${id}-${String(i)}`;
  const input = (option: RadioOption<V>, i: number, className: string) => (
    <input
      type="radio"
      name={name}
      value={option.value}
      checked={option.value === value}
      disabled={option.disabled}
      aria-labelledby={words(i)}
      aria-describedby={option.detail === undefined ? undefined : `${words(i)}-detail`}
      onChange={() => {
        onValueChange(option.value);
      }}
      className={className}
    />
  );
  return (
    <fieldset
      aria-describedby={wrong ? `${id}-error` : undefined}
      className="flex min-w-0 flex-col gap-1.5"
    >
      <legend className={legendHidden ? 'sr-only' : 'text-text-muted text-body mb-1.5 font-medium'}>
        {legend}
      </legend>
      <div className={rowClasses[look]}>
        {options.map((option, i) => {
          const chosen = option.value === value;
          if (look === 'chips' || look === 'switch') {
            return (
              <label
                key={option.value}
                className={join(
                  look === 'chips' ? chipClasses : partClasses,
                  look === 'chips' ? chipLook(chosen) : partLook(chosen),
                  ringOf,
                  option.disabled === true && 'cursor-not-allowed opacity-60',
                )}
              >
                {input(option, i, 'sr-only')}
                {chosen && look === 'chips' ? (
                  <DoneIcon aria-hidden className={join(ICON_SIZE.inline, 'shrink-0')} />
                ) : null}
                <span id={words(i)}>{option.label}</span>
              </label>
            );
          }
          return (
            <label
              key={option.value}
              className={
                look === 'list'
                  ? tickLabelClasses
                  : join(cardClasses, cardLook(chosen, option.disabled === true), ringOf)
              }
            >
              <span className="flex h-lh items-center">
                {input(
                  option,
                  i,
                  // The card has the ring.
                  join(tickClasses, look === 'cards' && 'focus-visible:outline-none!'),
                )}
              </span>
              <span className="min-w-0">
                <span id={words(i)} className={look === 'cards' ? 'font-medium' : undefined}>
                  {option.label}
                </span>
                {option.detail === undefined ? null : (
                  <span id={`${words(i)}-detail`} className="text-text-muted text-body-dense block">
                    {option.detail}
                  </span>
                )}
              </span>
            </label>
          );
        })}
      </div>
      {wrong ? <ChoiceError id={`${id}-error`}>{error}</ChoiceError> : null}
    </fieldset>
  );
}

/** Where the options stand. The bar takes a phone's whole width, and its parts share it. */
const rowClasses = {
  list: 'flex flex-col',
  cards: 'grid grid-cols-[repeat(auto-fit,minmax(min(100%,13rem),1fr))] gap-2',
  chips: 'flex flex-wrap gap-2',
  switch:
    'bg-surface-3 flex max-w-full flex-wrap gap-0.5 self-start rounded-md p-0.5 max-md:self-stretch',
} as const;

/** The ring of the browser's own button, round the whole of what can be pressed. */
const ringOf =
  'has-focus-visible:outline-focus has-focus-visible:outline-2 has-focus-visible:outline-offset-2';

/** A part of the bar: with large text a part that does not fit goes to a line of its own. */
const partClasses =
  'relative inline-flex min-h-8 max-w-full min-w-0 grow cursor-pointer items-center justify-center gap-1.5 rounded-sm text-center font-medium break-words max-md:min-h-control-phone transition-colors duration-(--motion-fast) ease-out';

/** The chosen part is a raised one with a line round it, which a contrast theme shows too. */
const partLook = (on: boolean) =>
  on
    ? 'border-border-strong bg-surface text-text border px-3'
    : 'text-text-muted hover:text-text px-3.25';

const cardClasses =
  'flex items-start gap-2.5 rounded-lg border px-3.5 py-3 transition-colors duration-(--motion-fast) ease-out';

/** The chosen card; one that cannot be chosen has a broken line round it, and its detail says why. */
const cardLook = (on: boolean, off: boolean) =>
  off
    ? 'border-border text-text-muted cursor-not-allowed border-dashed'
    : join(
        'cursor-pointer',
        on ? 'border-accent bg-accent-soft' : 'border-border-strong bg-surface hover:bg-surface-2',
      );

/** A choice drawn as a small box: a chip of `RadioField`, or a `FilterToggle`. */
export const chipClasses =
  'h-control max-md:min-h-control-phone relative inline-flex max-w-full cursor-pointer items-center gap-1.5 rounded-md border px-3 font-medium whitespace-nowrap max-md:h-auto max-md:py-1 max-md:whitespace-normal transition-colors duration-(--motion-fast) ease-out';

/** The box while it is not chosen, and once it is; the tick beside its words says so too. */
export const chipLook = (on: boolean) =>
  on
    ? 'border-accent bg-accent-soft text-accent-text'
    : 'border-border-strong bg-surface text-text-muted hover:text-text';
