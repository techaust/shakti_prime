'use client';

import type { LogCallResultDto } from '@shakti/contracts';
import { Button } from '@shakti/ui';
import { HeldNotice } from '@shakti/ui/held-notice';
import { NoticeBand } from '@shakti/ui/notice-band';
import { useTranslations } from 'next-intl';
import { useEffect } from 'react';
import { HOLD_MS } from '../screens/held-action';
import { LeaveQuestion } from '../screens/leave-question';
import { useNearTime } from './near-time';
import { neverAnswered } from './signal';
import type { SavedCall } from './use-call-logging';
import { useCustomerHolder } from './use-customer-holder';
import type { LeadCall } from './use-lead-call';

/** What a saved call did, in words; `holder` has the customer of a lead that was handed on. */
function useSavedWords(): (result: LogCallResultDto, holder: string | undefined) => string {
  const t = useTranslations('calling.logged');
  const near = useNearTime();
  return (result, holder) => {
    const when = result.nextCall === null ? undefined : near(result.nextCall.dueAt);
    if (result.attemptsUsedUp && when !== undefined) return t('usedUp', { when });
    switch (result.nextAction) {
      case 'callback':
        return when === undefined ? t('saved') : t('callback', { when });
      case 'retry':
        return when === undefined ? t('saved') : t('nextTry', { when });
      case 'qualified':
        return holder === undefined ? t('qualified') : t('handedOn', { person: holder });
      case 'not_interested':
      case 'wrong_number':
        return t('lost');
      case 'nurture':
        return t('nurture');
    }
  };
}

/**
 * The line about the last calls, at the top of the page: an outcome that goes in ten seconds, with
 * Undo; the call that is being saved; the last one saved and what follows; and each call on a lead
 * that is not open which was not saved, or was left with no result, by its customer's name, with the
 * way back to it. It also asks before a sign-out or a change of company leaves behind a result that
 * has no answer yet.
 */
export function LastCallLine({
  logging,
  onUndone,
  onOpen,
  onPassedOn,
}: {
  logging: LeadCall['logging'];
  /** The outcome was taken back: the page opens its lead again, with nothing recorded. */
  onUndone: (lead: { entityId: number; opportunityId: string }) => void;
  onOpen: (lead: { entityId: number; opportunityId: string }) => void;
  /** The lead of the last call is a colleague's by now: a page that still shows it reads it again. */
  onPassedOn?: (call: SavedCall) => void;
}) {
  const t = useTranslations('calling.lastCall');
  const unsaved = useTranslations('calling.unsaved');
  const common = useTranslations('common');
  const words = useSavedWords();
  const leaving = useTranslations('calling.leaving');
  const { held, sending, last, asks, wayOut, stay } = logging;
  useEffect(() => {
    asks(true);
    return () => {
      asks(false);
    };
  }, [asks]);
  const holder = useCustomerHolder(last, onPassedOn);
  const press = held?.input;
  const onWay = sending.at(-1)?.input;
  // With nothing to say it stays on the page, for a screen reader, and takes no room.
  const quiet =
    logging.unsaved.length + logging.left.length === 0 &&
    press === undefined &&
    onWay === undefined &&
    last === undefined;
  return (
    <div className={quiet ? 'absolute' : 'flex flex-col gap-2'}>
      {logging.unsaved.map((call) => (
        <NoticeBand
          key={call.opportunityId}
          tone="failed"
          title={unsaved(neverAnswered(call.failure) ? 'unsure' : 'refused', {
            name: call.customerName,
          })}
          detail={unsaved(neverAnswered(call.failure) ? 'unsureDetail' : 'refusedDetail')}
          action={
            <div className="flex flex-wrap gap-2">
              <Button
                variant="secondary"
                onClick={() => {
                  onOpen(call);
                }}
              >
                {unsaved('open')}
              </Button>
              <Button
                variant="ghost"
                onClick={() => {
                  logging.settled(call.opportunityId);
                }}
              >
                {common('close')}
              </Button>
            </div>
          }
        />
      ))}
      {logging.left.map((call) => (
        <div key={call.id} role="status">
          <NoticeBand
            tone="plain"
            title={t('left', { name: call.customerName })}
            detail={t('leftDetail')}
            action={
              <Button
                variant="secondary"
                onClick={() => {
                  onOpen(call);
                }}
              >
                {unsaved('open')}
              </Button>
            }
          />
        </div>
      ))}
      {/* One notice from press to press, so that its clock stands still under a resting pointer. */}
      <HeldNotice
        held={held}
        endsAt={logging.endsAt}
        seconds={HOLD_MS / 1000}
        pauseProps={logging.pauseProps}
        text={(seconds) =>
          press === undefined
            ? ''
            : t('held', { name: press.customerName, outcome: press.outcomeLabel, seconds })
        }
        hint={t('hint')}
        undoLabel={t('undo')}
        onUndo={() => {
          const lead = logging.undo();
          if (lead !== undefined) onUndone(lead);
        }}
      />
      {press === undefined && onWay !== undefined ? (
        <div role="status">
          <NoticeBand
            tone="plain"
            title={
              logging.leavingAfter ? leaving('waiting') : t('sending', { name: onWay.customerName })
            }
          />
        </div>
      ) : null}
      {press === undefined && onWay === undefined && last !== undefined ? (
        <NoticeBand tone="done" title={last.customerName} detail={words(last.result, holder)} />
      ) : null}
      {wayOut === undefined ? null : (
        <LeaveQuestion
          words={{
            title: leaving('title'),
            body: leaving('body', { count: wayOut.names.length, name: wayOut.names[0] ?? '' }),
          }}
          onStay={stay}
          onLeave={() => {
            stay();
            wayOut.leave();
          }}
        />
      )}
    </div>
  );
}
