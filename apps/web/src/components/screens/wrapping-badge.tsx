import { StatusBadge } from '@shakti/ui';
import type { ComponentProps } from 'react';

/**
 * A badge of a few words in a table's row: on a phone, with text at twice its size, its words take
 * a second line instead of pushing the page sideways. At the usual size it is the kit's own.
 */
export function WrappingBadge(props: ComponentProps<typeof StatusBadge>) {
  return (
    <StatusBadge {...props} className="max-md:h-auto max-md:min-h-5 max-md:whitespace-normal" />
  );
}
