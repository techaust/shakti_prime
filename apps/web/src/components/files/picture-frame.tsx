'use client';

import { Button, cn, Skeleton } from '@shakti/ui';
import { ChevronLeft, ChevronRight } from 'lucide-react';
import { useTranslations } from 'next-intl';
import { useState, type ReactNode, type Ref } from 'react';
import { FailureMessage } from '../screens/failure';
import type { CommandFailure } from '../screens/use-command';
import { openInTab, type createPicture, type PictureView, type SignFile } from './picture';

/** The part of a picture's place that a frame reports to. */
export type PictureEvents = Pick<ReturnType<typeof createPicture>, 'drawn' | 'broken' | 'again'>;

/** The viewer's buttons are 44 px on every screen, not on phones alone. */
export const TOUCH = 'h-control-phone';

/** Photos are 6% darker in the dark theme (docs/08-design-system.md §7), chosen or the system's. */
const DIMMED =
  '[:root[data-theme=dark]_&]:brightness-94 [@media(prefers-color-scheme:dark)]:[:root:not([data-theme=light])_&]:brightness-94';

/**
 * Opens the file in a tab of its own. The answer to a press is told here, so a refusal stands under
 * the button that asked.
 */
function OpenFile({ id, sign }: { id: string; sign: SignFile }) {
  const t = useTranslations('pictureViewer');
  const [opening, setOpening] = useState(false);
  const [failure, setFailure] = useState<CommandFailure>();
  const open = () => {
    setOpening(true);
    void openInTab(id, sign, window).then((refused) => {
      setOpening(false);
      setFailure((before) =>
        refused === undefined ? undefined : { ...refused, attempt: (before?.attempt ?? 0) + 1 },
      );
    });
  };
  return (
    <>
      <Button variant="secondary" className={TOUCH} pending={opening} onClick={open}>
        {t('open')}
      </Button>
      <FailureMessage failure={failure} />
    </>
  );
}

/** What stands in the place of a file that is not drawn: a sentence and what to do next. */
function Notice({ children, alert = false }: { children: ReactNode; alert?: boolean }) {
  return (
    <p className="text-text-muted text-body" {...(alert ? { role: 'alert' } : {})}>
      {children}
    </p>
  );
}

/** The sentence of a picture that failed without a refusal. */
function whyNot({ lost, mayBeDocument }: Extract<PictureView, { step: 'failed' }>) {
  if (lost === true) return 'noAnswer';
  return mayBeDocument ? 'mayBeDocument' : 'notDrawn';
}

/**
 * One file in its frame, as `view` says it stands: its loading shape, the picture whole and uncut,
 * a document to open, or a sentence with Try again. The address is in the markup while the picture
 * stands there and nowhere else; `no-referrer` keeps this page's address from the file store.
 */
export function PictureFrame({
  id,
  alt,
  view,
  events,
  sign,
  className,
  frameRef,
}: {
  id: string;
  alt: string;
  view: PictureView;
  events: PictureEvents;
  sign: SignFile;
  className?: string;
  frameRef?: Ref<HTMLDivElement>;
}) {
  const t = useTranslations('pictureViewer');
  const waiting = view.step === 'signing' || (view.step === 'picture' && !view.drawn);
  return (
    <div
      ref={frameRef}
      // Takes the focus of a button that goes: Try again, or See it larger when a dialog closes.
      tabIndex={-1}
      aria-busy={waiting || undefined}
      className={cn(
        'bg-surface-2 border-border relative flex w-full items-center justify-center rounded-md border',
        className,
      )}
    >
      {waiting ? (
        <>
          <Skeleton className="absolute inset-0 rounded-md" />
          <span className="sr-only">{t('opening')}</span>
        </>
      ) : null}
      {view.step === 'picture' ? (
        // eslint-disable-next-line @next/next/no-img-element -- a signed address: next/image would fetch and keep the file on the server, for anybody who has its address
        <img
          key={view.url}
          loading="lazy"
          decoding="async"
          referrerPolicy="no-referrer"
          alt={alt}
          src={view.url}
          onLoad={() => {
            events.drawn(view.url);
          }}
          onError={() => {
            events.broken(view.url);
          }}
          className={cn('absolute inset-0 size-full rounded-md object-contain', DIMMED)}
        />
      ) : null}
      {view.step === 'document' || view.step === 'failed' ? (
        <div className="flex min-w-0 flex-col items-center gap-3 p-4 text-center">
          <p className="font-medium">{alt}</p>
          {view.step === 'document' ? <Notice>{t('isDocument')}</Notice> : null}
          {view.step === 'failed' ? (
            <>
              {view.failure === undefined ? (
                <Notice alert>{t(whyNot(view))}</Notice>
              ) : (
                <FailureMessage failure={view.failure} />
              )}
              <Button
                variant="secondary"
                className={TOUCH}
                onClick={(event) => {
                  // This button goes as the picture is asked for again; the frame stays.
                  event.currentTarget.closest<HTMLElement>('[tabindex="-1"]')?.focus();
                  events.again();
                }}
              >
                {t('tryAgain')}
              </Button>
            </>
          ) : null}
          {view.step === 'document' || view.mayBeDocument ? <OpenFile id={id} sign={sign} /> : null}
        </div>
      ) : null}
    </div>
  );
}

/**
 * Previous or Next. At the end it stays focusable and does nothing: a disabled button would lose
 * the focus of the person who pressed it, and with it the Left and Right keys of the dialog.
 */
function StepButton({
  off,
  onPress,
  children,
}: {
  off: boolean;
  onPress: () => void;
  children: ReactNode;
}) {
  return (
    <Button
      variant="secondary"
      className={TOUCH}
      aria-disabled={off || undefined}
      onClick={() => {
        if (!off) onPress();
      }}
    >
      {children}
    </Button>
  );
}

/** "Picture 2 of 6" with Previous and Next, on the page and in the dialog. Nothing for one file. */
export function PictureSteps({
  shown,
  total,
  onShow,
}: {
  shown: number;
  total: number;
  onShow: (index: number) => void;
}) {
  const t = useTranslations('pictureViewer');
  if (total < 2) return null;
  return (
    <div className="flex flex-wrap items-center gap-2">
      <StepButton
        off={shown === 0}
        onPress={() => {
          onShow(shown - 1);
        }}
      >
        <ChevronLeft aria-hidden />
        {t('previousPicture')}
      </StepButton>
      <StepButton
        off={shown === total - 1}
        onPress={() => {
          onShow(shown + 1);
        }}
      >
        {t('nextPicture')}
        <ChevronRight aria-hidden />
      </StepButton>
      <p role="status" className="text-text-muted text-body tabular-nums">
        {t('position', { number: shown + 1, total })}
      </p>
    </div>
  );
}
