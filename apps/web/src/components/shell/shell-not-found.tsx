'use client';

import { Button } from '@shakti/ui';
import type { Route } from 'next';
import Link from 'next/link';
import { usePathname, useSearchParams } from 'next/navigation';
import { useEffect, useState } from 'react';
import { findRecordElsewhere, type RecordElsewhere } from '../../actions/record-place';
import { opensOneRecord } from '../../screens/company-switch';
import { useCompanySwitch } from './use-company-switch';

/** The words every visit needs, from the server; those of a record elsewhere come with it. */
export interface NotFoundWords {
  title: string;
  body: string;
  home: string;
  looking: string;
}

/**
 * The content of the shell's not-found page, which the shell's own main region holds. An address of one record is looked up in the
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
    <div className="mx-auto flex min-h-dvh w-full max-w-md flex-col justify-center gap-6 px-4 py-12">
      <div className="flex flex-col gap-2">
        <h1 className="text-h1">{looking ? words.looking : (found?.title ?? words.title)}</h1>
        <p role="status" className="text-text-muted">
          {looking ? '' : (found?.body ?? words.body)}
        </p>
      </div>
      {looking ? null : found === null ? (
        <PrimaryLink href="/home">{words.home}</PrimaryLink>
      ) : (
        <div className="flex flex-wrap items-center gap-3">
          {found.list === null ? null : (
            <PrimaryLink href={found.list.href}>{found.list.label}</PrimaryLink>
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
      )}
    </div>
  );
}

function PrimaryLink({ href, children }: { href: Route; children: string }) {
  return (
    <Link
      href={href}
      className="bg-accent text-accent-fg hover:bg-accent-hover inline-flex h-9 items-center self-start rounded-md px-4 font-medium max-md:h-11"
    >
      {children}
    </Link>
  );
}
