'use client';

import { toast } from '@shakti/ui';
import type { Route } from 'next';
import Link from 'next/link';
import type { ComponentProps } from 'react';

/**
 * A tab's link beside the choices. With no signal the browser would leave the page for its own
 * error, so the page and its figures stay, and `offline` says why, as a choice does.
 */
export function ViewLink({
  offline,
  ...link
}: Omit<ComponentProps<typeof Link>, 'href' | 'scroll' | 'onClick'> & {
  href: Route;
  offline: string;
}) {
  return (
    <Link
      {...link}
      scroll={false}
      onClick={(event) => {
        // In a new tab or window the page here stays anyway.
        if (navigator.onLine || event.ctrlKey || event.metaKey || event.shiftKey) return;
        event.preventDefault();
        toast.error(offline);
      }}
    />
  );
}
