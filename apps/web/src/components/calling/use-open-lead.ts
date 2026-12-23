'use client';

import type { CallLeadDto } from '@shakti/contracts';
import { useCallback, useEffect, useRef, useState } from 'react';
import { loadCallLead } from '../../actions/calling';
import { settle } from '../screens/settle';
import { useQuery } from '../screens/use-command';

/**
 * The lead open in a calling workspace, and the next one on its way. Another lead opens only when
 * it was the last one asked for, however the answers come in, and `leaving` says the open one is
 * being left: nothing is dialled or logged on it meanwhile. A lead that does not load leaves the
 * open one in its place.
 */
export function useOpenLead(initial: CallLeadDto | null) {
  const [lead, setLead] = useState(initial);
  // The lead asked for and not open yet, and a count of the leads asked for.
  const [coming, setComing] = useState<string>();
  const asks = useRef(0);
  // Counts the leads opened; the heading takes the keyboard once it is on the page.
  const [opened, setOpened] = useState(0);
  const headingRef = useRef<HTMLHeadingElement>(null);
  const { load, pending, failure } = useQuery<CallLeadDto>();

  /** Asks for a lead; `onOpen` runs as it opens, unless another was asked for since. */
  const open = useCallback(
    (ref: { entityId: number; opportunityId: string }, onOpen?: () => void) => {
      // Only the lead's reference: the input is strict, and a queue row, a card or a lead carries more.
      const input = { entityId: ref.entityId, opportunityId: ref.opportunityId };
      const ask = (asks.current += 1);
      setComing(input.opportunityId);
      load(
        async () => {
          const answer = await settle(() => loadCallLead(input));
          // It did not load: the lead still open takes its keys back.
          if (!answer.ok && asks.current === ask) setComing(undefined);
          return answer;
        },
        (loaded) => {
          if (asks.current !== ask) return;
          setComing(undefined);
          setLead(loaded);
          setOpened((n) => n + 1);
          onOpen?.();
        },
      );
    },
    [load],
  );

  /** Reads the open lead again after a change; `onRead` runs unless another was asked for since. */
  const reread = useCallback(
    (onRead?: () => void) => {
      if (lead === null) return;
      const ask = asks.current;
      load(
        () => loadCallLead({ entityId: lead.entityId, opportunityId: lead.opportunityId }),
        (loaded) => {
          // Another lead opened meanwhile stays open: the next outcome must not land on this one.
          setLead((current) =>
            current?.opportunityId === loaded.opportunityId ? loaded : current,
          );
          if (asks.current === ask) onRead?.();
        },
      );
    },
    [load, lead],
  );

  // The workspace takes the keyboard back once a lead is open, so the next key is the workspace's.
  useEffect(() => {
    if (opened > 0) headingRef.current?.focus();
  }, [opened]);

  return {
    lead,
    leaving: coming !== undefined && coming !== lead?.opportunityId,
    open,
    reread,
    headingRef,
    pending,
    failure,
  };
}
