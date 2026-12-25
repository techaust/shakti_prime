import { ChoiceError } from '@shakti/ui/checkbox';
import type { ReactNode } from 'react';

/** A box of a public page: its label above, and under it the sentence that says what is wrong. */
export function FormField({
  label,
  id,
  error,
  errorId,
  children,
}: {
  label: string;
  id: string;
  error?: ReactNode;
  /** The id the box names as its description while it is wrong. */
  errorId?: string;
  children: ReactNode;
}) {
  return (
    <div className="flex flex-col gap-1.5">
      <label htmlFor={id} className="font-medium">
        {label}
      </label>
      {children}
      {error === undefined || error === null || errorId === undefined ? null : (
        <ChoiceError id={errorId}>{error}</ChoiceError>
      )}
    </div>
  );
}
