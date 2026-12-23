'use client';

import type { AskLookup, AskMessageDto, AskSourceLabelDto } from '@shakti/contracts';
import { Button, Field, Textarea } from '@shakti/ui';
import { useTranslations } from 'next-intl';
import { useState, type SyntheticEvent } from 'react';
import { askQuestion, QUESTION_MAX } from '../ask/ask-question';
import { AskTurn } from '../ask/ask-turn';
import { FailureMessage } from '../screens/failure';
import { signInAfter, type CommandFailure } from '../screens/use-command';

/**
 * The text box of `/voice` when a talk cannot be held (docs/03-roadmap-appendix/phase2.md §7.5):
 * a typed question goes to Ask the Business (`POST /api/v1/ask`) as the signed-in person, under
 * their own permissions and Ask's own limits, whatever the talk would have been. It never reaches
 * the voice worker, so nothing a Command talk can file is reached by typing here. A second
 * question follows up the first, in one conversation the person finds on `/ask` as well.
 */
export function TypedQuestion() {
  const t = useTranslations('voice.typed');
  const ask = useTranslations('ask');
  const [conversationId, setConversationId] = useState<string | null>(null);
  const [messages, setMessages] = useState<AskMessageDto[]>([]);
  const [sources, setSources] = useState<ReadonlyMap<string, AskSourceLabelDto>>(new Map());
  const [question, setQuestion] = useState('');
  const [asking, setAsking] = useState(false);
  const [lookup, setLookup] = useState<AskLookup | undefined>();
  const [failure, setFailure] = useState<CommandFailure | undefined>();

  async function send(e: SyntheticEvent<HTMLFormElement>) {
    e.preventDefault();
    const text = question.trim();
    if (text === '' || asking) return;
    setAsking(true);
    setFailure(undefined);
    await askQuestion(
      { conversationId, question: text },
      {
        onLookup: setLookup,
        onAnswer: ({ turn, sources: cited }) => {
          setConversationId(turn.conversation.id);
          setMessages((all) => [...all, turn.message]);
          setSources((known) => new Map([...known, ...cited.map((s) => [s.id, s] as const)]));
          setQuestion('');
        },
        onFailure: (error) => {
          const to = signInAfter(error, window.location.pathname);
          if (to !== undefined) window.location.assign(to);
          setFailure((previous) => ({ error, attempt: (previous?.attempt ?? 0) + 1 }));
        },
      },
    );
    setAsking(false);
    setLookup(undefined);
  }

  return (
    <section aria-labelledby="voice-typed" className="flex max-w-2xl min-w-0 flex-col gap-4">
      <div className="flex flex-col gap-1">
        <h2 id="voice-typed" className="text-h3">
          {t('heading')}
        </h2>
        <p className="text-text-muted text-sm">{t('intro')}</p>
      </div>
      {messages.length === 0 ? null : (
        <ol className="flex flex-col gap-6">
          {messages.map((m) => (
            <li key={m.id}>
              <AskTurn message={m} sources={sources} />
            </li>
          ))}
        </ol>
      )}
      <form onSubmit={(e) => void send(e)} className="flex flex-col gap-3">
        <Field
          id="voice-typed-question"
          label={ask('composer.label')}
          {...(messages.length === 0 ? {} : { helper: ask('composer.followUp') })}
        >
          <Textarea
            rows={3}
            maxLength={QUESTION_MAX}
            value={question}
            onChange={(e) => {
              setQuestion(e.target.value);
            }}
          />
        </Field>
        <FailureMessage failure={failure} />
        <div className="flex flex-wrap items-center gap-3">
          <Button type="submit" disabled={asking || question.trim() === ''}>
            {ask('composer.askButton')}
          </Button>
          <p role="status" aria-live="polite" className="text-text-muted text-sm">
            {asking
              ? lookup === undefined
                ? ask('composer.working')
                : ask(`lookup.${lookup}`)
              : ''}
          </p>
        </div>
      </form>
    </section>
  );
}
