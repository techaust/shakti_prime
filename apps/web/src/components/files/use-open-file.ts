'use client';

import { useState } from 'react';
import { openFile } from '../../actions/files';
import type { ActionResult } from '../../actions/result';
import { lookIfChanged } from '../screens/company-look';
import { settle } from '../screens/settle';
import { useSentWith, type CommandFailure } from '../screens/use-command';

/**
 * Signs a file's short-lived address: `openFile`, or the action of a kind of file with its own,
 * which records the opening and so takes what every write is sent with.
 */
type SignFile = (
  id: string,
  download?: boolean,
  sentWith?: unknown,
) => Promise<ActionResult<{ url: string }>>;

/**
 * Opens a checked file in a new tab through a short-lived signed address (`openFile`, unless the
 * screen names its own action). The tab is opened at the click, while it still counts as the
 * person's own, so no pop-up blocker stops it; the address is filled in when it arrives, and the
 * tab is closed again if it cannot be had. `save` downloads the file instead, on this page.
 */
export function useOpenFile(sign?: SignFile) {
  const sentWith = useSentWith();
  const [opening, setOpening] = useState(false);
  const [failure, setFailure] = useState<CommandFailure | undefined>();

  function follow(tab: Window | null, address: () => ReturnType<SignFile>, onFailed?: () => void) {
    setOpening(true);
    void settle(address).then((result) => {
      setOpening(false);
      if (result.ok) {
        setFailure(undefined);
        if (tab === null) window.location.assign(result.data.url);
        else tab.location.href = result.data.url;
        return;
      }
      tab?.close();
      lookIfChanged(result.error);
      onFailed?.();
      setFailure((previous) => ({
        error: result.error,
        reference: result.reference,
        attempt: (previous?.attempt ?? 0) + 1,
      }));
    });
  }

  /** `onFailed` runs when the file cannot be opened, for a screen that then offers another way. */
  function open(fileId: string, onFailed?: () => void) {
    const tab = window.open('about:blank', '_blank');
    if (tab !== null) tab.opener = null;
    follow(tab, () => (sign ?? openFile)(fileId, false, sentWith()), onFailed);
  }

  function save(fileId: string) {
    follow(null, () => (sign ?? openFile)(fileId, true, sentWith()));
  }

  return { open, save, opening, failure };
}
