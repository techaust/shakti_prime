'use client';

import type {
  DialledAsRead,
  DialOutcomeDto,
  DialReadinessDto,
  ProviderCallDto,
} from '@shakti/contracts';
import { useCallback, useEffect, useState } from 'react';
import { dialCall, dialReadiness, providerCallStatus } from '../../actions/dialling';
import { answerLost, settle } from '../screens/settle';
import { useQuery, useSentWith } from '../screens/use-command';
import type { CallableLead } from './callable-lead';

/** What the workspace keeps of a call placed from the screen, for the call's log. */
export interface DialledCall {
  opportunityId: string;
  providerCallId: string;
  /** When Dial was pressed: the call's start, as the provider call keeps it. */
  startedAt: string;
  /** Seconds on the line: the provider's once it reported them, else the bar's own count. */
  durationSeconds: number | undefined;
  ended: boolean;
}

export type Refusals = Extract<DialOutcomeDto, { kind: 'refused' }>['refusals'];

/** How long after a failed ask the bar asks again whether Call is offered. */
export const READY_RETRY_MS = 20_000;
/** How often the bar reads the call again while the provider reports it. */
const POLL_MS = 2_000;
/**
 * The bar stops reading a call this long after it was pressed, whatever its status: by then the
 * hourly sweep has closed a call whose end was never reported (`OPEN_CALL_HOURS`).
 */
const POLL_LIMIT_MS = 3 * 3_600_000;

export const ENDS: ReadonlySet<ProviderCallDto['status']> = new Set([
  'completed',
  'no_answer',
  'busy',
  'failed',
  'canceled',
]);

/** A call placed from the screen, with the name of the customer it was made to. */
export type LineCall = ProviderCallDto & { customerName: string };

/** The calls the bar holds until each is saved: every lead's last one, by the lead. */
export type HeldCalls = Readonly<Partial<Record<string, LineCall>>>;

/**
 * The calls of this visit without a result, by the lead. They outlive the page they were placed
 * on, so that the next screen that calls names them; each is asked about again there, since it may
 * have been saved, or be somebody else's by then.
 */
const withoutResult = new Map<string, LineCall>();

/** The calls held once `call` is placed: in place of its own lead's last, beside the others'. */
export function withPlaced(held: HeldCalls, call: LineCall): HeldCalls {
  return { ...held, [call.opportunityId]: call };
}

/**
 * The calls held once a call is read again. The answer counts only for a call the bar still holds:
 * one that comes late never takes the place of a call placed since.
 */
export function withReread(held: HeldCalls, call: ProviderCallDto): HeldCalls {
  const known = held[call.opportunityId];
  if (known?.id !== call.id) return held;
  return withPlaced(held, { ...call, customerName: known.customerName });
}

/** The calls on other leads than the open one whose result nobody has given yet. */
export function callsLeft(
  held: HeldCalls,
  opportunityId: string | undefined,
  saved: readonly string[],
): LineCall[] {
  return Object.values(held).filter(
    (call): call is LineCall =>
      call !== undefined && call.opportunityId !== opportunityId && !saved.includes(call.id),
  );
}

/** The open lead's call, unless its log is saved. */
export function shownCall(
  held: HeldCalls,
  opportunityId: string,
  saved: readonly string[],
): ProviderCallDto | undefined {
  const call = held[opportunityId];
  return call === undefined || saved.includes(call.id) ? undefined : call;
}

/** `m:ss` of a count of seconds. */
export function clock(seconds: number): string {
  const s = Math.max(0, Math.floor(seconds));
  return `${String(Math.floor(s / 60))}:${String(s % 60).padStart(2, '0')}`;
}

/**
 * How far the server's clock is ahead of this browser's, in milliseconds, read from a dial's
 * answer: the call's start is the moment the server took up the dial, at the start of the dial's
 * action, so it is set against `sentAt`, the browser's moment of sending the dial. The two differ
 * only by the trip there, a fraction of a second; the answer's arrival would also take in the
 * whole dial (the checks and the provider's connect), and the bar would count every call short by
 * it. A device clock set wrong (or the journeys' moved clocks) then never makes the bar's time
 * count from the wrong moment, nor stop reading a call that is still running.
 */
export function serverClockOffset(startedAt: string, sentAt: number): number {
  return Date.parse(startedAt) - sentAt;
}

/** Whether the bar still reads a call again, on the server's clock `now`. */
export function stillReading(call: ProviderCallDto, now: number): boolean {
  return now - Date.parse(call.startedAt) <= POLL_LIMIT_MS;
}

/**
 * Seconds the call has run, as the bar shows them: on the line since the answer, else since the
 * press. `now` is the server's clock (`Date.now()` plus `serverClockOffset`), which the call's
 * times are on.
 */
export function elapsedSeconds(call: ProviderCallDto, now: number): number {
  if (call.durationS !== null && ENDS.has(call.status)) return call.durationS;
  const from = call.answeredAt ?? call.startedAt;
  const until = call.endedAt === null ? now : Date.parse(call.endedAt);
  return Math.max(0, Math.round((until - Date.parse(from)) / 1000));
}

/**
 * A call placed from the screen (docs/03-roadmap-appendix/phase2.md §6.3, PRD TEL-01): the provider
 * rings the caller's own phone and then the customer's from the company's number. It says whether
 * that can be done for the open lead (`offered`: the runtime has a provider and the lead's company a
 * calling number; `turnedOff`: an Executive turned it off), places the call, and keeps every lead's
 * call until its log is saved. The page holds this hook, since its header has the Call button and
 * its body the call (`CallBar`), so a call outlives a change of tab and of lead. `onCall` hands the
 * open lead's call to the page's log of it, which takes its start and length; once that log is
 * saved the page names the call in `saved`, and the next call on the lead starts afresh.
 */
export function useDialling(
  lead: CallableLead | null,
  {
    saved,
    leaving,
    onCall,
    readAgain,
  }: {
    /** The provider calls whose log is saved: none of them is shown or handed over again. */
    saved: readonly string[];
    /** Another lead is on its way: Call waits, so it never rings the customer being left. */
    leaving: boolean;
    onCall: (call: DialledCall | undefined) => void;
    /** Reads the open lead again: its number is another one by now. */
    readAgain: () => void;
  },
) {
  const entityId = lead?.entityId;
  const opportunityId = lead?.opportunityId;
  const customerName = lead?.customerName ?? '';
  const phoneLast4 = lead?.phoneLast4 ?? undefined;
  const ready = useQuery<DialReadinessDto>();
  const sentWith = useSentWith();
  const dial = useQuery<DialOutcomeDto>(opportunityId);
  const [readiness, setReadiness] = useState<{ entityId: number; dto: DialReadinessDto }>();
  const [held, setHeld] = useState<HeldCalls>({});
  const [refusals, setRefusals] = useState<{ lead: string; reasons: Refusals }>();
  /** The number the last press of Call was for, as the page showed it then. */
  const [pressed, setPressed] = useState<DialledAsRead>();
  /** The lead whose call the provider is being asked for. */
  const [placing, setPlacing] = useState<string>();
  /** The leads with a call of an earlier page, until the server says whether it has its result. */
  const [unsure, setUnsure] = useState<readonly string[]>(() => [...withoutResult.keys()]);
  // The server's clock, which the call's times are on: the browser's plus the dial's offset.
  const [offset, setOffset] = useState(0);
  const [now, setNow] = useState(() => Date.now());

  // Whether Call dials is asked once a company. An ask that failed is made again after a pause, or
  // when another lead opens, never at once: offline it would go on without end.
  const { load: ask, failure: notAnswered } = ready;
  const [askAgain, setAskAgain] = useState(0);
  const askNow = useCallback(() => {
    setAskAgain((n) => n + 1);
  }, []);
  const known = readiness?.entityId === entityId;
  useEffect(() => {
    if (known || entityId === undefined) return;
    ask(
      () => dialReadiness({ entityId }),
      (dto) => {
        setReadiness({ entityId, dto });
      },
    );
  }, [entityId, opportunityId, known, ask, askAgain]);
  useEffect(() => {
    if (notAnswered === undefined) return;
    const timer = setTimeout(askNow, READY_RETRY_MS);
    return () => {
      clearTimeout(timer);
    };
  }, [notAnswered, askNow]);

  // What was placed on an earlier page of this visit and has no result yet.
  useEffect(() => {
    let here = true;
    for (const call of withoutResult.values()) {
      const { entityId: company, id, customerName: name, opportunityId: of } = call;
      void settle(() => providerCallStatus({ entityId: company, providerCallId: id })).then(
        (answer) => {
          setUnsure((leads) => leads.filter((one) => one !== of));
          if (answer.ok && answer.data.callId === null) {
            const waits = { ...answer.data, customerName: name };
            if (here) {
              setHeld((calls) => (calls[of] === undefined ? withPlaced(calls, waits) : calls));
            }
          } else if (answer.ok || !answerLost(answer)) withoutResult.delete(of);
        },
      );
    }
    return () => {
      here = false;
    };
  }, []);
  useEffect(() => {
    for (const call of Object.values(held)) {
      if (call === undefined) continue;
      if (!saved.includes(call.id)) withoutResult.set(call.opportunityId, call);
      else if (withoutResult.get(call.opportunityId)?.id === call.id) {
        withoutResult.delete(call.opportunityId);
      }
    }
  }, [held, saved]);

  // Another lead opened: its own call is shown, if it has one, since the call and the refusals
  // shown are only ever the open lead's.
  const shown = opportunityId === undefined ? undefined : shownCall(held, opportunityId, saved);
  const live = shown !== undefined && !ENDS.has(shown.status);

  // The provider's reports reach the call on the server; it is read again while it runs.
  useEffect(() => {
    if (shown === undefined || !live) return;
    if (!stillReading(shown, Date.now() + offset)) return;
    const timer = setTimeout(() => {
      void providerCallStatus({ entityId: shown.entityId, providerCallId: shown.id }).then(
        (result) => {
          if (result.ok) {
            const read = result.data;
            setHeld((calls) => withReread(calls, read));
          }
        },
        // No signal: the next change of the page reads it again, and its own time runs on.
        () => {
          setHeld((calls) => withReread(calls, { ...shown }));
        },
      );
    }, POLL_MS);
    const tick = setInterval(() => {
      setNow(Date.now() + offset);
    }, 1_000);
    return () => {
      clearTimeout(timer);
      clearInterval(tick);
    };
  }, [shown, live, offset]);

  useEffect(() => {
    if (shown === undefined) return;
    const ended = ENDS.has(shown.status);
    onCall({
      opportunityId: shown.opportunityId,
      providerCallId: shown.id,
      startedAt: shown.startedAt,
      durationSeconds:
        shown.durationS ?? (ended ? elapsedSeconds(shown, Date.now() + offset) : undefined),
      ended,
    });
  }, [shown, onCall, offset]);

  const ok = known ? readiness?.dto : undefined;
  const reachable = lead !== null && lead.phoneLast4 !== null && !lead.consentWithdrawn;
  const turnedOff = reachable && ok?.switchedOff === true;
  const offered = reachable && !turnedOff && ok?.available === true;

  // The digits the page shows: the lead's, or those of the answer that said they had changed,
  // until the lead is read again.
  const told =
    pressed?.phoneLast4 === phoneLast4 ? dial.failure?.asRead?.now.phoneLast4 : undefined;
  const numberShown = typeof told === 'string' ? told : phoneLast4;

  const place = useCallback(() => {
    if (entityId === undefined || opportunityId === undefined || numberShown === undefined) return;
    if (!offered || !ok.dialPhoneSet || live || leaving || dial.pending) return;
    setRefusals(undefined);
    // The dial leaves now: the server's start of the call is set against this moment.
    const sentAt = Date.now();
    const seen = { phoneLast4: numberShown };
    setPressed(seen);
    setPlacing(opportunityId);
    dial.load(
      async () => {
        const answer = await settle(() => dialCall({ entityId, opportunityId, seen }, sentWith()));
        setPlacing(undefined);
        if (!answer.ok && answer.asRead !== undefined) readAgain();
        return answer;
      },
      (outcome) => {
        if (outcome.kind === 'placed') {
          const ahead = serverClockOffset(outcome.call.startedAt, sentAt);
          setOffset(ahead);
          setNow(Date.now() + ahead);
          const call = { ...outcome.call, customerName };
          // Told at once: the page may have been left while the line was being called.
          withoutResult.set(opportunityId, call);
          setHeld((calls) => withPlaced(calls, call));
        } else {
          setRefusals({ lead: opportunityId, reasons: outcome.refusals });
        }
      },
    );
  }, [
    offered,
    ok,
    live,
    leaving,
    dial,
    entityId,
    opportunityId,
    customerName,
    numberShown,
    readAgain,
    sentWith,
  ]);

  return {
    /** Whether Call is offered has been answered for the lead's company. */
    known,
    offered,
    turnedOff,
    /** The caller's own phone, which rings first, is on their profile. */
    ownPhoneSet: ok?.dialPhoneSet === true,
    notice: ok?.notice,
    place,
    /** Its call is being placed, or looked up: there is no result to give yet. */
    placing: opportunityId !== undefined && [placing, ...unsure].includes(opportunityId),
    shown,
    left: callsLeft(held, opportunityId, saved),
    live,
    now,
    refusals: refusals !== undefined && refusals.lead === opportunityId ? refusals.reasons : [],
    failure: dial.failure,
    pressed,
    /** The last digits of the number that Call rings, for the page to show. */
    numberShown,
    /** Why nobody could say whether Call is offered, and how to ask again. */
    unread: notAnswered,
    askNow,
  };
}

export type Dialling = ReturnType<typeof useDialling>;
