// @vitest-environment jsdom
import type { ChatDto, ChatPageDto, ThreadViewDto } from '@shakti/contracts';
import { NextIntlClientProvider } from 'next-intl';
import { act, useSyncExternalStore } from 'react';
import { createRoot, type Root } from 'react-dom/client';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import en from '../../../messages/en.json';

// Messages in a page of its own (jsdom), with a list longer than one read of it: 60 chats wait, and
// a stand-in for the server answers from the ones still waiting.

const server = vi.hoisted(() => ({
  /** The chats waiting, the longest wait first. */
  waiting: [] as ChatDto[],
  /** Every read of the list: what it asked for. */
  reads: [] as { limit?: number; cursor?: string }[],
  /** What the next read waits for before its answer arrives. */
  hold: undefined as Promise<void> | undefined,
}));

const page = (rawInput: unknown): Promise<{ ok: true; data: ChatPageDto }> => {
  const input = rawInput as { limit?: number; cursor?: string };
  server.reads.push(input);
  const limit = input.limit ?? 25;
  const from = server.waiting.findIndex((t) => t.id === input.cursor) + 1;
  const items = server.waiting.slice(from, from + limit);
  const more = server.waiting.length > from + limit;
  const answer = {
    ok: true,
    data: { items, nextCursor: more ? (items.at(-1)?.id ?? null) : null, waiting: null },
  } as const;
  const hold = server.hold;
  server.hold = undefined;
  return hold === undefined ? Promise.resolve(answer) : hold.then(() => answer);
};

vi.mock('../../actions/messaging', () => ({
  listChats: page,
  recheckChats: page,
  loadThread: ({ threadId }: { threadId: string }) =>
    Promise.resolve({ ok: true, data: view(threadId) }),
  recheckThread: ({ threadId }: { threadId: string }) =>
    Promise.resolve({ ok: true, data: view(threadId) }),
  sendWhatsAppMessage: ({ threadId }: { threadId: string }) => {
    server.waiting = server.waiting.filter((t) => t.id !== threadId);
    return Promise.resolve({ ok: true, data: {} });
  },
  takeOverThread: vi.fn(),
  returnThread: vi.fn(),
}));
vi.mock('../../actions/files', () => ({}));
vi.mock('../../actions/agents', () => ({
  approveSuggestion: vi.fn(),
  editSuggestion: vi.fn(),
  rejectSuggestion: vi.fn(),
}));
vi.mock('../concierge/draft-line', () => ({
  useDraft: () => ({
    draft: null,
    drop: () => undefined,
    failure: undefined,
    read: () => undefined,
  }),
}));
// The address holds the open chat, as the page's router reads it.
vi.mock('next/navigation', () => ({
  useRouter: () => ({ push: vi.fn() }),
  useSearchParams: () =>
    new URLSearchParams(
      useSyncExternalStore(
        (told) => {
          addresses.add(told);
          return () => addresses.delete(told);
        },
        () => window.location.search,
      ),
    ),
}));
vi.mock('../concierge/visit-offers', () => ({ VisitOffersLine: () => null }));

const addresses = new Set<() => void>();
for (const way of ['pushState', 'replaceState'] as const) {
  const go = window.history[way].bind(window.history);
  window.history[way] = (...to) => {
    go(...to);
    for (const told of addresses) told();
  };
}

// The open chat comes beside the page's own code.
await import('./whatsapp-thread');
const { MessagesScreen } = await import('./messages-screen');

/** The nth chat of the list, the longest wait first. */
const chat = (n: number): ChatDto => ({
  id: `01990000-0000-7000-8000-00000000${String(1_000 + n)}`,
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
  lastInboundAt: new Date(Date.UTC(2030, 2, 5, 10, n)).toISOString(),
  lastWords: null,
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
  // As wide as the list and a chat beside it need.
  vi.stubGlobal('matchMedia', () => ({
    matches: true,
    addEventListener: () => undefined,
    removeEventListener: () => undefined,
  }));
  window.history.replaceState(null, '', '/messages');
  host = document.createElement('div');
  document.body.append(host);
  root = createRoot(host);
  await act(async () => {
    root.render(
      <NextIntlClientProvider locale="en" messages={en} timeZone="Asia/Kolkata">
        <MessagesScreen
          view="waiting"
          initial={{ items: ALL.slice(0, 50), nextCursor: ALL[49]?.id ?? null, waiting: 60 }}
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
  vi.unstubAllGlobals();
});

async function settled(): Promise<void> {
  // A chat's code comes beside the page's own.
  for (let i = 0; i < 5; i += 1) await new Promise((resolve) => setTimeout(resolve, 5));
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
  [...host.querySelectorAll(`[aria-label="${en.messaging.list.waiting}"] li button`)].map(
    (row) => /Customer \d+/.exec(row.textContent)?.[0],
  );
/** The customer whose chat stands open. */
const opened = () => /Customer \d+/.exec(host.querySelector('h2')?.textContent ?? '')?.[0];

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

describe('Messages, with a chat whose customer was erased', () => {
  it('says that the words were erased, and still says of a chat with its number what came', async () => {
    const told = async (number: string | null) => {
      const last = { ...chat(1), number, customerName: null, needsReply: false };
      const items = [{ ...last, lastWords: { text: null, hasFile: false, fileKind: null } }];
      await act(async () => {
        root.render(
          <NextIntlClientProvider locale="en" messages={en} timeZone="Asia/Kolkata">
            <MessagesScreen
              key={number}
              view="all"
              initial={{ items, nextCursor: null, waiting: 0 }}
              companies={{ 1: 'Shakti Supreme' }}
            />
          </NextIntlClientProvider>,
        );
        await settled();
      });
      return host.textContent;
    };
    const { sentFile, thread } = en.messaging;
    const erased = await told(null);
    expect(erased).toContain(thread.numberRemoved);
    expect(erased).toContain(thread.wordsErased);
    expect(erased).not.toContain(sentFile);
    const whole = await told('+919800000191');
    expect(whole).toContain(sentFile);
    expect(whole).not.toContain(thread.wordsErased);
  });
});
