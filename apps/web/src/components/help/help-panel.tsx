'use client';

import {
  Button,
  Field,
  Sheet,
  SheetContent,
  SheetDescription,
  SheetHeader,
  SheetTitle,
  Skeleton,
  Textarea,
  toast,
  type ReturnFocusTo,
} from '@shakti/ui';
import { useTranslations } from 'next-intl';
import { usePathname } from 'next/navigation';
import { useCallback, useEffect, useRef, useState, type SyntheticEvent } from 'react';
import { loadHelp, requestGuide, sendFeedback, type HelpView } from '../../actions/help';
import { helpScreenOf } from '../../help/registry';
import { HELP_FEEDBACK_MAX_LENGTH } from '../../screens/contract-values';
import { usesOwnHelpKey } from '../../screens/help';
import { useOpenFile } from '../files/use-open-file';
import { waitForFile } from '../files/wait-for-file';
import { AddMessages } from '../../i18n/add-messages';
import { useBackCloses } from '../shell/back-closes';
import { FailureMessage } from '../screens/failure';
import { ReadFailed } from '../screens/read-failed';
import { useCommand, useQuery } from '../screens/use-command';
import { HelpBlocks } from './help-blocks';

/**
 * The help panel (HP1, docs/03-roadmap-appendix/phase7.md §4), from the right: the help of the
 * screen the person is on, read afresh each time it opens, their role's one-page guide to
 * download, and a form that sends feedback about the screen to the Executives. Loaded when Help
 * is first opened.
 */
export function HelpPanel({
  open,
  onOpenChange,
  returnFocusTo,
}: {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  /** Where the focus goes as it closes: the panel has no trigger of its own. */
  returnFocusTo: ReturnFocusTo;
}) {
  const t = useTranslations('help');
  const pathname = usePathname();
  const [loaded, setLoaded] = useState<HelpView | undefined>();
  // The help last read, while it is still this screen's: another screen's never shows.
  const view = loaded?.screen === helpScreenOf(pathname) ? loaded : undefined;
  const help = useQuery<HelpView>();
  const { load } = help;

  const read = useCallback(() => {
    load(() => loadHelp(pathname), setLoaded);
  }, [load, pathname]);
  useEffect(() => {
    if (open) read();
  }, [open, read]);

  const close = () => {
    onOpenChange(false);
  };
  useBackCloses(open, close);
  // What was written about a screen and not sent stays while the app is open, panel or no panel.
  const [drafts, setDrafts] = useState<Readonly<Record<string, string>>>({});

  return (
    <Sheet open={open} onOpenChange={onOpenChange}>
      <SheetContent
        side="right"
        closeLabel={t('close')}
        returnFocusTo={returnFocusTo}
        className="flex w-full max-w-105 flex-col gap-5 px-5 py-4 max-md:max-w-none max-md:border-0 max-md:px-4 md:rounded-l-xl"
        // HELP_PANEL_ATTRIBUTE: the `?` key closes this panel, and stays out of other dialogs.
        data-help-panel=""
      >
        <SheetHeader>
          <SheetTitle>
            {/* The general help is called Help itself. */}
            {view === undefined || view.title === t('open')
              ? t('open')
              : t('titleFor', { screen: view.title })}
          </SheetTitle>
          <SheetDescription>
            {t('panelIntro')} {/* A phone has no such key: there the menu opens Help. */}
            <span className="max-md:hidden">
              {t(usesOwnHelpKey(pathname) ? 'panelOwnKey' : 'panelKey')}
            </span>
          </SheetDescription>
        </SheetHeader>
        {view !== undefined ? null : help.failure === undefined ? (
          <div className="flex flex-col gap-2" aria-busy="true" aria-label={t('loading')}>
            <Skeleton className="h-5 w-2/3" />
            <Skeleton className="h-16" />
            <Skeleton className="h-16" />
          </div>
        ) : (
          <ReadFailed
            title={t('readFailed')}
            failure={help.failure}
            pending={help.pending}
            onRetry={read}
          />
        )}
        {view === undefined ? null : (
          // The words from here on came with the help: until then the panel has those of its frame.
          <AddMessages messages={view.words}>
            <HelpBlocks blocks={view.blocks} onNavigate={close} />
            {view.guide ? <GuideSection open={open} /> : <NoGuide />}
            <FeedbackForm
              key={view.screen}
              screen={view.screen}
              text={drafts[view.screen] ?? ''}
              onText={(text) => {
                setDrafts((all) => ({ ...all, [view.screen]: text }));
              }}
            />
          </AddMessages>
        )}
      </SheetContent>
    </Sheet>
  );
}

/** In place of the guide, for a role that has none. */
function NoGuide() {
  const t = useTranslations('help');
  return (
    <section className="border-border flex flex-col gap-2 border-t pt-4">
      <h3 className="text-h3">{t('guideHeading')}</h3>
      <p className="text-text-muted text-body">{t('noGuide')}</p>
    </section>
  );
}

type GuideStage =
  { kind: 'idle' } | { kind: 'preparing' } | { kind: 'ready'; fileId: string } | { kind: 'slow' };

/**
 * The caller's role guide: printed by the render worker when asked for (in this process when no
 * queue is configured, so often at once), waited for, then opened as its file in a new tab. A
 * file that no longer opens brings back the button that asks for the guide.
 */
function GuideSection({ open }: { open: boolean }) {
  const t = useTranslations('help');
  const { run, pending, failure } = useCommand(requestGuide);
  const { open: openGuide, opening, failure: openFailure } = useOpenFile();
  const [stage, setStage] = useState<GuideStage>({ kind: 'idle' });
  const stillOpen = useRef(open);
  // The wait stops once the panel is closed or gone.
  useEffect(() => {
    stillOpen.current = open;
    return () => {
      stillOpen.current = false;
    };
  }, [open]);

  function prepare() {
    run({}, (requested) => {
      setStage({ kind: 'preparing' });
      void waitForFile(requested.fileId, () => stillOpen.current).then((outcome) => {
        setStage(
          outcome === 'ready' ? { kind: 'ready', fileId: requested.fileId } : { kind: 'slow' },
        );
      });
    });
  }

  const status =
    failure !== undefined
      ? undefined
      : stage.kind === 'preparing'
        ? t('guidePreparing')
        : stage.kind === 'ready'
          ? t('guideReady')
          : stage.kind === 'slow'
            ? t('guideSlow')
            : undefined;

  return (
    <section className="border-border flex flex-col gap-2 border-t pt-4">
      <h3 className="text-h3">{t('guideHeading')}</h3>
      <p className="text-text-muted text-body">{t('guideIntro')}</p>
      <p className="text-body" role="status" aria-live="polite">
        {status}
      </p>
      <FailureMessage failure={failure} />
      {stage.kind === 'idle' ? <FailureMessage failure={openFailure} /> : null}
      {stage.kind === 'ready' ? (
        <Button
          size="sm"
          className="self-start"
          pending={opening}
          onClick={() => {
            // A colleague's print of a changed guide deletes this file: ask for it again.
            openGuide(stage.fileId, () => {
              setStage({ kind: 'idle' });
            });
          }}
        >
          {t('openGuide')}
        </Button>
      ) : (
        <Button
          size="sm"
          variant="secondary"
          className="self-start"
          pending={pending || stage.kind === 'preparing'}
          onClick={prepare}
        >
          {t('prepareGuide')}
        </Button>
      )}
    </section>
  );
}

/** Feedback about one help screen: what the person wrote goes to the Executives with their name. */
function FeedbackForm({
  screen,
  text,
  onText,
}: {
  screen: string;
  /** What is written so far. */
  text: string;
  onText: (text: string) => void;
}) {
  const t = useTranslations('help');
  const { run, pending, failure } = useCommand(sendFeedback, screen);
  const [problem, setProblem] = useState<string | undefined>();
  const id = `help-feedback-${screen}`;

  function submit(event: SyntheticEvent<HTMLFormElement>) {
    event.preventDefault();
    const words = text.trim();
    if (words === '') {
      setProblem(t('feedbackEmpty'));
      return;
    }
    if (words.length > HELP_FEEDBACK_MAX_LENGTH) {
      setProblem(t('feedbackTooLong', { max: HELP_FEEDBACK_MAX_LENGTH }));
      return;
    }
    setProblem(undefined);
    run({ screen, text: words }, () => {
      onText('');
      toast.success(t('feedbackSent'));
    });
  }

  return (
    <form
      onSubmit={submit}
      noValidate
      className="border-border flex flex-col gap-3 border-t pt-4"
      aria-labelledby={`${id}-heading`}
    >
      <h3 id={`${id}-heading`} className="text-h3">
        {t('feedbackHeading')}
      </h3>
      <p className="text-text-muted text-body">{t('feedbackIntro')}</p>
      <Field
        id={id}
        label={t('feedbackLabel')}
        helper={t('feedbackHint', { max: HELP_FEEDBACK_MAX_LENGTH })}
        error={problem}
      >
        <Textarea
          name="feedback"
          rows={4}
          maxLength={HELP_FEEDBACK_MAX_LENGTH}
          value={text}
          onChange={(event) => {
            onText(event.target.value);
          }}
        />
      </Field>
      <FailureMessage failure={failure} />
      <Button type="submit" className="self-start" pending={pending}>
        {t('sendFeedback')}
      </Button>
    </form>
  );
}
