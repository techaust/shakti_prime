'use client';

import type { ThreadViewDto, WhatsAppMessageDto } from '@shakti/contracts';
import { Button, Textarea, toast } from '@shakti/ui';
import { GoodToKnowIcon, SendIcon } from '@shakti/ui/icons';
import { NoticeBand } from '@shakti/ui/notice-band';
import { useTranslations } from 'next-intl';
import { forwardRef, useEffect, useId, useRef, useState, type ReactNode } from 'react';
import { approveSuggestion, editSuggestion, rejectSuggestion } from '../../actions/agents';
import { sendWhatsAppMessage } from '../../actions/messaging';
import { useNearMoment } from '../../components/calling/near-time';
import { neverAnswered } from '../../components/calling/signal';
import { FailureMessage } from '../../components/screens/failure';
import { useCommand, type CommandFailure } from '../../components/screens/use-command';
import { useLeaveGuard } from '../../components/screens/use-leave-guard';
import type { Draft } from '../concierge/draft-line';

/** The longest reply the assistant's draft may be changed to; a person's own holds more. */
export const DRAFT_MAX = 600;
const OWN_MAX = 4096;

/** How the words in the box go out. */
export type ReplyWay = 'draft' | 'changed' | 'own';

/**
 * The assistant's words go as they are, changed ones as the changed draft, and a reply longer than
 * a draft may be, or one written without a draft, as the person's own.
 */
export function replyWay(body: string, draft: Pick<Draft, 'body'> | undefined): ReplyWay {
  if (draft === undefined) return 'own';
  if (body === draft.body) return 'draft';
  return body.trim().length > DRAFT_MAX ? 'own' : 'changed';
}

/**
 * Why the message did not go, or that nobody can say whether it did. That the chat went on
 * meanwhile the chat says itself.
 */
export function NotSent({ failure }: { failure: CommandFailure | undefined }) {
  const t = useTranslations('messaging.reply');
  if (failure?.asRead !== undefined) return null;
  return neverAnswered(failure) ? (
    <NoticeBand tone="failed" title={t('unsure')} detail={t('unsureDetail')} />
  ) : (
    <FailureMessage failure={failure} />
  );
}

/**
 * The frame round the reply: at the foot of a phone's screen, in reach of the thumb, also under a
 * short chat (`mt-auto`: the chat is as tall as the screen).
 */
export function ReplyFrame({ inSight, children }: { inSight: boolean; children: ReactNode }) {
  return (
    <div
      className={
        inSight
          ? 'max-md:bg-surface max-md:border-border max-md:bottom-phone-bar min-w-0 max-md:sticky max-md:z-10 max-md:mt-auto max-md:-mx-4 max-md:border-t max-md:px-4 max-md:py-3'
          : 'min-w-0'
      }
    >
      {children}
    </div>
  );
}

/**
 * The one reply box of a chat (docs/runs/phase7/vs-leads.md, point 5; M6). The assistant's draft
 * stands in it and says so: sent unchanged it is the draft, changed it is the person's edit of it,
 * and Clear sets it aside. A draft that comes while the person is writing does not take their words
 * away.
 */
export const ReplyBox = forwardRef<
  HTMLTextAreaElement,
  {
    entityId: number;
    view: ThreadViewDto;
    /** The draft that can be sent, once it was read. */
    draft: Draft | undefined;
    /** The newest message the person can have read here, their own last one with them. */
    newest: string | null;
    onDraftGone: () => void;
    /** It went; with the message, when it was the person's own. */
    onSent: (message?: WhatsAppMessageDto) => void;
    /** Refused, as the chat is not as it was read. */
    onChanged: (failure: CommandFailure) => void;
  }
>(function ReplyBox({ entityId, view, draft: read, newest, onDraftGone, onSent, onChanged }, ref) {
  const t = useTranslations('messaging.reply');
  const thread = useTranslations('messaging.thread');
  const near = useNearMoment();
  const id = useId();
  const { id: threadId, windowOpenUntil } = view.thread;
  const [body, setBody] = useState('');
  const [taken, setTaken] = useState<Draft>();
  // The draft a person's own reply took the place of: it never comes into the box again.
  const [passed, setPassed] = useState<string>();
  const offered = read?.itemId === passed ? undefined : read;
  // A draft goes into an empty box, in the place of the one before it, and leaves an untouched box
  // again when it was decided elsewhere. Words of the person's own stay, whatever comes.
  const untouched = body === '' || body === taken?.body;
  if (untouched && offered?.itemId !== taken?.itemId) {
    setTaken(offered);
    setBody(offered?.body ?? '');
  }
  const draft = offered !== undefined && offered.itemId === taken?.itemId ? offered : undefined;
  const way = replyWay(body, draft);
  const guard = useLeaveGuard(!untouched);

  const send = useCommand(sendWhatsAppMessage, `send:${threadId}`);
  const approve = useCommand(approveSuggestion, `draft-send:${threadId}`);
  const edit = useCommand(editSuggestion, `draft-edit:${threadId}`);
  const reject = useCommand(rejectSuggestion, `draft-discard:${threadId}`);
  const pending = send.pending || approve.pending || edit.pending || reject.pending;
  // Why a draft could not be set aside is said until the person's own reply has gone.
  const [told, setTold] = useState<CommandFailure>();
  const undecided = reject.failure === told ? undefined : reject.failure;
  const failure = send.failure ?? approve.failure ?? edit.failure ?? undecided;

  function done(message?: WhatsAppMessageDto) {
    setBody('');
    setTold(reject.failure);
    onDraftGone();
    toast.success(thread('sent'));
    onSent(message);
  }
  // A draft may come while the reply is on its way, so the one of that moment is asked for.
  const latest = useRef(offered);
  useEffect(() => {
    latest.current = offered;
  });
  /**
   * Sets the draft aside, for the person's own reply answers the customer: were it to stay, it would
   * come into the box, or someone else could send it, and the customer be answered twice.
   */
  function passOver(item: Draft, then: () => void) {
    reject.run(
      { entityId, itemId: item.itemId },
      () => {
        setPassed(item.itemId);
        onDraftGone();
        then();
      },
      {
        subject: item.itemId,
        // It was decided elsewhere: the reply stays in the box, and the next press sends it.
        onFailed: (failure) => {
          if (neverAnswered(failure)) return;
          setPassed(item.itemId);
          onDraftGone();
        },
      },
    );
  }
  function sendOwn() {
    send.run(
      { entityId, threadId, kind: 'text', body, seen: { newestMessageId: newest } },
      (message) => {
        const late = latest.current;
        if (late !== undefined) {
          setPassed(late.itemId);
          passOver(late, () => undefined);
        }
        done(message);
      },
      { onFailed: onChanged },
    );
  }
  function submit() {
    if (pending || body.trim() === '') return;
    const item = { entityId, itemId: draft?.itemId };
    const went = () => {
      done();
    };
    if (way === 'draft') approve.run(item, went);
    else if (way === 'changed') edit.run({ ...item, changes: { body } }, went);
    // One that came while they wrote waits too, though the box does not show it.
    else if (offered !== undefined) passOver(offered, sendOwn);
    else sendOwn();
  }
  function clear() {
    if (draft === undefined) {
      setBody('');
      return;
    }
    reject.run({ entityId, itemId: draft.itemId }, () => {
      setBody('');
      onDraftGone();
      toast.success(t('cleared'));
    });
  }

  return (
    <>
      <form
        aria-label={t('label')}
        onSubmit={(event) => {
          event.preventDefault();
          submit();
        }}
        className="md:border-border-strong md:focus-within:border-focus flex min-w-0 flex-col gap-2 md:rounded-xl md:border md:p-3.5"
        data-testid="reply-box"
      >
        {draft === undefined ? null : (
          <p id={`${id}-draft`} className="text-text-muted text-body-dense flex items-start gap-2">
            <GoodToKnowIcon aria-hidden className="mt-0.5 size-4 shrink-0" />
            <span className="min-w-0">{t(way === 'own' ? 'tooLong' : 'drafted')}</span>
          </p>
        )}
        <label htmlFor={`${id}-body`} className="sr-only">
          {thread('reply')}
        </label>
        <Textarea
          id={`${id}-body`}
          ref={ref}
          rows={3}
          maxLength={OWN_MAX}
          value={body}
          placeholder={t('write')}
          aria-describedby={
            draft === undefined ? `${id}-until ${id}-care` : `${id}-draft ${id}-until ${id}-care`
          }
          onChange={(event) => {
            setBody(event.target.value);
          }}
          className="max-h-60 md:border-0 md:bg-transparent md:p-0 md:outline-none"
        />
        <NotSent failure={failure} />
        <div className="flex flex-wrap items-center justify-between gap-x-4 gap-y-2">
          <p className="text-text-muted text-caption min-w-0 grow basis-52">
            <span id={`${id}-until`} className="block">
              {windowOpenUntil === null ? null : t.rich('until', near(windowOpenUntil))}
            </span>
            <span id={`${id}-care`} className="block max-md:sr-only">
              {thread('replyHelper')}
            </span>
          </p>
          <div className="flex gap-2 max-md:w-full max-md:[&>*]:flex-1">
            {draft === undefined && body === '' ? null : (
              <Button type="button" variant="secondary" disabled={pending} onClick={clear}>
                {t('clear')}
              </Button>
            )}
            <Button type="submit" pending={pending} disabled={body.trim() === ''}>
              <SendIcon aria-hidden />
              {thread('send')}
            </Button>
          </div>
        </div>
      </form>
      {guard.question}
    </>
  );
});
