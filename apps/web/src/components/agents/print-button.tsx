'use client';

import { Button } from '@shakti/ui';
import { PrintIcon } from '@shakti/ui/icons';

/** Opens the browser's print dialog for the page; never printed itself. */
export function PrintButton({ label }: { label: string }) {
  return (
    <Button
      type="button"
      variant="secondary"
      className="print:hidden"
      onClick={() => {
        window.print();
      }}
    >
      <PrintIcon aria-hidden />
      {label}
    </Button>
  );
}
