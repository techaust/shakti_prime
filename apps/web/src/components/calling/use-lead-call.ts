'use client';

import { useCallback } from 'react';
import { callIsStopped, useCallPlan } from './call-plan';
import type { CallableLead } from './callable-lead';
import { useCallLogging, type SavedCall } from './use-call-logging';
import { useDialling } from './use-dialling';

/**
 * How Call calls the open lead: by the company's `line`, which rings the caller's own phone first;
 * by `hand`, for which it shows the number; or not at all (`none`: nobody to call, or a rule that
 * stops every call).
 */
export type CallWay = 'line' | 'hand' | 'none';

/**
 * The call of a page that shows one lead at a time (Calling, Converting and a lead's own page): the
 * rules it must meet, the one Call button's press, the call itself and its log. The page holds it,
 * so that a call outlives a change of tab and of lead; its header draws the button (`CallButton`)
 * and its body the rest (`CallArea`, `Outcomes`, `LastCallLine`).
 */
export function useLeadCall(
  lead: CallableLead | null,
  leaving: boolean,
  told: {
    onSaved: (call: SavedCall) => void;
    onHeld?: (call: { opportunityId: string }) => void;
    readAgain: () => void;
  },
) {
  const plan = useCallPlan(lead);
  const logging = useCallLogging(lead, leaving, { ...told, ahead: plan.ahead });
  const dialling = useDialling(lead, {
    saved: logging.saved,
    leaving,
    onCall: logging.onDialled,
    readAgain: told.readAgain,
  });

  const reachable =
    lead !== null && lead.canLog && lead.phoneLast4 !== null && !lead.consentWithdrawn;
  // A plan that did not load stops nothing here: the server checks every rule again.
  const stopped = plan.plan !== undefined && callIsStopped(plan.plan);
  const way: CallWay =
    !reachable || stopped ? 'none' : dialling.offered && dialling.ownPhoneSet ? 'line' : 'hand';
  /**
   * Until the rules were read, and whether there is a line, Call is there and waits: pressed sooner,
   * it would show a number to dial by hand where the line would have called.
   */
  const reading =
    reachable &&
    ((plan.plan === undefined && plan.failure === undefined) ||
      (!dialling.known && dialling.unread === undefined));

  const { place, live } = dialling;
  const { showNumber } = logging;
  const press = useCallback(() => {
    if (way === 'none' || reading || leaving || live) return;
    if (way === 'line') place();
    else showNumber();
  }, [way, reading, leaving, live, place, showNumber]);

  const { placing } = dialling;
  const { pick } = logging;
  /** While the line is being called there is no result yet, and none to be saved beside the call. */
  const pickNow = useCallback<typeof pick>(
    (outcome, meant) => {
      if (!placing) pick(outcome, meant);
    },
    [placing, pick],
  );

  return {
    lead,
    plan,
    dialling,
    logging: {
      ...logging,
      pick: pickNow,
      /** The calls on other leads with no result yet; one that was refused is named by itself. */
      left: dialling.left.filter(
        (one) => !logging.unsaved.some((call) => call.opportunityId === one.opportunityId),
      ),
    },
    way,
    press,
    /** Call was pressed and has no answer yet. */
    pressing: placing || logging.dial.pending,
    waits: reading || leaving || live,
  };
}

export type LeadCall = ReturnType<typeof useLeadCall>;
