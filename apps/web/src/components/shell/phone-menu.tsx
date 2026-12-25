'use client';

import { Sheet, SheetContent, SheetTitle, type ReturnFocusTo } from '@shakti/ui';
import type { ReactNode } from 'react';
import { useBackCloses } from './back-closes';

/**
 * The phone menu's sheet (docs/08-design-system.md §5), loaded by the shell when the menu is first
 * opened, so the dialog code is not part of a screen's first load. It takes the whole screen; the
 * shell draws what is in it.
 */
export function PhoneMenu({
  open,
  onOpenChange,
  title,
  closeLabel,
  returnFocusTo,
  children,
}: {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  /** The sheet's name, and its heading. */
  title: string;
  closeLabel: string;
  /** The button that opened it. */
  returnFocusTo: ReturnFocusTo;
  children: ReactNode;
}) {
  useBackCloses(open, () => {
    onOpenChange(false);
  });
  return (
    <Sheet open={open} onOpenChange={onOpenChange}>
      <SheetContent
        side="left"
        closeLabel={closeLabel}
        returnFocusTo={returnFocusTo}
        // The dialog's own first place is the first button, which passes over the menu's links.
        onOpenAutoFocus={(event) => {
          const sheet = event.currentTarget;
          const line = sheet instanceof Element ? sheet.querySelector<HTMLElement>('nav a') : null;
          if (line === null) return;
          event.preventDefault();
          line.focus();
        }}
        // A message over the sheet ("Your account menu didn't open. Try again") is answered from
        // the sheet, which stays as it is.
        onInteractOutside={(event) => {
          const { target } = event.detail.originalEvent;
          if (target instanceof Element && target.closest('[data-sonner-toaster]') !== null) {
            event.preventDefault();
          }
        }}
        className="bg-ground w-full gap-2 border-r-0 px-1.5 pt-5.5 pb-4"
      >
        <SheetTitle className="px-4.5 pb-2">{title}</SheetTitle>
        {children}
      </SheetContent>
    </Sheet>
  );
}
