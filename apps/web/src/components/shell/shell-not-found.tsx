'use client';

import { usePathname, useSearchParams } from 'next/navigation';
import { useEffect, useState, type ComponentType, type ReactNode } from 'react';
import type { RecordElsewhereProps } from './record-elsewhere';

/**
 * The shell's not-found page: `children`, unless the address names a record. That is looked up in
 * the person's other companies first (`record-elsewhere.tsx`), and until the answer is here the
 * page says that it is looking, never that the link is wrong. A record found nowhere is named by its
 * kind, with its list. One region holds the looking and the
 * answer, so a screen reader says the answer when it takes the place of the looking. Next.js puts
 * this file in every page's first load, so the look itself is fetched when it is needed.
 */
export function ShellNotFound({ looking, children }: { looking: ReactNode; children: ReactNode }) {
  const address = `${usePathname()}?${useSearchParams().toString()}`;
  // An id anywhere in the address; `opensOneRecord()` then judges it exactly.
  const asks = /[\da-f]{8}-/.test(address);
  const [Look, setLook] = useState<ComponentType<RecordElsewhereProps> | null>();
  useEffect(() => {
    if (!asks) return;
    import('./record-elsewhere').then(
      (m) => {
        setLook(() => m.RecordElsewhere);
      },
      () => {
        setLook(null);
      },
    );
  }, [asks]);
  if (!asks) return children;
  return (
    <div role="status">
      {Look === undefined ? (
        looking
      ) : Look === null ? (
        children
      ) : (
        <Look key={address} looking={looking}>
          {children}
        </Look>
      )}
    </div>
  );
}
