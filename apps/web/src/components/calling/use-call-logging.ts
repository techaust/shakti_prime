'use client';

import type { CallOutcomeDto, LogCallResultDto } from '@shakti/contracts';
import { useCallback, useEffect, useRef, useState } from 'react';
import { dialNumber, logCall } from '../../actions/calling';
import { outcomeNeeds, type OutcomeNeed } from '../../screens/calling';
import type { OutcomeDetail } from './outcome-dialog';
import type { CallableLead } from './callable-lead';
import type { DialledCall } from './use-dialling';
import { useCommand, useQuery, type CommandFailure } from '../screens/use-command';
import { settle } from '../screens/settle';
import { heldWith, useHeld, type HeldAction } from '../screens/use-held';

/** The open lead's call as the call bar last gave it, and the calls whose log is saved. */
export interface PlacedCall {
  dialled: DialledCall | undefined;
  saved: readonly string[];
}

/**
 * After the log of `providerCallId` is saved, or held to be saved: that call is done with, and the
 * page neither shows it nor logs it again. A call placed since, or on another lead, stays as it is.
 */
export function afterSave({ dialled, saved }: PlacedCall, providerCallId: string): PlacedCall {
  return {
    dialled: dialled?.providerCallId === providerCallId ? undefined : dialled,
    saved: [...saved, providerCallId],
  };
}

/** The log was taken back or refused: the call waits for its outcome again. */
export function afterReturn({ dialled, saved }: PlacedCall, providerCallId: string): PlacedCall {
  return { dialled, saved: saved.filter((id) => id !== providerCallId) };
}

/** A lead a call was made to, as the lines about the last calls name it. */
interface CalledLead {
  entityId: number;
  opportunityId: string;
  accountId: string;
  customerName: string;
}

/** An outcome that saves on one press, as the page holds it for ten seconds. */
export interface HeldCall extends CalledLead {
  outcomeId: string;
  outcomeLabel: string;
  /** When the call began: the moment its number was shown; without it, the press itself. */
  startedAt?: string;
  /** How far the server's clock was ahead of this browser's at the press, in milliseconds. */
  ahead: number;
  providerCallId?: string;
  durationSeconds?: number;
}

/** A call that was saved, for the line that says what follows. */
export interface SavedCall extends CalledLead {
  result: LogCallResultDto;
}

/** A call whose save failed, and the lead it was made to. */
export interface UnsavedCall extends CalledLead {
  failure: CommandFailure;
  outcomeId: string;
  /** The held press that was refused: pressed again unchanged, it keeps its key. */
  press?: HeldAction<HeldCall>;
}

/** Call results with no answer yet, while the person signs out or changes the company. */
export interface OnTheWayOut {
  /** Whose calls they are of. */
  names: readonly string[];
  /** Goes all the same. */
  leave: () => void;
}

/** Which call a log saves: the one placed from the screen, or when the one dialled by hand began. */
type LoggedCall = Pick<HeldCall, 'startedAt' | 'providerCallId' | 'durationSeconds'>;

function loggedCall(placed: DialledCall | undefined, startedAt: string | undefined): LoggedCall {
  if (placed === undefined) return startedAt === undefined ? {} : { startedAt };
  const { providerCallId, durationSeconds } = placed;
  return { providerCallId, ...(durationSeconds === undefined ? {} : { durationSeconds }) };
}

/** When the person pressed, by the server's clock: a computer's own may be hours wrong. */
const pressedAtServer = ({ input, pressedAt }: HeldAction<HeldCall>): string =>
  new Date(pressedAt.getTime() + input.ahead).toISOString();

/** What `calls.log` takes of a held call: without a number shown, the call began at the press. */
export function heldInput(press: HeldAction<HeldCall>) {
  const { input } = press;
  const { entityId, opportunityId, outcomeId, startedAt, providerCallId, durationSeconds } = input;
  return {
    entityId,
    opportunityId,
    dispositionId: outcomeId,
    ...(providerCallId === undefined
      ? { startedAt: startedAt ?? pressedAtServer(press) }
      : { providerCallId, ...(durationSeconds === undefined ? {} : { durationSeconds }) }),
  };
}

/**
 * Logging a call on the open lead (`calls.log`), on every screen that calls: the number to dial, the
 * outcome picked and the save. An outcome that saves on one press is held for ten seconds with an
 * Undo (`useHeld`), since a saved call cannot be taken back; one that needs a detail asks for it in
 * a dialog, whose button is the consent. While another lead is on its way (`leaving`) nothing is
 * dialled or picked: the person has already turned to that one. A save that failed is kept for its
 * lead until a call on it is saved, so the screen can say so while another lead is open (`unsaved`).
 * A result an Executive took off the list since the lead was opened is refused: `readAgain` then
 * brings the new list, and nothing is saved until the person chooses from it.
 */
export function useCallLogging(
  lead: CallableLead | null,
  leaving: boolean,
  {
    onSaved,
    onHeld,
    readAgain,
    ahead,
  }: {
    /** A call is saved, on whichever lead: the screen reads the lead and its list again. */
    onSaved: (call: SavedCall) => void;
    /** An outcome is held: Calling opens the next lead at once. */
    onHeld?: (call: { opportunityId: string }) => void;
    /** Reads the open lead again, with the call results that are on the list now. */
    readAgain: () => void;
    /** How far the server's clock is ahead of this browser's, in milliseconds. */
    ahead: number;
  },
) {
  // The number Call showed, for which lead and when: that moment is the call's start, which
  // calling hours are checked on (DOM-6). It stands here without its number from the press of Call,
  // and goes when another lead opens: back on this one later, the next call would otherwise be
  // saved with the start of the last.
  const [given, setNumber] = useState<{
    opportunityId: string;
    e164?: string;
    dialledAt?: string;
  }>();
  const number = given?.opportunityId === lead?.opportunityId ? given : undefined;
  if (given !== number) setNumber(undefined);
  // The outcome waiting for its detail, and the lead it was picked on: asking for another lead
  // drops it, so it is saved on neither.
  const [asked, setPicked] = useState<{
    opportunityId: string;
    outcome: CallOutcomeDto;
    need: OutcomeNeed | 'called';
  }>();
  const picked = !leaving && asked?.opportunityId === lead?.opportunityId ? asked : undefined;
  if (asked !== picked) setPicked(undefined);
  // A call placed from the screen (T3): its log takes the provider call's start and length. The
  // page holds every lead's until it is saved, and gives the open lead's here.
  const [{ dialled, saved }, setPlaced] = useState<PlacedCall>({ dialled: undefined, saved: [] });
  const onDialled = useCallback((call: DialledCall | undefined) => {
    setPlaced((placed) => ({ ...placed, dialled: call }));
  }, []);
  const dial = useQuery<{ e164: string; dialledAt: string }>(lead?.opportunityId);
  // One form per lead: another lead's call is sent under a key of its own.
  const save = useCommand(logCall, lead?.opportunityId);
  const [failures, setFailures] = useState<readonly UnsavedCall[]>([]);
  /** The last call that was saved, until another is held or saved. */
  const [last, setLast] = useState<SavedCall>();
  /** When the calls taken back by Undo began: the outcome picked instead is of the same call. */
  const undone = useRef(new Map<string, string>());
  /** The lead whose outcome was just taken back, until it is left again: its next one is meant. */
  const takenBack = useRef<string>(undefined);
  const [wayOut, setWayOut] = useState<OnTheWayOut>();
  /** The line of the last calls stands, which asks before the page is left. */
  const canAsk = useRef(false);
  const openId = lead?.opportunityId;
  useEffect(
    () => () => {
      if (takenBack.current === openId) takenBack.current = undefined;
    },
    [openId],
  );

  /** Lets go of a lead's failed save: a call on it is saved, or the caller has read of it. */
  const settled = useCallback((opportunityId: string) => {
    setFailures((all) => all.filter((call) => call.opportunityId !== opportunityId));
  }, []);
  const failed = useCallback(
    (call: UnsavedCall) => {
      setFailures((all) => [...all.filter((c) => c.opportunityId !== call.opportunityId), call]);
      if (call.failure.error !== 'disposition_not_offered' || call.opportunityId !== openId) return;
      // The dialog asks for the detail of a result that is no longer there.
      setPicked(undefined);
      readAgain();
    },
    [openId, readAgain],
  );

  const hold = useHeld<HeldCall, LogCallResultDto>({
    send: (press) => logCall(heldInput(press), heldWith(press)),
    onSent: ({ input }, result) => {
      const { entityId, opportunityId, accountId, customerName } = input;
      settled(opportunityId);
      const done = { entityId, opportunityId, accountId, customerName, result };
      setLast(done);
      onSaved(done);
    },
    onRefused: (press, failure) => {
      const { entityId, opportunityId, accountId, customerName, outcomeId, providerCallId } =
        press.input;
      if (providerCallId !== undefined) {
        setPlaced((placed) => afterReturn(placed, providerCallId));
      }
      failed({ entityId, opportunityId, accountId, customerName, outcomeId, failure, press });
    },
    onLeaving: (presses, leave) => {
      // Its question could not be fetched: nothing stands in the way out.
      if (canAsk.current) setWayOut({ names: presses.map((p) => p.input.customerName), leave });
      else leave();
    },
  });
  const { hold: holdCall, undo: undoHeld, held, sending } = hold;
  // The open lead's outcome is on its way: no second one is picked beside it.
  const onItsWay =
    held?.input.opportunityId === lead?.opportunityId ||
    sending.some((press) => press.input.opportunityId === lead?.opportunityId);

  const showNumber = useCallback(() => {
    if (lead === null || leaving) return;
    const { entityId, opportunityId } = lead;
    const shown = (n: { opportunityId: string } | undefined) => n?.opportunityId === opportunityId;
    setNumber((now) => (shown(now) ? now : { opportunityId }));
    dial.load(
      async () => {
        const answer = await settle(() => dialNumber({ entityId, opportunityId }));
        // Refused or lost: nothing was shown, so nobody was called from here.
        if (!answer.ok) {
          setNumber((now) => (shown(now) && now?.e164 === undefined ? undefined : now));
        }
        return answer;
      },
      (n) => {
        setNumber({ opportunityId, e164: n.e164, dialledAt: n.dialledAt });
      },
    );
  }, [dial, lead, leaving]);

  /** The next call on the lead starts when Call is pressed again. */
  const numberUsed = useCallback((opportunityId: string) => {
    undone.current.delete(opportunityId);
    setNumber((current) => (current?.opportunityId === opportunityId ? undefined : current));
  }, []);

  const saveCall = useCallback(
    (outcome: CallOutcomeDto, detail: OutcomeDetail) => {
      if (lead === null) return;
      const { entityId, opportunityId, accountId, customerName } = lead;
      // The dialled call this log saves: only the open lead's. Another lead's stays for its own
      // log (T3 re-check 12).
      const linked = dialled?.opportunityId === opportunityId ? dialled : undefined;
      const startedAt = number?.dialledAt ?? undone.current.get(opportunityId);
      save.run(
        {
          entityId,
          opportunityId,
          dispositionId: outcome.id,
          ...loggedCall(linked, startedAt),
          ...detail,
        },
        (result) => {
          setPicked(undefined);
          numberUsed(opportunityId);
          if (linked !== undefined) {
            setPlaced((placed) => afterSave(placed, linked.providerCallId));
          }
          settled(opportunityId);
          const done = { entityId, opportunityId, accountId, customerName, result };
          setLast(done);
          onSaved(done);
        },
        {
          onFailed: (failure) => {
            failed({
              entityId,
              opportunityId,
              accountId,
              customerName,
              outcomeId: outcome.id,
              failure,
            });
          },
        },
      );
    },
    [lead, save, onSaved, number, dialled, settled, failed, numberUsed],
  );

  /**
   * Takes an outcome of the open lead's call. One belongs to a customer somebody was called about:
   * where nobody was called from here since the lead opened, the person is asked first whether they
   * mean it (`meant`), so a second press that lands on the next lead saves nothing.
   */
  const pick = useCallback(
    (outcome: CallOutcomeDto, meant = false) => {
      if (lead === null || leaving || !lead.canLog || lead.consentWithdrawn) return;
      if (save.pending || onItsWay) return;
      const { entityId, opportunityId, accountId, customerName } = lead;
      const linked = dialled?.opportunityId === opportunityId ? dialled : undefined;
      const refused = failures.find((call) => call.opportunityId === opportunityId)?.press;
      const called =
        meant || (linked ?? number ?? refused) !== undefined || takenBack.current === opportunityId;
      const need = outcomeNeeds(outcome.nextAction, lead.state) ?? (called ? undefined : 'called');
      if (need !== undefined) {
        setPicked({ opportunityId, outcome, need });
        return;
      }
      setPicked(undefined);
      const startedAt = number?.dialledAt ?? undone.current.get(opportunityId);
      const again = refused?.input.outcomeId === outcome.id ? refused : undefined;
      const input = again?.input ?? {
        entityId,
        opportunityId,
        accountId,
        customerName,
        outcomeId: outcome.id,
        outcomeLabel: outcome.label,
        ahead,
        ...loggedCall(linked, startedAt),
      };
      setLast(undefined);
      settled(opportunityId);
      holdCall(input, again);
      const { providerCallId } = input;
      if (providerCallId !== undefined) {
        setPlaced((placed) => afterSave(placed, providerCallId));
      }
      numberUsed(opportunityId);
      onHeld?.({ opportunityId });
    },
    [
      lead,
      leaving,
      save.pending,
      onItsWay,
      dialled,
      failures,
      number,
      ahead,
      settled,
      holdCall,
      numberUsed,
      onHeld,
    ],
  );

  /** Takes the held outcome back, with nothing recorded; answers the lead it was on. */
  const undo = useCallback((): CalledLead | undefined => {
    const press = undoHeld();
    if (press === null) return undefined;
    const { providerCallId, opportunityId, startedAt } = press.input;
    takenBack.current = opportunityId;
    if (providerCallId === undefined) {
      undone.current.set(opportunityId, startedAt ?? pressedAtServer(press));
    } else {
      setPlaced((placed) => afterReturn(placed, providerCallId));
    }
    return press.input;
  }, [undoHeld]);

  /** Told by the line of the last calls while it stands. */
  const asks = useCallback((stands: boolean) => {
    canAsk.current = stands;
  }, []);
  const stay = useCallback(() => {
    setWayOut(undefined);
  }, []);

  const failure = failures.find((call) => call.opportunityId === lead?.opportunityId);
  return {
    shown: number?.e164,
    showNumber,
    dial,
    picked,
    setPicked,
    pick,
    saveCall,
    saving: save.pending,
    onItsWay,
    held,
    sending,
    endsAt: hold.endsAt,
    pauseProps: hold.pauseProps,
    undo,
    last,
    /** Why the open lead's last save failed, and which outcome it was. */
    failure: failure?.failure,
    failedOutcomeId: failure?.outcomeId,
    /** The calls not saved on other leads. */
    unsaved: failures.filter((call) => call.opportunityId !== lead?.opportunityId),
    settled,
    /** The page sends the last result before a sign-out or a change of company. */
    leavingAfter: hold.leaving,
    wayOut,
    stay,
    asks,
    onDialled,
    saved,
    leaving,
  };
}

export type CallLogging = ReturnType<typeof useCallLogging>;
