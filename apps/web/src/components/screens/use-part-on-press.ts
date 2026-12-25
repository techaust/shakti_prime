'use client';

import { toast, useDeferredPart } from '@shakti/ui';
import { useTranslations } from 'next-intl';
import { useState } from 'react';

/**
 * A dialog fetched when its button is pressed (`useDeferredPart`). It opens once it is here and the
 * person is still at the button; one that did not come is said, and the next press asks again.
 * `load` stays the same from one drawing to the next.
 */
export function usePartOnPress<T>(load: () => Promise<T>) {
  const t = useTranslations('common');
  const { pending, request } = useDeferredPart(load);
  const [opened, setOpened] = useState<{ part: T; button: HTMLElement }>();
  return {
    /** It is on its way: the button's `pending`. */
    pending,
    /** What was fetched, and the button that gets the keyboard back, while it is open. */
    opened,
    open: (button: HTMLElement) => {
      request(
        [button],
        (part) => {
          setOpened({ part, button });
        },
        () => {
          toast.error(t('openFailed'));
        },
      );
    },
    close: () => {
      setOpened(undefined);
    },
  };
}
