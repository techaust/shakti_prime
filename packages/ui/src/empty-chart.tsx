import type { ReactNode } from 'react';

/** A value of a chart with its words, such as "₹14.2 lakh". */
export interface ChartValue {
  value: number;
  text: string;
}

/** A chart with no figure yet: what it would show, and the sentence that says there is nothing. */
export function EmptyChart({ caption, children }: { caption: string; children: ReactNode }) {
  return (
    <div>
      <p className="font-semibold">{caption}</p>
      <p className="text-text-muted">{children}</p>
    </div>
  );
}
