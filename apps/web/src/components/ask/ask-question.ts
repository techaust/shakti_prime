import type { AskLookup, AskStreamEvent } from '@shakti/contracts';
import { openedForHeader, type OpenedFor } from '../../opened-for';
import { connectionDropped } from '../screens/settle';
import { noteRefusal } from '../screens/this-page';

/** The longest question the route takes (`ASK_QUESTION_MAX`). */
export const QUESTION_MAX = 2000;

export type AskAnswer = Extract<AskStreamEvent, { type: 'answer' }>;

/**
 * One typed question to `POST /api/v1/ask`, as `/ask` and the text box of `/voice` send it: each
 * lookup as it runs, then the answer, or the code or reason of what stopped it. It is asked of the
 * companies the screen was opened for, by the person whose page it is (`openedFor`). The route checks everything (the person, their
 * grants, the companies, the limits); nothing is decided here.
 */
export async function askQuestion(
  input: { conversationId: string | null; question: string },
  openedFor: OpenedFor | undefined,
  on: {
    onLookup: (lookup: AskLookup) => void;
    onAnswer: (answer: AskAnswer) => void;
    onFailure: (error: string) => void;
  },
): Promise<void> {
  try {
    const response = await fetch('/api/v1/ask', {
      method: 'POST',
      headers: {
        'content-type': 'application/json',
        'idempotency-key': crypto.randomUUID(),
        ...openedForHeader(openedFor),
      },
      body: JSON.stringify(input),
    });
    if (!response.ok || response.body === null) {
      const envelope = (await response.json().catch(() => undefined)) as
        { error?: { code?: string; details?: { reason?: string } } } | undefined;
      const error = envelope?.error?.details?.reason ?? envelope?.error?.code ?? 'internal';
      noteRefusal(error);
      on.onFailure(error);
      return;
    }
    const reader = response.body.pipeThrough(new TextDecoderStream()).getReader();
    let rest = '';
    // Whether the stream ended as it should: with the answer or with a failure.
    let ended = false;
    for (;;) {
      const { done, value } = await reader.read();
      if (done) break;
      rest += value;
      const lines = rest.split('\n');
      rest = lines.pop() ?? '';
      for (const line of lines) {
        if (line.trim() === '') continue;
        const event = JSON.parse(line) as AskStreamEvent;
        if (event.type === 'lookup') on.onLookup(event.lookup);
        else if (event.type === 'answer') {
          ended = true;
          on.onAnswer(event);
        } else {
          ended = true;
          on.onFailure(event.error.reason ?? event.error.code);
        }
      }
    }
    // A stream cut off (a time limit, a lost connection) says so instead of nothing.
    if (!ended) on.onFailure('ask_interrupted');
  } catch (e) {
    on.onFailure(connectionDropped(e) ? 'connection_lost' : 'internal');
  }
}
