'use client';

import { Button } from '@shakti/ui';
import type { Route } from 'next';
import Link, { useLinkStatus } from 'next/link';
import type { ReactNode } from 'react';

/** Load more, as a link to the longer list: the page stays where it is and says that it works. */
export function MoreLink({ href, children }: { href: string; children: ReactNode }) {
  return (
    <Button asChild variant="secondary" size="sm">
      <Link href={href as Route} scroll={false} replace prefetch={false}>
        <Working>{children}</Working>
      </Link>
    </Button>
  );
}

function Working({ children }: { children: ReactNode }) {
  const { pending } = useLinkStatus();
  return (
    <span aria-busy={pending || undefined} className={pending ? 'opacity-60' : undefined}>
      {children}
    </span>
  );
}
