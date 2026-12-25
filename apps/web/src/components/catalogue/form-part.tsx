import type { ReactNode } from 'react';

/** One part of a long form under its own heading. */
export function Part({ title, children }: { title: string; children: ReactNode }) {
  return (
    <fieldset className="flex min-w-0 flex-col gap-4">
      <legend className="text-h3 mb-3">{title}</legend>
      {children}
    </fieldset>
  );
}
