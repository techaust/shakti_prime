import { Button } from '@shakti/ui';
import { CallIcon } from '@shakti/ui/icons';
import { join, roomForButtons } from '@shakti/ui/join';
import type { ReactNode } from 'react';

/**
 * Starts a call to a number; `label` says to whom, since the words on the button may not. A number
 * wider than a phone, as with large text, goes on in a second line.
 */
export function CallButton({
  phone,
  label,
  children,
}: {
  phone: string;
  label: string;
  children: ReactNode;
}) {
  return (
    <div className={join('inline-flex max-w-full', roomForButtons)}>
      <Button asChild size="sm" variant="secondary">
        <a href={`tel:${phone}`} aria-label={label}>
          <CallIcon aria-hidden />
          <span className="tabular-nums">{children}</span>
        </a>
      </Button>
    </div>
  );
}
