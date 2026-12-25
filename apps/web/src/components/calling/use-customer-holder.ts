'use client';

import { useEffect, useRef, useState } from 'react';
import { customerHolder } from '../../actions/leads-page';
import { answerLost, settle } from '../screens/settle';
import { handsOn } from './passed-on';
import type { SavedCall } from './use-call-logging';

/** The waits before each ask for the colleague's name: the handover is made after the save. */
const ASK_AFTER_MS = [500, 1_000, 2_000, 4_000, 8_000, 15_000] as const;

/**
 * The colleague who looks after the customer of a lead that was just qualified, once they do;
 * nobody while the lead stays with the person. `onPassedOn` runs as the name comes in.
 */
export function useCustomerHolder(
  last: SavedCall | undefined,
  onPassedOn: ((call: SavedCall) => void) | undefined,
): string | undefined {
  const [found, setFound] = useState<{ callId: string; name: string }>();
  const told = useRef(onPassedOn);
  useEffect(() => {
    told.current = onPassedOn;
  });
  useEffect(() => {
    if (last === undefined || !handsOn(last)) return undefined;
    const { entityId, accountId } = last;
    let timer: number | undefined;
    let here = true;
    const ask = (turn: number) => {
      const wait = ASK_AFTER_MS[turn];
      if (wait === undefined) return;
      timer = window.setTimeout(() => {
        void settle(() => customerHolder({ entityId, accountId })).then((answer) => {
          if (!here) return;
          if (answer.ok && answer.data.name !== null) {
            setFound({ callId: last.result.call.id, name: answer.data.name });
            told.current?.(last);
          } else if (answer.ok || answerLost(answer)) ask(turn + 1);
        });
      }, wait);
    };
    ask(0);
    return () => {
      here = false;
      window.clearTimeout(timer);
    };
  }, [last]);
  return found !== undefined && found.callId === last?.result.call.id ? found.name : undefined;
}
