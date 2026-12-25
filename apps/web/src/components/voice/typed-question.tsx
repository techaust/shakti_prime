'use client';

import type { AskLookup, AskMessageDto, AskSourceLabelDto } from '@shakti/contracts';
import { Button, Field, Textarea } from '@shakti/ui';
import { useTranslations } from 'next-intl';
import { useState, type SyntheticEvent } from 'react';
import type { SourceReader } from '../../screens/ask';
import { askQuestion, QUESTION_MAX } from '../ask/ask-question';
import type { AskTurn } from '../ask/ask-turn';
import { lookIfChanged, useOpenedFor } from '../screens/opened-for';
import { useEarly } from '../assistants/early';
import { FailureMessage } from '../screens/failure';
import { leaveIfSignedOut, type CommandFailure } from '../screens/use-command';

const loadTurn = () => import('../ask/ask-turn');
const EARLY = [loadTurn];

/**
 * The text box of `/voice` when a talk cannot be held (docs/03-roadmap-appendix/phase2.md §7.5):
 * a typed question goes to Ask the Business (`POST /api/v1/ask`) as the signed-in person, under
 * their own permissions and Ask's own limits, whatever the talk would have been. It never reaches
 * the voice worker, so nothing a Command talk can file is reached by typing here. A second
 * question follows up the first, in one conversation the person finds on `/ask` as well.
 */
export function TypedQuestion({ reader }: { reader: SourceReader }) {
  const t = useTranslations('voice.typed');
  const ask = useTranslations('ask');
  const openedFor = useOpenedFor();
  useEarly(EARLY);
  const [conversationId, setConversationId] = useState<string | null>(null);
  const [messages, setMessages] = useState<AskMessageDto[]>([]);
  const [sources, setSources] = useState<ReadonlyMap<string, AskSourceLabelDto>>(new Map());
  const [question, setQuestion] = useState('');
  const [asking, setAsking] = useState(false);
  const [lookup, setLookup] = useState<AskLookup | undefined>();
  /** How an answer is shown: no part of the page's first load, as most visits ask nothing here. */
  const [Answer, setAnswer] = useState<typeof AskTurn | undefined>();
  const [failure, setFailure] = useState<CommandFailure | undefined>();

  function fail(error: string) {
    leaveIfSignedOut(error);
    lookIfChanged(error);
    setFailure((previous) => ({ error, attempt: (previous?.attempt ?? 0) + 1 }));
  }

  async function send(e: SyntheticEvent<HTMLFormElement>) {
    e.preventDefault();
    const text = question.trim();
    if (text === '' || asking) return;
    setAsking(true);
    setFailure(undefined);
    // Before the question goes, so no answer is made that the page then could not show.
    try {
      const shown = await loadTurn();
      setAnswer(() => shown.AskTurn);
    } catch {
      setAsking(false);
      fail('ask_interrupted');
      return;
    }
    await askQuestion({ conversationId, question: text }, openedFor, {
      onLookup: setLookup,
      onAnswer: ({ turn, sources: cited }) => {
        setConversationId(turn.conversation.id);
        setMessages((all) => [...all, turn.message]);
        setSources((known) => new Map([...known, ...cited.map((s) => [s.id, s] as const)]));
        setQuestion('');
      },
      onFailure: fail,
    });
    setAsking(false);
    setLookup(undefined);
  }

  return (
    <section aria-labelledby="voice-typed" className="max-w-form flex min-w-0 flex-col gap-4">
      <div className="flex flex-col gap-1">
        <h2 id="voice-typed" className="text-h3">
          {t('heading')}
        </h2>
        <p className="text-text-muted">{t('intro')}</p>
      </div>
      {messages.length === 0 || Answer === undefined ? null : (
        <ol className="flex flex-col gap-6">
          {messages.map((m) => (
            <li key={m.id}>
              <Answer message={m} sources={sources} reader={reader} />
            </li>
          ))}
        </ol>
      )}
      <form onSubmit={(e) => void send(e)} className="flex flex-col gap-3">
        <FailureMessage failure={failure} />
        <Field
          id="voice-typed-question"
          label={ask(messages.length === 0 ? 'composer.label' : 'composer.more')}
          actions={
            <Button type="submit" disabled={asking || question.trim() === ''}>
              {ask('composer.askButton')}
            </Button>
          }
        >
          <Textarea
            rows={2}
            className="block"
            maxLength={QUESTION_MAX}
            value={question}
            onChange={(e) => {
              setQuestion(e.target.value);
            }}
          />
        </Field>
        <p role="status" className="text-text-muted empty:hidden">
          {asking ? (lookup === undefined ? ask('working') : ask(`lookup.${lookup}`)) : ''}
        </p>
      </form>
    </section>
  );
}
