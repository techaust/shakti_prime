'use client';

import {
  Button,
  buttonVariants,
  cn,
  Field,
  Sheet,
  SheetContent,
  SheetDescription,
  SheetHeader,
  SheetTitle,
  Skeleton,
  Textarea,
  toast,
} from '@shakti/ui';
import { Download } from 'lucide-react';
import { useTranslations } from 'next-intl';
import { usePathname } from 'next/navigation';
import { useEffect, useState, type SyntheticEvent } from 'react';
import { loadHelp, sendFeedback, type HelpView } from '../../actions/help';
import { helpScreenOf } from '../../help/registry';
import { HELP_FEEDBACK_MAX_LENGTH } from '../../screens/contract-values';
import { FailureMessage } from '../screens/failure';
import { useCommand, useQuery } from '../screens/use-command';
import { HelpBlocks } from './help-blocks';

/** Where a person's one-page guide downloads from (`app/(bos)/home/guide/route.ts`). */
const GUIDE_HREF = '/home/guide';

/**
 * The help panel (HP1, docs/03-roadmap-appendix/phase7.md §4), from the right: the help of the
 * screen the person is on, read afresh each time it opens, their role's one-page guide to
 * download, and a form that sends feedback about the screen to the Executives. Loaded when Help
 * is first opened.
 */
export function HelpPanel({
  open,
  onOpenChange,
}: {
  open: boolean;
  onOpenChange: (open: boolean) => void;
}) {
  const t = useTranslations('help');
  const pathname = usePathname();
  const [loaded, setLoaded] = useState<HelpView | undefined>();
  // The help last read, while it is still this screen's: another screen's never shows.
  const view = loaded?.screen === helpScreenOf(pathname) ? loaded : undefined;
  const help = useQuery<HelpView>();
  const { load } = help;

  useEffect(() => {
    if (!open) return;
    load(
      () => loadHelp(pathname),
      (data) => {
        setLoaded(data);
      },
    );
  }, [open, pathname, load]);

  const close = () => {
    onOpenChange(false);
  };

  return (
    <Sheet open={open} onOpenChange={onOpenChange}>
      <SheetContent
        side="right"
        closeLabel={t('close')}
        className="flex w-full max-w-md flex-col gap-5 p-4"
        // HELP_PANEL_ATTRIBUTE: the `?` key closes this panel, and stays out of other dialogs.
        data-help-panel=""
      >
        <SheetHeader>
          <SheetTitle>{view?.title ?? t('open')}</SheetTitle>
          <SheetDescription>{t('panelIntro')}</SheetDescription>
        </SheetHeader>
        <FailureMessage failure={help.failure} />
        {view === undefined ? (
          help.pending ? (
            <div className="flex flex-col gap-2" aria-busy="true" aria-label={t('loading')}>
              <Skeleton className="h-5 w-2/3" />
              <Skeleton className="h-16" />
              <Skeleton className="h-16" />
            </div>
          ) : null
        ) : (
          <HelpBlocks blocks={view.blocks} onNavigate={close} />
        )}
        {view?.guide === true ? (
          <section className="border-border flex flex-col gap-2 border-t pt-4">
            <h3 className="text-base font-semibold">{t('guideHeading')}</h3>
            <p className="text-text-muted text-sm">{t('guideIntro')}</p>
            <a
              href={GUIDE_HREF}
              download
              className={cn(buttonVariants({ variant: 'secondary', size: 'sm' }), 'self-start')}
            >
              <Download aria-hidden />
              {t('downloadGuide')}
            </a>
          </section>
        ) : null}
        {view === undefined ? null : <FeedbackForm key={view.screen} screen={view.screen} />}
      </SheetContent>
    </Sheet>
  );
}

/** Feedback about one help screen: what the person wrote goes to the Executives with their name. */
function FeedbackForm({ screen }: { screen: string }) {
  const t = useTranslations('help');
  const { run, pending, failure } = useCommand(sendFeedback, screen);
  const [text, setText] = useState('');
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
      setText('');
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
      <h3 id={`${id}-heading`} className="text-base font-semibold">
        {t('feedbackHeading')}
      </h3>
      <p className="text-text-muted text-sm">{t('feedbackIntro')}</p>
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
            setText(event.target.value);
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
