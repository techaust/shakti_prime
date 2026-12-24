import { Button } from '@shakti/ui';
import type { ReactNode } from 'react';

/** A link with a button's look, as the parts of the design preview hold one; it stays on the page. */
export function ActionLook({
  href,
  quiet = false,
  children,
}: {
  href: string;
  quiet?: boolean;
  children: ReactNode;
}) {
  return (
    <Button asChild variant={quiet ? 'secondary' : 'primary'}>
      <a href={href}>{children}</a>
    </Button>
  );
}
