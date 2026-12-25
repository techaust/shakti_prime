'use client';

import { useId, type ReactNode } from 'react';
import { useControlProps, useFieldControl } from './field-control';
import { Input, type InputProps } from './input';
import { join } from './join';

export interface UnitInputProps extends InputProps {
  /** What the number counts: "hours", "metre", "₹", "%". Without one this is a plain `Input`. */
  unit?: ReactNode;
  /** Before the number, for a currency sign. */
  unitFirst?: boolean;
}

/**
 * A box with its unit in it (docs/08-design-system.md §6). The unit is part of the box's name, so it
 * is read out with the label and never has to be typed or repeated there. It stands inside a
 * `Field`, or carries an `aria-label` of its own; `className` goes to the box one types in.
 */
export function UnitInput({
  unit,
  unitFirst = false,
  className,
  invalid,
  ...props
}: UnitInputProps) {
  const control = useControlProps(props, invalid);
  const field = useFieldControl();
  const own = useId();
  if (unit === undefined) return <Input {...props} invalid={invalid} className={className} />;
  const id = control.id ?? own;
  const unitId = `${id}-unit`;
  // An `aria-label` names the box by itself, so the box is the first part of its own name.
  const name = props['aria-label'] === undefined ? field?.labelId : id;
  const words = (
    <span id={unitId} className="text-text-muted max-w-1/2 shrink-0 break-words">
      {unit}
    </span>
  );
  return (
    <span
      className={join(
        'border-border-strong bg-surface min-h-control max-md:min-h-control-phone flex min-w-0 items-center gap-2 rounded-md border px-3',
        'has-aria-invalid:border-danger has-disabled:bg-surface-2 has-disabled:text-text-muted transition-colors duration-(--motion-fast) ease-out',
        'has-[input:focus-visible]:outline-focus has-[input:focus-visible]:outline-2 has-[input:focus-visible]:outline-offset-2',
      )}
    >
      {unitFirst ? words : null}
      <input
        {...props}
        {...control}
        id={id}
        aria-labelledby={name === undefined ? props['aria-labelledby'] : `${name} ${unitId}`}
        aria-describedby={
          name === undefined
            ? [control['aria-describedby'], unitId].filter(Boolean).join(' ')
            : control['aria-describedby']
        }
        className={join(
          'placeholder:text-text-subtle min-w-0 grow bg-transparent tabular-nums outline-none! disabled:cursor-not-allowed',
          className ?? 'w-full',
        )}
      />
      {unitFirst ? null : words}
    </span>
  );
}
