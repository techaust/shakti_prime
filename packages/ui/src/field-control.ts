'use client';

import { createContext, useContext } from 'react';

// What a control reads from the `Field` around it, in a module of its own: a control that needs
// nothing else of the kit (the password box of the public sign-in pages) loads only this.

interface FieldControl {
  id: string;
  /** The label's own id, for a name of more than one part. */
  labelId?: string;
  describedBy: string | undefined;
  invalid: boolean;
}

export const FieldContext = createContext<FieldControl | undefined>(undefined);

/** The ids of a field's label and of the helper and error lines under it. */
export function fieldIds(id: string): { label: string; helper: string; error: string } {
  return { label: `${id}-field-label`, helper: `${id}-helper`, error: `${id}-error` };
}

/**
 * What the control inside a `Field` takes from it: its id, the lines that describe it and
 * whether it is marked wrong. Props given to the control itself win.
 */
export function useFieldControl(): FieldControl | undefined {
  return useContext(FieldContext);
}

/** The props a control takes from its `Field`, with the control's own props winning. */
export function useControlProps(
  props: { id?: string | undefined; 'aria-describedby'?: string | undefined },
  invalid: boolean | undefined,
): {
  id: string | undefined;
  'aria-invalid': true | undefined;
  'aria-describedby': string | undefined;
} {
  const field = useFieldControl();
  const isInvalid = invalid ?? field?.invalid ?? false;
  return {
    id: props.id ?? field?.id,
    'aria-invalid': isInvalid || undefined,
    'aria-describedby': props['aria-describedby'] ?? field?.describedBy,
  };
}
