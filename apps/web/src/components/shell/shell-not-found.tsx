'use client';

import { usePathname, useSearchParams } from 'next/navigation';
import { useEffect, useState, type ComponentType, type ReactNode } from 'react';
import type { RecordElsewhereProps } from './record-elsewhere';

/**
 * The shell's not-found page: `children`, unless the address names a record. That is looked up in
 * the person's other companies first (`record-elsewhere.tsx`), and until the answer is here the
 * page says that it is looking, never that the link is wrong. Next.js puts this file in every
 * page's first load, so the look itself is fetched when it is needed.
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
  if (!asks || Look === null) return children;
  return Look === undefined ? (
    looking
  ) : (
    <Look key={address} looking={looking}>
      {children}
    </Look>
  );
}
