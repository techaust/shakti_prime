import type { ReactNode } from 'react';

/** One part of the design preview, in all its states, under its name. */
export function Shelf({ title, children }: { title: string; children: ReactNode }) {
  return (
    <div className="flex min-w-0 flex-col gap-3">
      <h3 className="text-text-muted text-body font-semibold">{title}</h3>
      <div className="bg-surface border-border flex min-w-0 flex-col gap-6 rounded-lg border p-4">
        {children}
      </div>
    </div>
  );
}
