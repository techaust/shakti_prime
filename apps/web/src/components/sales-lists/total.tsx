import type { ReactNode } from 'react';

/**
 * The total at the head of a quote or an order. An amount broken between its digits reads as another
 * one, and one wider than the page pushes it aside, so it gets smaller instead, as `Figure` does.
 */
export function Total({ label, children }: { label: ReactNode; children: ReactNode }) {
  return (
    <p className="@container flex flex-col">
      <span className="text-text-muted">{label}</span>
      <span
        className="text-figure whitespace-nowrap tabular-nums"
        style={{ fontSize: 'min(var(--font-figure-size), 12.5cqi)' }}
      >
        {children}
      </span>
    </p>
  );
}
