'use client';

import { toast } from '@shakti/ui';
import { AskedComing, useAskedPart } from '@shakti/ui/asked';
import { useTranslations } from 'next-intl';
import { useLayoutEffect, useState, type ComponentType } from 'react';

/** What a dialog is told when it goes, by the name it has for it. */
interface Closes {
  onClose?: () => void;
  onCancel?: () => void;
  onOpenChange?: (open: boolean) => void;
  /**
   * A dialog that stays on the page between its openings says here whether it is open: `false` is
   * closed, and what it is open with counts as open.
   */
  open?: unknown;
}

/**
 * Gives the focus back to what opened the dialog, when closing it leaves the focus nowhere: Radix
 * returns it only to a trigger of its own, and a dialog that names its places (`returnFocusTo`)
 * has put it there by then or does so after.
 */
function useWayBack(open: boolean) {
  // Before the dialog takes the focus, which it does in an effect.
  useLayoutEffect(() => {
    if (!open) return undefined;
    const opener = document.activeElement;
    return () => {
      setTimeout(() => {
        if (document.activeElement === document.body && opener instanceof HTMLElement)
          opener.focus();
      });
    };
  }, [open]);
}

/**
 * A dialog whose code is no part of its page's first load, in place of `dynamic()`, and used as
 * the dialog itself is:
 *
 *     const LenderDialog = asked(() => import('./lender-dialog').then((m) => m.LenderDialog));
 *
 * It is fetched when it is first asked for. When that fails, with no signal say, the page stays as
 * it is, a message says so and the dialog counts as closed, so the next press fetches it again;
 * `dynamic()` puts the error screen in the place of the page, and keeps the failure.
 */
export function asked<P extends Closes>(load: () => Promise<ComponentType<P>>): ComponentType<P> {
  let known: ComponentType<P> | undefined;
  const fetched = async () => (known = await load());

  return function Asked(props: P) {
    const t = useTranslations('common');
    const [had] = useState(() => known);
    useWayBack(props.open !== false);
    const { part, coming } = useAskedPart(
      fetched,
      had === undefined && props.open !== false,
      (failed) => {
        if (failed) toast.error(t('questionNotOpened'));
        props.onClose?.();
        props.onCancel?.();
        props.onOpenChange?.(false);
      },
    );
    const Dialog = had ?? part;
    if (Dialog !== undefined) return <Dialog {...props} />;
    return coming ? <AskedComing label={t('questionComing')} /> : null;
  };
}
