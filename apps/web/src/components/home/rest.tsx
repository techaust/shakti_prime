import { getTranslations } from 'next-intl/server';
import type { Route } from 'next';
import Link from 'next/link';
import type { ReactNode } from 'react';
import { formatCount } from '../../screens/format-count';

/**
 * What a part of Home has no room for, at the end of its heading: the way to the whole list, or how
 * many more there are in words where no page holds just these. A part never stops without saying so.
 */
export async function Rest({
  href,
  left,
  atLeast = false,
  children,
}: {
  href: Route | undefined;
  /** How many the part leaves out. */
  left: number;
  /** Whether nobody counted further than that. */
  atLeast?: boolean;
  /** The words of the way to all of them. */
  children: ReactNode;
}) {
  if (href !== undefined) return <Link href={href}>{children}</Link>;
  const t = await getTranslations('home.day');
  return (
    <span className="text-text-muted font-normal">
      {t(atLeast ? 'moreAtLeast' : 'more', { count: formatCount(left) })}
    </span>
  );
}
