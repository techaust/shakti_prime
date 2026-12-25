'use client';

import { toast, useDeferredPart } from '@shakti/ui';
import { useTranslations } from 'next-intl';
import { useState, type ComponentType } from 'react';

/**
 * A dialog that a page fetches when it is first asked for, by the kit's `useDeferredPart()`. With no
 * signal the page stays as it is and says that the dialog did not open, and the next press tries
 * again; a bare `dynamic()` drawn at the press would take the whole page down with it.
 * `ask` takes the button that was pressed, and runs `then` once `Part` can be drawn.
 */
export function useDialogPart<P>(load: () => Promise<ComponentType<P>>) {
  const common = useTranslations('common');
  const { pending, request } = useDeferredPart(load);
  const [Part, setPart] = useState<ComponentType<P>>();
  const ask = (button: HTMLElement, then: () => void) => {
    request(
      [button],
      (part) => {
        setPart(() => part);
        then();
      },
      () => {
        toast.error(common('openFailed'));
      },
    );
  };
  return { Part, pending, ask };
}
