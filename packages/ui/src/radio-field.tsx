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
 * move the choice. As a `list` each option may carry a line of detail; as `chips` they stand in
 * one row, for a choice of two to four short words such as a period. A longer list is a `Select`.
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
  look?: 'list' | 'chips';
  error?: ReactNode;
}) {
  const id = useId();
  const wrong = error !== undefined && error !== null;
  const input = (option: RadioOption<V>, className: string) => (
    <input
      type="radio"
      name={name}
      value={option.value}
      checked={option.value === value}
      disabled={option.disabled}
      aria-labelledby={`${id}-${option.value}`}
      aria-describedby={option.detail === undefined ? undefined : `${id}-${option.value}-detail`}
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
      <div className={look === 'chips' ? 'flex flex-wrap gap-2' : 'flex flex-col'}>
        {options.map((option) =>
          look === 'chips' ? (
            <label
              key={option.value}
              className={join(
                chipClasses,
                chipLook(option.value === value),
                'has-focus-visible:outline-focus has-focus-visible:outline-2 has-focus-visible:outline-offset-2',
                option.disabled === true && 'cursor-not-allowed opacity-60',
              )}
            >
              {input(option, 'sr-only')}
              {option.value === value ? (
                <DoneIcon aria-hidden className={join(ICON_SIZE.inline, 'shrink-0')} />
              ) : null}
              <span id={`${id}-${option.value}`}>{option.label}</span>
            </label>
          ) : (
            <label key={option.value} className={tickLabelClasses}>
              <span className="flex h-lh items-center">{input(option, tickClasses)}</span>
              <span className="min-w-0">
                <span id={`${id}-${option.value}`}>{option.label}</span>
                {option.detail === undefined ? null : (
                  <span
                    id={`${id}-${option.value}-detail`}
                    className="text-text-muted text-body-dense block"
                  >
                    {option.detail}
                  </span>
                )}
              </span>
            </label>
          ),
        )}
      </div>
      {wrong ? <ChoiceError id={`${id}-error`}>{error}</ChoiceError> : null}
    </fieldset>
  );
}

/** A choice drawn as a small box: a chip of `RadioField`, or a `FilterToggle`. */
export const chipClasses =
  'h-control max-md:min-h-control-phone relative inline-flex max-w-full cursor-pointer items-center gap-1.5 rounded-md border px-3 font-medium whitespace-nowrap max-md:h-auto max-md:py-1 max-md:whitespace-normal transition-colors duration-(--motion-fast) ease-out';

/** The box while it is not chosen, and once it is; the tick beside its words says so too. */
export const chipLook = (on: boolean) =>
  on
    ? 'border-accent bg-accent-soft text-accent-text'
    : 'border-border-strong bg-surface text-text-muted hover:text-text';
