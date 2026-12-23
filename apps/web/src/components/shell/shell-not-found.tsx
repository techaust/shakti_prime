'use client';

import { Button } from '@shakti/ui';
import Link from 'next/link';
import { usePathname, useSearchParams } from 'next/navigation';
import { useEffect, useState } from 'react';
import { findRecordElsewhere, type RecordElsewhere } from '../../actions/record-place';
import { opensOneRecord } from '../../screens/company-switch';
import { Page } from './page';
import { useCompanySwitch } from './use-company-switch';

/** The words every visit needs, from the server; those of a record elsewhere come with it. */
export interface NotFoundWords {
  title: string;
  body: string;
  home: string;
  looking: string;
}

/**
 * The content of the shell's not-found page. An address of one record is looked up in the
 * person's other companies first: when it is theirs there, the page says which company it belongs
 * to and offers the list of that kind in the company chosen, or the way back. Until the answer is
 * here it says that it is looking, never that the link is wrong.
 */
export function ShellNotFound({ words }: { words: NotFoundWords }) {
  const pathname = usePathname();
  const search = useSearchParams().toString();
  const address = `${pathname}?${search}`;
  const asks = opensOneRecord(pathname, search);
  const [answer, setAnswer] = useState<{ address: string; found: RecordElsewhere | null }>();
  const { pending, switchTo } = useCompanySwitch();
  useEffect(() => {
    if (!asks) return;
    let current = true;
    const settle = (found: RecordElsewhere | null) => {
      if (current) setAnswer({ address, found });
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
  }, [asks, address, pathname, search]);

  const settled = answer?.address === address ? answer : undefined;
  const looking = asks && settled === undefined;
  const found = settled?.found ?? null;
  return (
    <Page title={looking ? words.looking : (found?.title ?? words.title)} width="form">
      <p role="status" className="text-text-muted">
        {looking ? '' : (found?.body ?? words.body)}
      </p>
      <div className="flex flex-wrap items-center gap-3">
        {looking ? null : found === null ? (
          <Button asChild>
            <Link href="/home">{words.home}</Link>
          </Button>
        ) : (
          <>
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
          </>
        )}
      </div>
    </Page>
  );
}
