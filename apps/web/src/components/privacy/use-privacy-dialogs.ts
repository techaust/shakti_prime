'use client';

import { toast, useDeferredPart } from '@shakti/ui';
import { useTranslations } from 'next-intl';
import { useState } from 'react';

const load = () => import('./privacy-dialogs');

type Dialogs = Awaited<ReturnType<typeof load>>;

/**
 * The dialogs of the privacy pages, fetched on the first press, so each page ships only what it
 * shows. `opening` is true until they are here, for the pressed button's waiting look; where they
 * cannot be fetched, with no signal, the page stays and says so.
 */
export function usePrivacyDialogs() {
  const common = useTranslations('common');
  const part = useDeferredPart(load);
  const [dialogs, setDialogs] = useState<Dialogs>();
  return {
    dialogs,
    opening: part.pending,
    /** Fetches them for what was pressed, then runs `then`. */
    ask: (pressed: HTMLElement | null, then: () => void) => {
      part.request(
        pressed === null ? [] : [pressed],
        (all) => {
          setDialogs(() => all);
          then();
        },
        () => {
          toast.error(common('openFailed'));
        },
      );
    },
  };
}
