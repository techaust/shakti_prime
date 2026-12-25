'use client';

import { toast, useDeferredPart } from '@shakti/ui';
import { useTranslations } from 'next-intl';
import { useEffect, useState } from 'react';

const load = () => import('./privacy-dialogs');

type Dialogs = Awaited<ReturnType<typeof load>>;

/**
 * The dialogs of the privacy pages, fetched on the first press, so each page ships only what it
 * shows; `early` fetches them once the page is there, so a press with no signal still opens its
 * question. `opening` is true until they are here, for the pressed button's waiting look; where
 * they cannot be fetched, the page stays and says so.
 */
export function usePrivacyDialogs({ early = false }: { early?: boolean } = {}) {
  const common = useTranslations('common');
  const part = useDeferredPart(load);
  const [dialogs, setDialogs] = useState<Dialogs>();
  const { preload } = part;
  useEffect(() => {
    if (early) preload();
  }, [early, preload]);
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
