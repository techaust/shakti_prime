import type { Route } from 'next';
import Link from 'next/link';
import type { ReactNode } from 'react';

/**
 * Words that lead to a screen where it opens for the reader (`HomeReach`), and the words alone
 * where it does not. Words that only name the way, such as "Open orders", are left out there.
 */
export function ScreenLink({
  opens,
  href,
  className,
  children,
}: {
  opens: boolean;
  href: Route;
  className?: string;
  children: ReactNode;
}) {
  return opens ? (
    <Link href={href} className={className}>
      {children}
    </Link>
  ) : (
    children
  );
}
