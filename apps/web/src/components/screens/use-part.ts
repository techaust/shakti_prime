'use client';

import { toast, useDeferredPart } from '@shakti/ui';
import { useTranslations } from 'next-intl';
import { useCallback, useState, type ComponentType } from 'react';

/** A place on the page, as a button of it stands for one. */
type Place = Pick<Node, 'contains'>;

/**
 * A dialog that comes with its first press. With no signal it cannot come: the page then stays as
 * it is, says so, and the next press asks for it again, where a part fetched as it is drawn would
 * take the whole page away. `load` is one function of the module, not a new one at each drawing.
 */
export function usePart<P>(load: () => Promise<ComponentType<P>>) {
  const common = useTranslations('common');
  const { request, pending } = useDeferredPart(load);
  const [Part, setPart] = useState<ComponentType<P>>();
  /**
   * Runs `then` once the dialog can be drawn; `place` is what was pressed, so that one that comes
   * after the person went elsewhere stays shut.
   */
  const open = useCallback(
    (place: readonly Place[], then: () => void) => {
      if (Part !== undefined) {
        then();
        return;
      }
      request(
        place,
        (part) => {
          setPart(() => part);
          then();
        },
        () => {
          toast.error(common('openFailed'));
        },
      );
    },
    [Part, request, common],
  );
  return { /** The dialog, once it is here. */ Part, pending, open };
}
