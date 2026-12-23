'use client';

import type { CallLeadDto, DispositionDto } from '@shakti/contracts';
import { toast } from '@shakti/ui';
import { useTranslations } from 'next-intl';
import { useCallback, useState } from 'react';
import { dialNumber, logCall } from '../../actions/calling';
import { outcomeNeeds, type OutcomeNeed } from '../../screens/calling';
import type { DialledCall } from '../calling/call-bar';
import { savedMessage } from '../calling/calling-parts';
import type { OutcomeDetail } from '../calling/outcome-dialog';
import { useCommand, useQuery } from '../screens/use-command';

/** The open lead's call as the call bar last gave it, and the calls whose log is saved. */
export interface PlacedCall {
  dialled: DialledCall | undefined;
  saved: readonly string[];
}

/**
 * After the log of `providerCallId` is saved: that call is done with, and the call bar neither
 * shows it nor gives it again. A call placed since, or on another lead, stays as it is.
 */
export function afterSave({ dialled, saved }: PlacedCall, providerCallId: string): PlacedCall {
  return {
    dialled: dialled?.providerCallId === providerCallId ? undefined : dialled,
    saved: [...saved, providerCallId],
  };
}

/**
 * Logging a call on the open lead, as the Cold Caller workspace does it (`calls.log`): the number
 * to dial, the outcome picked (with the detail it needs, asked for in a dialog) and the save.
 * `onSaved` runs once a call is saved, so the screen can read the lead and the board again. While
 * another lead is on its way (`leaving`) nothing is dialled or picked: the person has already
 * turned to that one, and a saved call cannot be taken back.
 */
export function useCallLogging(lead: CallLeadDto | null, leaving: boolean, onSaved: () => void) {
  const t = useTranslations('calling');
  // The number Dial showed, for which lead and when: that moment is the call's start, which
  // calling hours are checked on (DOM-6), as on the Cold Caller workspace.
  const [number, setNumber] = useState<{
    opportunityId: string;
    e164: string;
    dialledAt: string;
  }>();
  // The outcome waiting for its detail, and the lead it was picked on: asking for another lead
  // drops it, so it is saved on neither.
  const [asked, setPicked] = useState<{
    opportunityId: string;
    outcome: DispositionDto;
    need: OutcomeNeed;
  }>();
  const picked = !leaving && asked?.opportunityId === lead?.opportunityId ? asked : undefined;
  if (asked !== picked) setPicked(undefined);
  // A call placed from the screen (T3): its log takes the provider call's start and length. The
  // call bar holds every lead's until it is saved, and gives the open lead's here.
  const [{ dialled, saved }, setPlaced] = useState<PlacedCall>({ dialled: undefined, saved: [] });
  const onDialled = useCallback((call: DialledCall | undefined) => {
    setPlaced((placed) => ({ ...placed, dialled: call }));
  }, []);
  const dial = useQuery<{ e164: string; dialledAt: string }>();
  // One form per lead: another lead's call is sent under a key of its own.
  const save = useCommand(logCall, lead?.opportunityId);

  const showNumber = useCallback(() => {
    if (lead === null || leaving) return;
    dial.load(
      () => dialNumber({ entityId: lead.entityId, opportunityId: lead.opportunityId }),
      (n) => {
        setNumber({
          opportunityId: lead.opportunityId,
          e164: n.e164,
          dialledAt: n.dialledAt,
        });
      },
    );
  }, [dial, lead, leaving]);

  const saveCall = useCallback(
    (outcome: DispositionDto, detail: OutcomeDetail | Record<string, never> = {}) => {
      if (lead === null) return;
      // The dialled call this log saves: only the open lead's. Another lead's stays for its own
      // log (T3 re-check 12).
      const linked = dialled?.opportunityId === lead.opportunityId ? dialled : undefined;
      save.run(
        {
          entityId: lead.entityId,
          opportunityId: lead.opportunityId,
          dispositionId: outcome.id,
          ...(linked !== undefined
            ? {
                providerCallId: linked.providerCallId,
                ...(linked.durationSeconds === undefined
                  ? {}
                  : { durationSeconds: linked.durationSeconds }),
              }
            : number?.opportunityId === lead.opportunityId
              ? { startedAt: number.dialledAt }
              : {}),
          ...detail,
        },
        (result) => {
          setPicked(undefined);
          // The next call on the lead starts when Dial is pressed again.
          setNumber((current) =>
            current?.opportunityId === lead.opportunityId ? undefined : current,
          );
          if (linked !== undefined) {
            setPlaced((placed) => afterSave(placed, linked.providerCallId));
          }
          toast.success(savedMessage(t, result));
          onSaved();
        },
      );
    },
    [lead, save, t, onSaved, number, dialled],
  );

  const pick = useCallback(
    (outcome: DispositionDto) => {
      if (lead === null || leaving || !lead.canLog || lead.consentWithdrawn || save.pending) return;
      const need = outcomeNeeds(outcome.nextAction, lead.state);
      if (need === undefined) saveCall(outcome);
      else setPicked({ opportunityId: lead.opportunityId, outcome, need });
    },
    [lead, leaving, save, saveCall],
  );

  return {
    shown: number?.opportunityId === lead?.opportunityId ? number?.e164 : undefined,
    showNumber,
    dial,
    picked,
    setPicked,
    pick,
    saveCall,
    save,
    onDialled,
    saved,
    leaving,
  };
}
