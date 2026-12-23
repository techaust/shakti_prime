'use client';

import {
  Button,
  Sheet,
  SheetClose,
  SheetContent,
  SheetTitle,
  type ReturnFocusTo,
} from '@shakti/ui';
import type { ReactNode } from 'react';

/** A report's choices on a phone, in a sheet that is fetched when it is first opened. */
export function ReportChoicesSheet({
  open,
  onOpenChange,
  title,
  closeLabel,
  doneLabel,
  returnFocusTo,
  children,
}: {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  title: string;
  closeLabel: string;
  doneLabel: string;
  returnFocusTo: ReturnFocusTo;
  children: ReactNode;
}) {
  return (
    <Sheet open={open} onOpenChange={onOpenChange}>
      <SheetContent closeLabel={closeLabel} returnFocusTo={returnFocusTo}>
        <SheetTitle>{title}</SheetTitle>
        {children}
        <SheetClose asChild>
          <Button>{doneLabel}</Button>
        </SheetClose>
      </SheetContent>
    </Sheet>
  );
}
