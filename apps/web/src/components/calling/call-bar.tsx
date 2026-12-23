'use client';

import type { ProviderCallDto } from '@shakti/contracts';
import { Button, StatusBadge, type StatusTone } from '@shakti/ui';
import { CallingIcon, DoneIcon } from '@shakti/ui/icons';
import { NoticeBand } from '@shakti/ui/notice-band';
import { useTranslations } from 'next-intl';
import Link from 'next/link';
import { formatPhone } from '../../screens/format';
import { Key } from './key';
import { PartFailure } from './signal';
import { clock, elapsedSeconds, ENDS } from './use-dialling';
import type { LeadCall } from './use-lead-call';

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

/**
 * Call, for the page's header (docs/03-roadmap-appendix/phase2.md §6.3): one button, and `D`, on
 * every screen that calls. It rings the caller's own phone where the company has a line, and shows
 * the number where it has none. Not drawn where no call may be made.
 */
export function CallButton({
  call,
  main = false,
  keys,
}: {
  call: LeadCall;
  /** It is the page's one main button. */
  main?: boolean;
  /** The keys are on, so `D` is shown beside the word. */
  keys: boolean;
}) {
  const t = useTranslations('calling');
  if (call.way === 'none') return null;
  return (
    <Button
      variant={main ? 'primary' : 'secondary'}
      pending={call.pressing}
      disabled={call.waits}
      aria-keyshortcuts={keys ? 'D' : undefined}
      onClick={call.press}
    >
      <CallingIcon aria-hidden />
      {t('bar.dial')}
      {keys ? <Key>{t('keys.dial')}</Key> : null}
    </Button>
  );
}

/** Whether the customer may be called now: one line when they may, every rule in full when not. */
function MayCall({ call }: { call: LeadCall }) {
  const t = useTranslations('calling.plan');
  const { lead, plan, dialling, way } = call;
  if (lead === null) return null;
  if (lead.consentWithdrawn) {
    return <NoticeBand tone="failed" title={t('doNotCall')} detail={t('doNotCallDetail')} />;
  }
  if (lead.phoneLast4 === null) {
    return <NoticeBand tone="plain" title={t('noPhone')} detail={t('noPhoneDetail')} />;
  }
  if (plan.plan === undefined) {
    return plan.failure === undefined ? (
      <p role="status" className="text-text-muted">
        {t('loading')}
      </p>
    ) : (
      <PartFailure failure={plan.failure} onRetry={plan.reload} />
    );
  }
  const reasons = plan.plan.refusals.map((reason) => <li key={reason}>{t(`refusal.${reason}`)}</li>);
  if (way === 'none') {
    return (
      <NoticeBand
        tone="failed"
        title={t('refusedNow')}
        detail={<ul className="flex flex-col gap-1">{reasons}</ul>}
      />
    );
  }
  return (
    <div className="flex min-w-0 flex-col gap-1">
      <p className="text-text-muted flex items-start gap-2">
        <DoneIcon aria-hidden className="text-success mt-0.5 size-4 shrink-0" />
        <span className="min-w-0 break-words">
          {t('mayCall')} {t(`purpose.${plan.plan.purposeReason}`)}
        </span>
      </p>
      {/* The line would refuse the call, so it is dialled by hand; the reason is the company's. */}
      {way === 'hand' && !dialling.turnedOff && reasons.length > 0 ? (
        <ul className="text-text-muted flex flex-col gap-1 pl-6">{reasons}</ul>
      ) : null}
    </div>
  );
}

/** The call placed from the screen as the provider reports it, with its time. */
function PlacedNow({ call }: { call: LeadCall }) {
  const t = useTranslations('calling.bar');
  const { shown, now } = call.dialling;
  if (shown === undefined) return null;
  return (
    <div className="flex min-w-0 flex-wrap items-center gap-x-3 gap-y-1">
      <span className="flex items-center gap-2" role="status" aria-live="polite">
        <StatusBadge tone={TONE[shown.status]}>{t(`status.${shown.status}`)}</StatusBadge>
        <span className="tabular-nums" aria-label={t('timeLabel')}>
          {clock(elapsedSeconds(shown, now))}
        </span>
      </span>
      {ENDS.has(shown.status) ? <p className="text-text-muted">{t('logNow')}</p> : null}
    </div>
  );
}

/** What the caller must say first, since the company's line may record the call. */
function RecordingNotice({ call }: { call: LeadCall }) {
  const t = useTranslations('calling.bar');
  const { offered, notice } = call.dialling;
  if (!offered || notice === undefined || call.lead === null) return null;
  const english = call.lead.language === 'en';
  return (
    <p className="min-w-0 break-words">
      <span className="font-medium">{t('noticeFirst')}</span>{' '}
      <q lang={english ? 'en' : 'hi-Latn'}>{english ? notice.en : notice.hinglish}</q>
    </p>
  );
}

/** How the call goes out from here, where that needs saying: the caller's own phone, or by hand. */
function HowItGoes({ call }: { call: LeadCall }) {
  const t = useTranslations('calling.bar');
  const { dialling, logging, way } = call;
  if (dialling.turnedOff) {
    // How to dial by hand is said only where the rules allow the call.
    return (
      <p className="text-text-muted" data-testid="call-bar-off">
        {t('turnedOff')}
        {way === 'hand' ? ` ${t('dialByHand')}` : null}
      </p>
    );
  }
  if (dialling.offered && !dialling.ownPhoneSet) {
    return (
      <p>
        {t('noOwnPhone')}{' '}
        <Link href="/settings/profile#dial-phone" className="text-accent-text underline">
          {t('addOwnPhone')}
        </Link>
      </p>
    );
  }
  return way === 'line' && dialling.shown === undefined && logging.shown === undefined ? (
    <p className="text-text-muted">{t('howItWorks')}</p>
  ) : null;
}

/** The number Call showed, which a phone dials with a tap. */
function NumberToDial({ call }: { call: LeadCall }) {
  const t = useTranslations('calling.lead');
  const { shown } = call.logging;
  if (shown === undefined) return null;
  return (
    <p className="border-border-strong flex min-w-0 flex-wrap items-baseline gap-x-3 gap-y-1 rounded-lg border px-4 py-3">
      <span className="text-text-muted">{t('numberLabel')}</span>
      {/* In a window of its own: to the browser a `tel:` link closes the page, and what the page
          holds for Undo would be sent at once (`useHeld`). */}
      <a
        href={`tel:${shown}`}
        target="_blank"
        rel="noreferrer"
        className="text-h2 text-accent-text max-md:min-h-control-phone inline-flex items-center tabular-nums underline-offset-4 hover:underline"
      >
        {formatPhone(shown)}
      </a>
    </p>
  );
}

/**
 * The call to the open lead, in the page's body: whether it may be made, what to say first, the
 * number or the call on the line, and why a call was refused. It stays mounted through a change of
 * tab and of lead. Nothing is drawn for a reader who does not call.
 */
export function CallArea({ call }: { call: LeadCall }) {
  const t = useTranslations('calling.bar');
  const refusalT = useTranslations('calling.plan.refusal');
  const { lead, dialling, logging } = call;
  if (lead === null || !lead.canLog) return null;
  const callable = call.way !== 'none' || dialling.shown !== undefined;
  return (
    <section aria-label={t('title')} data-testid="call-bar" className="flex min-w-0 flex-col gap-2">
      <MayCall call={call} />
      {callable ? (
        <>
          <RecordingNotice call={call} />
          <HowItGoes call={call} />
          <NumberToDial call={call} />
          <PlacedNow call={call} />
        </>
      ) : null}
      {dialling.refusals.length === 0 ? null : (
        <div role="alert">
          <NoticeBand
            tone="failed"
            title={t('refused')}
            detail={
              <ul className="flex flex-col gap-1">
                {dialling.refusals.map((reason) => (
                  <li key={reason}>{refusalT(reason)}</li>
                ))}
              </ul>
            }
          />
        </div>
      )}
      <PartFailure failure={logging.dial.failure ?? dialling.failure} />
    </section>
  );
}
