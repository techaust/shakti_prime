'use client';

import type { LeadPageDto } from '@shakti/contracts';
import { useCallback, useEffect, useRef, useState } from 'react';
import { loadLeadPage, recheckLeadPage } from '../../actions/leads-page';
import { isTypingTarget } from '../../screens/keyboard';
import { settle } from '../screens/settle';
import { useQuery } from '../screens/use-command';
import { readOrPassedOn } from './passed-on';

/** One ask for a lead. */
interface LeadAsk {
  opportunityId: string;
  onOpen: (() => void) | undefined;
  /** Its answer has not come yet. */
  waiting: boolean;
}

/**
 * The lead open in a calling workspace, and the next one on its way. Another lead opens only when
 * it was the last one asked for, however the answers come in, and `leaving` says the open one is
 * being left: nothing is dialled or logged on it meanwhile. A lead that does not load leaves the
 * open one in its place.
 */
export function useOpenLead(
  initial: LeadPageDto | null,
  passedOn?: {
    /** The person's own result handed the lead on: a read that does not find it is no failure. */
    has: (opportunityId: string) => boolean;
    /** The open lead went to a colleague that way: the page opens the next one. */
    onGone: () => void;
  },
) {
  const [lead, setLead] = useState(initial);
  // The lead asked for and not open yet, and the last ask: for whom, what runs as the lead opens,
  // and whether it still waits.
  const [coming, setComing] = useState<string>();
  const last = useRef<LeadAsk>(undefined);
  // Counts the leads opened; the heading takes the keyboard once it is on the page.
  const [opened, setOpened] = useState(0);
  const headingRef = useRef<HTMLSpanElement>(null);
  const { load, pending, failure } = useQuery<LeadPageDto | null>();

  /**
   * Asks for a lead; `onOpen` runs as it opens, unless another was asked for since. A lead already
   * on its way is not asked for again, so a second press on a slow line does not put it off; it
   * opens as the last press asked.
   */
  const open = useCallback(
    (ref: { entityId: number; opportunityId: string }, onOpen?: () => void) => {
      // Only the lead's reference: the input is strict, and a queue row, a card or a lead carries more.
      const input = { entityId: ref.entityId, opportunityId: ref.opportunityId };
      if (last.current?.waiting === true && last.current.opportunityId === input.opportunityId) {
        last.current.onOpen = onOpen;
        return;
      }
      const ask: LeadAsk = { opportunityId: input.opportunityId, onOpen, waiting: true };
      last.current = ask;
      setComing(input.opportunityId);
      load(
        async () => {
          const answer = await settle(() => loadLeadPage(input));
          ask.waiting = false;
          // It did not load: the lead still open takes its keys back.
          if (!answer.ok && last.current === ask) setComing(undefined);
          return answer;
        },
        (loaded) => {
          if (last.current !== ask || loaded === null) return;
          setComing(undefined);
          setLead(loaded);
          setOpened((n) => n + 1);
          ask.onOpen?.();
        },
      );
    },
    [load],
  );

  const { entityId, opportunityId } = lead ?? {};
  // The last read of the open lead that was asked for: the answer of one before it is out of date.
  const latest = useRef(0);
  const passing = useRef(passedOn);
  useEffect(() => {
    passing.current = passedOn;
  });
  const readOpen = useCallback(
    (by: typeof loadLeadPage) => {
      if (entityId === undefined || opportunityId === undefined) return;
      const turn = (latest.current += 1);
      load(
        async () =>
          readOrPassedOn(
            await settle(() => by({ entityId, opportunityId })),
            passing.current?.has(opportunityId) === true,
          ),
        (loaded) => {
          if (turn !== latest.current) return;
          if (loaded === null) {
            const since = last.current?.opportunityId;
            if (since === undefined || since === opportunityId) passing.current?.onGone();
            return;
          }
          // Another lead opened meanwhile stays open: the next outcome must not land on this one.
          setLead((current) =>
            current?.opportunityId === loaded.opportunityId ? loaded : current,
          );
        },
      );
    },
    [load, entityId, opportunityId],
  );
  /** Reads the open lead again after a change. */
  const reread = useCallback(() => {
    readOpen(loadLeadPage);
  }, [readOpen]);
  /** Reads it again by itself, unless another is on its way. */
  const recheck = useCallback(() => {
    if (last.current?.waiting !== true) readOpen(recheckLeadPage);
  }, [readOpen]);

  /** Closes the open lead with none in its place: the last call of the queue is made. */
  const close = useCallback(() => {
    last.current = undefined;
    setComing(undefined);
    setLead(null);
  }, []);

  // The workspace takes the keyboard back once a lead is open, so the next key is the workspace's:
  // not from a caller who went on to look for another lead meanwhile, whose digits would be outcomes.
  useEffect(() => {
    if (opened > 0 && !isTypingTarget(document.activeElement)) headingRef.current?.focus();
  }, [opened]);

  return {
    lead,
    leaving: coming !== undefined && coming !== lead?.opportunityId,
    open,
    close,
    reread,
    recheck,
    headingRef,
    pending,
    failure,
  };
}
