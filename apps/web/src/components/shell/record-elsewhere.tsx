'use client';

import { Button } from '@shakti/ui';
import Link from 'next/link';
import { usePathname, useSearchParams } from 'next/navigation';
import { useEffect, useState, useTransition, type ReactNode } from 'react';
import { findRecordElsewhere, type RecordElsewhere as Found } from '../../actions/record-place';
import { opensOneRecord } from '../../screens/company-switch';
import { useCompanySwitch } from './use-company-switch';

export interface RecordElsewhereProps {
  looking: ReactNode;
  children: ReactNode;
}

/**
 * A record the person may read in another of their companies: which company it belongs to, with the
 * list of that kind in the company chosen, or the way back. For any other address, and when the
 * look fails, `children`: the page says nothing of a record the person may not read. Drawn in the
 * region of `shell-not-found.tsx`, which reads the answer out.
 */
export function RecordElsewhere({ looking, children }: RecordElsewhereProps) {
  const pathname = usePathname();
  const search = useSearchParams().toString();
  const asks = opensOneRecord(pathname, search);
  // Undefined until the answer is here; null for a record found nowhere.
  const [found, setFound] = useState<Found | null>();
  const [pending, start] = useTransition();
  const switchTo = useCompanySwitch(start);
  useEffect(() => {
    if (!asks) return;
    let current = true;
    const settle = (answer: Found | null) => {
      if (current) setFound(answer);
    };
    findRecordElsewhere({ pathname, search }).then(
      (result) => {
        settle(result.ok ? result.data : null);
      },
      () => {
        settle(null);
      },
    );
    return () => {
      current = false;
    };
  }, [asks, pathname, search]);

  if (!asks || found === null) return children;
  if (found === undefined) return looking;
  return (
    <>
      <div className="flex flex-col gap-2">
        <h1 className="text-h1">{found.title}</h1>
        <p className="text-text-muted">{found.body}</p>
      </div>
      <div className="flex flex-wrap items-center gap-3">
        {found.list === null ? null : (
          <Button asChild>
            <Link href={found.list.href}>{found.list.label}</Link>
          </Button>
        )}
        <Button
          variant={found.list === null ? 'primary' : 'secondary'}
          pending={pending}
          onClick={() => {
            switchTo(found.back.entityId, found.back.returnTo);
          }}
        >
          {found.back.label}
        </Button>
      </div>
    </>
  );
}
