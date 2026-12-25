'use client';

import type {
  CallLeadDto,
  DialOutcomeDto,
  DialReadinessDto,
  ProviderCallDto,
} from '@shakti/contracts';
import { Button, StatusBadge, type StatusTone } from '@shakti/ui';
import { useTranslations } from 'next-intl';
import Link from 'next/link';
import { useCallback, useEffect, useState } from 'react';
import { dialCall, dialReadiness, providerCallStatus } from '../../actions/dialling';
import { isTypingTarget } from '../../screens/calling';
import { FailureMessage } from '../screens/failure';
import { settle } from '../screens/settle';
import { sentNow } from '../screens/this-page';
import { useQuery } from '../screens/use-command';
import { Key } from './calling-parts';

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

type Refusals = Extract<DialOutcomeDto, { kind: 'refused' }>['refusals'];

/** How long after a failed ask the bar asks again whether Call is offered. */
export const READY_RETRY_MS = 20_000;
/** How often the bar reads the call again while the provider reports it. */
const POLL_MS = 2_000;
/**
 * The bar stops reading a call this long after it was pressed, whatever its status: by then the
 * hourly sweep has closed a call whose end was never reported (`OPEN_CALL_HOURS`).
 */
const POLL_LIMIT_MS = 3 * 3_600_000;

const ENDS: ReadonlySet<ProviderCallDto['status']> = new Set([
  'completed',
  'no_answer',
  'busy',
  'failed',
  'canceled',
]);

const TONE: Record<ProviderCallDto['status'], StatusTone> = {
  dialling: 'info',
  ringing: 'info',
  in_progress: 'success',
  completed: 'neutral',
  no_answer: 'warning',
  busy: 'warning',
  failed: 'danger',
  canceled: 'warning',
};

/** The calls the bar holds until each is saved: every lead's last one, by the lead. */
export type HeldCalls = Readonly<Partial<Record<string, ProviderCallDto>>>;

/** The calls held once `call` is placed: in place of its own lead's last, beside the others'. */
export function withPlaced(held: HeldCalls, call: ProviderCallDto): HeldCalls {
  return { ...held, [call.opportunityId]: call };
}

/**
 * The calls held once a call is read again. The answer counts only for a call the bar still holds:
 * one that comes late never takes the place of a call placed since.
 */
export function withReread(held: HeldCalls, call: ProviderCallDto): HeldCalls {
  return held[call.opportunityId]?.id === call.id ? withPlaced(held, call) : held;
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
 * In the bar's place where an Executive turned calling from the screen off. How to dial by hand is
 * said only where the call's plan allows the call: a rule that stops a call stops one by hand too.
 */
export function CallingOff({ allowed }: { allowed: boolean }) {
  const t = useTranslations('calling.bar');
  return (
    <p className="border-border border-t pt-3 text-sm" data-testid="call-bar-off">
      {t('turnedOff')}
      {allowed ? ` ${t('dialByHand')}` : null}
    </p>
  );
}

/**
 * The call bar (docs/03-roadmap-appendix/phase2.md §6.3, PRD TEL-01): Call from screen, with `C`
 * where the workspace gives the key, which has the provider ring the caller's own phone and then
 * the customer's from the company's number; then the call as the provider reports it (ringing, on
 * the line, ended) with its time. It is offered only where the runtime has a provider and the
 * lead's company has a calling number, and asks the caller to add their own phone first; the
 * manual flow beside it stays for every other case, and a company whose calling from the screen an
 * Executive turned off says so in the bar's place (`CallingOff`). A refused dial lists every rule
 * it broke. The bar holds each lead's call until it is saved, and `onCall` hands the open lead's to
 * the workspace, whose log of it takes the provider call's start and length. Once that log is saved
 * the workspace names the call in `saved`, so the next call on the lead starts from Call again.
 */
export function CallBar({
  lead,
  allowed,
  dialKey = false,
  saved,
  leaving,
  onCall,
}: {
  lead: CallLeadDto;
  /** The call's plan was read, and every calling rule is met. */
  allowed: boolean;
  /** Whether `C` dials (the Cold Caller workspace; Converting keeps `C` for a callback). */
  dialKey?: boolean | undefined;
  /** The provider calls whose log is saved: none of them is shown or handed over again. */
  saved: readonly string[];
  /** Another lead is on its way: Call waits, so it never rings the customer being left. */
  leaving: boolean;
  onCall: (call: DialledCall | undefined) => void;
}) {
  const t = useTranslations('calling.bar');
  const refusalT = useTranslations('calling.plan.refusal');
  const keys = useTranslations('calling.keys');
  const ready = useQuery<DialReadinessDto>();
  const dial = useQuery<DialOutcomeDto>(lead.opportunityId);
  const [readiness, setReadiness] = useState<{ entityId: number; dto: DialReadinessDto }>();
  const [held, setHeld] = useState<HeldCalls>({});
  const [refusals, setRefusals] = useState<{ lead: string; reasons: Refusals }>();
  // The server's clock, which the call's times are on: the browser's plus the dial's offset.
  const [offset, setOffset] = useState(0);
  const [now, setNow] = useState(() => Date.now());

  const { entityId, opportunityId } = lead;
  // Whether Call is offered is asked once a company. An ask that failed is made again after a pause,
  // or when another lead opens, never at once: offline it would go on without end.
  const { load: ask, failure: notAnswered } = ready;
  const [askAgain, setAskAgain] = useState(0);
  const known = readiness?.entityId === entityId;
  useEffect(() => {
    if (known) return;
    ask(
      () => dialReadiness({ entityId }),
      (dto) => {
        setReadiness({ entityId, dto });
      },
    );
  }, [entityId, opportunityId, known, ask, askAgain]);
  useEffect(() => {
    if (notAnswered === undefined) return;
    const timer = setTimeout(() => {
      setAskAgain((n) => n + 1);
    }, READY_RETRY_MS);
    return () => {
      clearTimeout(timer);
    };
  }, [notAnswered]);

  // Another lead opened: the bar shows that lead's own call, if it holds one, since the call and
  // the refusals shown are only ever the open lead's.
  const shown = shownCall(held, opportunityId, saved);
  const live = shown !== undefined && !ENDS.has(shown.status);

  // The provider's reports reach the call on the server; the bar reads it again while it runs.
  useEffect(() => {
    if (shown === undefined || !live) return;
    if (!stillReading(shown, Date.now() + offset)) return;
    const timer = setTimeout(() => {
      void settle(() =>
        providerCallStatus({ entityId: shown.entityId, providerCallId: shown.id }),
      ).then(
        (result) => {
          if (result.ok) {
            const read = result.data;
            setHeld((calls) => withReread(calls, read));
          }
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

  const ok = readiness?.entityId === entityId ? readiness.dto : undefined;
  const offered =
    ok !== undefined && ok.available && lead.phoneLast4 !== null && !lead.consentWithdrawn;

  const press = useCallback(() => {
    if (!offered || !ok.dialPhoneSet || live || leaving || dial.pending) return;
    setRefusals(undefined);
    // The dial leaves now: the server's start of the call is set against this moment.
    const sentAt = Date.now();
    dial.load(
      () => dialCall({ entityId, opportunityId }, sentNow()),
      (outcome) => {
        if (outcome.kind === 'placed') {
          const ahead = serverClockOffset(outcome.call.startedAt, sentAt);
          setOffset(ahead);
          setNow(Date.now() + ahead);
          setHeld((calls) => withPlaced(calls, outcome.call));
        } else {
          setRefusals({ lead: opportunityId, reasons: outcome.refusals });
        }
      },
    );
  }, [offered, ok, live, leaving, dial, entityId, opportunityId]);

  useEffect(() => {
    if (!dialKey) return;
    function onKey(event: KeyboardEvent) {
      if (event.defaultPrevented || isTypingTarget(event.target)) return;
      if (event.ctrlKey || event.metaKey || event.altKey) return;
      if (event.key !== 'c' && event.key !== 'C') return;
      if (document.querySelector('[role="dialog"]') !== null) return;
      event.preventDefault();
      press();
    }
    window.addEventListener('keydown', onKey);
    return () => {
      window.removeEventListener('keydown', onKey);
    };
  }, [dialKey, press]);

  if (ok?.switchedOff === true && lead.phoneLast4 !== null && !lead.consentWithdrawn) {
    return <CallingOff allowed={allowed} />;
  }
  if (!offered) return null;
  const refused: Refusals | [] = refusals?.lead === opportunityId ? refusals.reasons : [];

  return (
    <section
      aria-labelledby={`call-bar-${opportunityId}`}
      className="border-border flex min-w-0 flex-col gap-2 border-t pt-3"
      data-testid="call-bar"
    >
      <h3 id={`call-bar-${opportunityId}`} className="font-semibold">
        {t('title')}
      </h3>
      <p className="text-sm">
        <span className="font-medium">{t('noticeFirst')}</span>{' '}
        <q lang={lead.language === 'en' ? 'en' : 'hi-Latn'}>
          {lead.language === 'en' ? ok.notice.en : ok.notice.hinglish}
        </q>
      </p>
      {ok.dialPhoneSet ? (
        <div className="flex flex-wrap items-center gap-3">
          <Button size="sm" pending={dial.pending} disabled={live || leaving} onClick={press}>
            {t('dial')}
            {dialKey ? <Key>{keys('callFromScreen')}</Key> : null}
          </Button>
          {shown === undefined ? (
            <span className="text-text-muted text-sm">{t('howItWorks')}</span>
          ) : (
            <span className="flex items-center gap-2 text-sm" role="status" aria-live="polite">
              <StatusBadge tone={TONE[shown.status]}>{t(`status.${shown.status}`)}</StatusBadge>
              <span className="tabular-nums" aria-label={t('timeLabel')}>
                {clock(elapsedSeconds(shown, now))}
              </span>
            </span>
          )}
        </div>
      ) : (
        <p className="text-sm">
          {t('noOwnPhone')}{' '}
          <Link href="/settings/profile#dial-phone" className="text-accent-text underline">
            {t('addOwnPhone')}
          </Link>
        </p>
      )}
      {shown !== undefined && ENDS.has(shown.status) ? (
        <p className="text-text-muted text-sm">{t('logNow')}</p>
      ) : null}
      {refused.length === 0 ? null : (
        <div className="flex flex-col gap-1 text-sm" role="alert">
          <p>{t('refused')}</p>
          <ul className="flex list-disc flex-col gap-1 pl-5">
            {refused.map((reason) => (
              <li key={reason}>{refusalT(reason)}</li>
            ))}
          </ul>
        </div>
      )}
      <FailureMessage failure={dial.failure ?? ready.failure} />
    </section>
  );
}
