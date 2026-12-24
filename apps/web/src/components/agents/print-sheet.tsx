import type { ReactNode } from 'react';
import { LightOnPaper } from '../light-on-paper';

// A screen that prints as a document (docs/08-design-system.md §1, "printed outputs are always
// light"): in print, only the sheet shows, on A4 with 15 mm margins, and the whole page is light to
// the paper's edge, whatever theme the screen is in (`LightOnPaper`).

const PRINT_CSS = `@media print {
  @page { size: A4; margin: 15mm; }
  body * { visibility: hidden; }
  .print-sheet, .print-sheet * { visibility: visible; }
  .print-sheet { position: absolute; top: 0; left: 0; width: 100%; background: var(--bg); color: var(--text); }
}`;

/** The sheet: on screen it is the page as it stands; in print it is all there is, light. */
export function PrintSheet({ children }: { children: ReactNode }) {
  return (
    <div className="print-sheet">
      <LightOnPaper />
      <style>{PRINT_CSS}</style>
      {children}
    </div>
  );
}
