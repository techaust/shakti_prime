// @vitest-environment jsdom
import type { ThreadViewDto, WaitingThreadDto, WaitingThreadPageDto } from '@shakti/contracts';
import { NextIntlClientProvider } from 'next-intl';
import { act } from 'react';
import { createRoot, type Root } from 'react-dom/client';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import en from '../../../messages/en.json';

// Messages in a page of its own (jsdom), with a list longer than one read of it: 60 chats wait, and
// a stand-in for the server answers from the ones still waiting.

const server = vi.hoisted(() => ({
  /** The chats waiting, newest first. */
  waiting: [] as WaitingThreadDto[],
  /** Every read of the list: what it asked for. */
  reads: [] as { limit?: number; cursor?: string }[],
  /** What the next read waits for before its answer arrives. */
  hold: undefined as Promise<void> | undefined,
}));

const page = (rawInput: unknown): Promise<{ ok: true; data: WaitingThreadPageDto }> => {
  const input = rawInput as { limit?: number; cursor?: string };
  server.reads.push(input);
  const limit = input.limit ?? 25;
  const from = server.waiting.findIndex((t) => t.id === input.cursor) + 1;
  const items = server.waiting.slice(from, from + limit);
  const more = server.waiting.length > from + limit;
  const answer = {
    ok: true,
    data: { items, nextCursor: more ? (items.at(-1)?.id ?? null) : null },
  } as const;
  const hold = server.hold;
  server.hold = undefined;
  return hold === undefined ? Promise.resolve(answer) : hold.then(() => answer);
};

vi.mock('../../actions/messaging', () => ({
  listWaitingThreads: page,
  recheckWaitingThreads: page,
  loadThread: ({ threadId }: { threadId: string }) =>
    Promise.resolve({ ok: true, data: view(threadId) }),
  sendWhatsAppMessage: ({ threadId }: { threadId: string }) => {
    server.waiting = server.waiting.filter((t) => t.id !== threadId);
    return Promise.resolve({ ok: true, data: {} });
  },
  takeOverThread: vi.fn(),
  returnThread: vi.fn(),
}));
vi.mock('../../actions/files', () => ({}));
vi.mock('../concierge/draft-line', () => ({ ConciergeDraftLine: () => null }));
vi.mock('../concierge/visit-offers', () => ({ VisitOffersLine: () => null }));

const { MessagesScreen } = await import('./messages-screen');

/** The nth chat of the list, the newest first. */
const chat = (n: number): WaitingThreadDto => ({
  id: `01990000-0000-7000-8000-00000000${String(9_999 - n)}`,
  entityId: 1,
  number: '+919800000191',
  accountId: null,
  opportunityId: null,
  assigneeId: null,
  windowOpenUntil: '2030-03-06T10:00:00.000Z',
  windowOpen: true,
  optedOut: false,
  handledBy: 'people',
  handoffReason: null,
  handedOffAt: null,
  lastInboundAt: new Date(Date.UTC(2030, 2, 5, 10, 60 - n)).toISOString(),
  needsReply: true,
  customerName: `Customer ${String(n)}.`,
});
const ALL = Array.from({ length: 60 }, (_, i) => chat(i + 1));

function view(threadId: string): ThreadViewDto {
  const thread = ALL.find((t) => t.id === threadId) ?? chat(1);
  return {
    thread: { ...thread, needsReply: server.waiting.some((t) => t.id === threadId) },
    messages: [],
    nextCursor: null,
    holders: [],
    templates: [],
    canSend: true,
    assistantOn: true,
    offersHeld: false,
  };
}

let root: Root;
let host: HTMLElement;

beforeEach(async () => {
  (globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;
  server.waiting = [...ALL];
  server.reads = [];
  host = document.createElement('div');
  document.body.append(host);
  root = createRoot(host);
  await act(async () => {
    root.render(
      <NextIntlClientProvider locale="en" messages={en} timeZone="Asia/Kolkata">
        <MessagesScreen
          initial={{ items: ALL.slice(0, 50), nextCursor: ALL[49]?.id ?? null }}
          companies={{ 1: 'Shakti Supreme' }}
        />
      </NextIntlClientProvider>,
    );
    await settled();
  });
  await click(button(en.messaging.loadMore));
  expect(listed()).toHaveLength(60);
  server.reads = [];
});
afterEach(() => {
  act(() => {
    root.unmount();
  });
  host.remove();
});

async function settled(): Promise<void> {
  for (let i = 0; i < 20; i += 1) await Promise.resolve();
}
async function click(target: HTMLElement): Promise<void> {
  await act(async () => {
    target.click();
    await settled();
  });
}
async function press(key: string): Promise<void> {
  await act(async () => {
    document.body.dispatchEvent(new KeyboardEvent('keydown', { key, bubbles: true }));
    await settled();
  });
}
function button(words: string): HTMLButtonElement {
  const found = [...host.querySelectorAll('button')].find((b) => b.textContent.includes(words));
  if (found === undefined) throw new Error(`no button ${words}`);
  return found;
}
/** The customers of the list, in its order. */
const listed = () =>
  [...host.querySelectorAll('[aria-labelledby="messages-waiting"] li')].map(
    (li) => /Customer \d+/.exec(li.textContent)?.[0],
  );
const opened = () =>
  /Customer \d+/.exec(host.querySelector('section[aria-label]')?.textContent ?? '')?.[0];

async function answer(n: number): Promise<void> {
  await click(button(`Customer ${String(n)}.`));
  const box = host.querySelector('textarea');
  if (box === null) throw new Error('no reply box');
  await act(async () => {
    Object.getOwnPropertyDescriptor(HTMLTextAreaElement.prototype, 'value')?.set?.call(box, 'Yes');
    box.dispatchEvent(new Event('input', { bubbles: true }));
    await settled();
  });
  await click(button(en.messaging.thread.send));
}

describe('Messages, with more chats than one read answers', () => {
  it('takes an answered chat off the list at once, however far down, and keeps it open', async () => {
    await answer(55);
    expect(listed()).toHaveLength(59);
    expect(listed()).not.toContain('Customer 55');
    expect(opened()).toBe('Customer 55');
    // J goes on from where the answered chat stood, and K back from there.
    await press('j');
    expect(opened()).toBe('Customer 56');
    await answer(30);
    await press('k');
    expect(opened()).toBe('Customer 29');
  });

  it('keeps an answered chat off the list when a read from before the answer comes after it', async () => {
    await click(button('Customer 2.'));
    let arrive: () => void = () => undefined;
    server.hold = new Promise((done) => {
      arrive = done;
    });
    await act(async () => {
      document.dispatchEvent(new Event('visibilitychange'));
      await settled();
    });
    await answer(2);
    expect(listed()).not.toContain('Customer 2');
    await act(async () => {
      arrive();
      await settled();
    });
    expect(listed()).not.toContain('Customer 2');
    // The customer writes again: the next read brings the chat back.
    server.waiting = [...ALL];
    await act(async () => {
      document.dispatchEvent(new Event('visibilitychange'));
      await settled();
    });
    expect(listed()).toContain('Customer 2');
  });

  it('reads the whole list again, so a chat a colleague answered goes from anywhere in it', async () => {
    server.waiting = ALL.filter((_, i) => i !== 57);
    await act(async () => {
      document.dispatchEvent(new Event('visibilitychange'));
      await settled();
    });
    expect(server.reads.map((r) => r.limit)).toEqual([50, 10]);
    expect(listed()).toHaveLength(59);
    expect(listed()).not.toContain('Customer 58');
  });
});
