'use client';

import { Button } from '@shakti/ui';
import { useTranslations } from 'next-intl';
import Link from 'next/link';
import { usePathname, useSearchParams } from 'next/navigation';
import { useEffect, useState, useTransition, type ReactNode } from 'react';
import { findRecordElsewhere, type RecordPlace } from '../../actions/record-place';
import { opensOneRecord } from '../../screens/company-switch';
import { ScreenMessage } from '../screens/screen-message';
import { useCompanySwitch } from './use-company-switch';

export interface RecordElsewhereProps {
  looking: ReactNode;
  children: ReactNode;
}

/**
 * A record the person may read in another of their companies: which company it belongs to, with the
 * list of that kind in the company chosen, or the way back. A record found in none of them is named
 * by its kind, from the address, with the way to its list: the same words whether it is gone or not
 * the person's to read. For any other address, and when the look fails, `children`. Drawn in the
 * region of `shell-not-found.tsx`, which reads the answer out.
 */
export function RecordElsewhere({ looking, children }: RecordElsewhereProps) {
  const home = useTranslations('errorPage');
  const pathname = usePathname();
  const search = useSearchParams().toString();
  const asks = opensOneRecord(pathname, search);
  // Undefined until the answer is here; null for an address of no record.
  const [found, setFound] = useState<RecordPlace | null>();
  const [pending, start] = useTransition();
  const switchTo = useCompanySwitch(start);
  useEffect(() => {
    if (!asks) return;
    let current = true;
    const settle = (answer: RecordPlace | null) => {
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
  const list = found.list && (
    <Button asChild>
      <Link href={found.list.href}>{found.list.label}</Link>
    </Button>
  );
  return (
    <ScreenMessage
      title={found.title}
      actions={
        <>
          {list}
          {found.found ? (
            <Button
              variant={list === null ? 'primary' : 'secondary'}
              pending={pending}
              onClick={() => {
                switchTo(found.back.entityId, found.back.returnTo);
              }}
            >
              {found.back.label}
            </Button>
          ) : (
            <Button variant={list === null ? 'primary' : 'secondary'} asChild>
              <Link href="/home">{home('home')}</Link>
            </Button>
          )}
        </>
      }
    >
      <p className="text-text-muted">{found.body}</p>
    </ScreenMessage>
  );
}
