'use client';

import type { ThreadViewDto } from '@shakti/contracts';
import { Button, Field, Input, Select, Textarea, toast } from '@shakti/ui';
import { GoodToKnowIcon, SendIcon } from '@shakti/ui/icons';
import { NoticeBand } from '@shakti/ui/notice-band';
import { useTranslations } from 'next-intl';
import { forwardRef, useId, useState, type ReactNode } from 'react';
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

/** Why the message did not go, or that nobody can say whether it did. */
function NotSent({ failure }: { failure: CommandFailure | undefined }) {
  const t = useTranslations('messaging.reply');
  return neverAnswered(failure) ? (
    <NoticeBand tone="failed" title={t('unsure')} detail={t('unsureDetail')} />
  ) : (
    <FailureMessage failure={failure} />
  );
}

/** The frame round the reply: at the foot of a phone's screen, in reach of the thumb. */
export function ReplyFrame({ children }: { children: ReactNode }) {
  return (
    <div className="max-md:bg-surface max-md:border-border max-md:bottom-phone-bar min-w-0 max-md:sticky max-md:z-10 max-md:-mx-4 max-md:border-t max-md:px-4 max-md:py-3">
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
    onDraftGone: () => void;
    onSent: () => void;
  }
>(function ReplyBox({ entityId, view, draft: read, onDraftGone, onSent }, ref) {
  const t = useTranslations('messaging.reply');
  const thread = useTranslations('messaging.thread');
  const near = useNearMoment();
  const id = useId();
  const { id: threadId, windowOpenUntil } = view.thread;
  const [body, setBody] = useState('');
  const [taken, setTaken] = useState<Draft>();
  // A draft goes into a box nobody has written in, in the place of the one before it, and leaves an
  // untouched box again when it was decided elsewhere. Words of the person's own stay.
  const untouched = body.trim() === '' || body === taken?.body;
  if (untouched && read?.itemId !== taken?.itemId) {
    setTaken(read);
    setBody(read?.body ?? '');
  }
  const draft = read !== undefined && read.itemId === taken?.itemId ? read : undefined;
  const way = replyWay(body, draft);
  const guard = useLeaveGuard(!untouched);

  const send = useCommand(sendWhatsAppMessage, `send:${threadId}`);
  const approve = useCommand(approveSuggestion, `draft-send:${threadId}`);
  const edit = useCommand(editSuggestion, `draft-edit:${threadId}`);
  const reject = useCommand(rejectSuggestion, `draft-discard:${threadId}`);
  const pending = send.pending || approve.pending || edit.pending || reject.pending;
  const failure = send.failure ?? approve.failure ?? edit.failure ?? reject.failure;

  function done() {
    setBody('');
    onDraftGone();
    toast.success(thread('sent'));
    onSent();
  }
  function sendOwn() {
    send.run({ entityId, threadId, kind: 'text', body }, done);
  }
  function submit() {
    if (pending || body.trim() === '') return;
    const item = { entityId, itemId: draft?.itemId };
    if (way === 'draft') approve.run(item, done);
    else if (way === 'changed') edit.run({ ...item, changes: { body } }, done);
    else if (draft === undefined) sendOwn();
    // The draft is set aside first: were it to stay, someone could still send it after this reply.
    else {
      reject.run(item, () => {
        onDraftGone();
        sendOwn();
      });
    }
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

/**
 * A ready message, which WhatsApp has approved, with its blanks: the only thing that may be sent
 * once the customer's last message is more than 24 hours old, which `why` then says.
 */
export function ReadyMessage({
  entityId,
  view,
  onSent,
  onClose,
}: {
  entityId: number;
  view: ThreadViewDto;
  onSent: () => void;
  /** Back to the reply box, while the customer may still be written to freely. */
  onClose?: () => void;
}) {
  const t = useTranslations('messaging.reply');
  const thread = useTranslations('messaging.thread');
  const id = useId();
  const send = useCommand(sendWhatsAppMessage, `send:${view.thread.id}`);
  const [name, setName] = useState('');
  const [values, setValues] = useState<string[]>([]);
  const [tried, setTried] = useState(false);
  const chosen = view.templates.find((template) => template.name === name);
  const { windowOpen } = view.thread;
  const guard = useLeaveGuard(values.some((value) => value.trim() !== ''));
  return (
    <>
      <form
        noValidate
        aria-label={t('readyLabel')}
        onSubmit={(event) => {
          event.preventDefault();
          setTried(true);
          if (send.pending || chosen === undefined || values.some((v) => v.trim() === '')) return;
          send.run(
            {
              entityId,
              threadId: view.thread.id,
              kind: 'template',
              templateName: chosen.name,
              params: values,
            },
            () => {
              setValues([]);
              setName('');
              toast.success(thread('sent'));
              onSent();
            },
          );
        }}
        className="md:border-border-strong flex min-w-0 flex-col gap-3 md:rounded-xl md:border md:p-3.5"
      >
        {windowOpen ? null : <p>{t('windowClosed')}</p>}
        {view.templates.length === 0 ? (
          <p className="text-text-muted">{t('noReady')}</p>
        ) : (
          <>
            <Field
              id={`${id}-ready`}
              label={t('ready')}
              error={tried && chosen === undefined ? t('chooseReady') : undefined}
            >
              <Select
                value={name}
                onChange={(event) => {
                  const next = view.templates.find((tpl) => tpl.name === event.target.value);
                  setName(event.target.value);
                  setTried(false);
                  setValues(next === undefined ? [] : next.params.map(() => ''));
                }}
              >
                <option value="" disabled>
                  {t('chooseReady')}
                </option>
                {view.templates.map((template) => (
                  <option key={template.id} value={template.name}>
                    {template.label}
                  </option>
                ))}
              </Select>
            </Field>
            {chosen?.params.map((meaning, index) => (
              <Field
                key={`${chosen.name}-${String(index)}`}
                id={`${id}-value-${String(index)}`}
                label={meaning}
                error={tried && (values[index] ?? '').trim() === '' ? t('fillIn') : undefined}
              >
                <Input
                  maxLength={1024}
                  value={values[index] ?? ''}
                  onChange={(event) => {
                    setValues((all) => all.map((v, i) => (i === index ? event.target.value : v)));
                  }}
                />
              </Field>
            ))}
          </>
        )}
        <NotSent failure={send.failure} />
        <div className="flex flex-wrap justify-end gap-2 max-md:[&>*]:flex-1">
          {onClose === undefined ? null : (
            <Button type="button" variant="secondary" onClick={onClose}>
              {t('writeOwn')}
            </Button>
          )}
          {view.templates.length === 0 ? null : (
            <Button type="submit" pending={send.pending}>
              <SendIcon aria-hidden />
              {thread('send')}
            </Button>
          )}
        </div>
      </form>
      {guard.question}
    </>
  );
}
