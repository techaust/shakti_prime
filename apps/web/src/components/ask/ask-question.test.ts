import type { AskStreamEvent } from '@shakti/contracts';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { askQuestion } from './ask-question';

// The one way a typed question leaves the browser, from `/ask` and from `/voice`'s text box.

const input = { conversationId: null, question: 'How many open leads?' };

/** The route's answer: its lines, cut into chunks where the test says. */
function answers(chunks: string[], init: ResponseInit = {}) {
  const fetched = vi.fn(() =>
    Promise.resolve(
      new Response(
        new ReadableStream<Uint8Array>({
          start(controller) {
            for (const chunk of chunks) controller.enqueue(new TextEncoder().encode(chunk));
            controller.close();
          },
        }),
        init,
      ),
    ),
  );
  vi.stubGlobal('fetch', fetched);
  return fetched;
}

async function ask() {
  const heard: unknown[] = [];
  await askQuestion(
    input,
    { person: 'asha', companies: [1, 2] },
    {
      onLookup: (lookup) => heard.push(['lookup', lookup]),
      onAnswer: (answer) => heard.push(['answer', answer]),
      onFailure: (error) => heard.push(['failure', error]),
    },
  );
  return heard;
}

afterEach(() => {
  vi.unstubAllGlobals();
});

describe('a typed question', () => {
  const answer = { type: 'answer', turn: {}, sources: [] } as unknown as AskStreamEvent;

  it('goes to the Ask route with the question, its conversation and the companies it is asked of', async () => {
    const fetched = answers([
      `{"type":"lookup","lookup":"pipeline"}\n{"type":"ans`,
      `wer","turn":{},"sources":[]}\n`,
    ]);
    expect(await ask()).toEqual([
      ['lookup', 'pipeline'],
      ['answer', answer],
    ]);
    const [url, init] = fetched.mock.calls[0] as unknown as [string, RequestInit];
    expect(url).toBe('/api/v1/ask');
    expect(JSON.parse(init.body as string)).toEqual(input);
    expect(new Headers(init.headers).get('x-shakti-opened-for')).toBe('asha;1,2');
  });

  it('says what stopped it, in the reason or code the route gives', async () => {
    const refused = { error: { code: 'forbidden', details: { reason: 'ask_cap_reached' } } };
    answers([JSON.stringify(refused)], { status: 403 });
    expect(await ask()).toEqual([['failure', 'ask_cap_reached']]);
    answers(['not json'], { status: 502 });
    expect(await ask()).toEqual([['failure', 'internal']]);
    answers([`{"type":"error","error":{"code":"integration_unavailable"}}\n`]);
    expect(await ask()).toEqual([['failure', 'integration_unavailable']]);
  });

  it('says an answer cut off did not arrive, and a lost network as a failure', async () => {
    answers([`{"type":"lookup","lookup":"pipeline"}\n`]);
    expect(await ask()).toEqual([
      ['lookup', 'pipeline'],
      ['failure', 'ask_interrupted'],
    ]);
    vi.stubGlobal('fetch', () => Promise.reject(new TypeError('no network')));
    expect(await ask()).toEqual([['failure', 'connection_lost']]);
  });
});
