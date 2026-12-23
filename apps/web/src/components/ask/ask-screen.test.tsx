// @vitest-environment jsdom
import type {
  AskConversationDetailDto,
  AskConversationDto,
  AskMessageDto,
  AskStreamEvent,
} from '@shakti/contracts';
import { act } from 'react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import en from '../../../messages/en.json';
import { button, click, heldAction, mount, settled, unmount } from '../../testing/mount';
import { AskScreen } from './ask-screen';

// The open conversation, the page's address and an answer that comes late (F6): what is shown and
// what the address names are always one conversation.

const actions = vi.hoisted(() => ({
  deleteAskConversation: vi.fn(),
  listAskConversations: vi.fn(),
  readAskConversation: vi.fn(),
}));
vi.mock('../../actions/ask', () => actions);

const A = '01990000-0000-7000-8000-00000000000a';
const B = '01990000-0000-7000-8000-00000000000b';

const conversation = (id: string, title: string): AskConversationDto => ({
  id,
  entityId: 1,
  entityIds: [1],
  title,
  createdAt: '2026-11-30T06:00:00.000Z',
  updatedAt: '2026-11-30T06:30:00.000Z',
});
const message = (conversationId: string, question: string): AskMessageDto => ({
  // Each question of these tests is asked once, so it names its message.
  id: question,
  conversationId,
  question,
  answer: `Answer to ${question}`,
  outcome: 'answered',
  unsourced: 0,
  cited: [],
  createdAt: '2026-11-30T06:30:00.000Z',
});
const detail = (id: string, title: string): AskConversationDetailDto => ({
  conversation: conversation(id, title),
  messages: [message(id, `${title} first`)],
  sources: [],
});

/** The answer the route's stream ends with. */
const answerIn = (id: string, title: string): Response =>
  new Response(
    `${JSON.stringify({
      type: 'answer',
      turn: { conversation: conversation(id, title), message: message(id, `${title} late`) },
      sources: [],
    } satisfies AskStreamEvent)}\n`,
  );

const list = [conversation(A, 'Leads'), conversation(B, 'Stock')];
const address = () => `${window.location.pathname}${window.location.search}`;
const heading = () => document.getElementById('ask-open')?.textContent;
const box = () => document.querySelector('textarea') ?? document.createElement('textarea');

function screen(open?: AskConversationDetailDto, conversations = list) {
  return (
    <AskScreen
      initial={{ conversations, nextCursor: null }}
      asked={open?.conversation.id}
      initialOpen={open}
      companyNames={{ 1: 'Shakti Supreme' }}
    />
  );
}

async function type(words: string): Promise<void> {
  await act(() => {
    const value = Object.getOwnPropertyDescriptor(HTMLTextAreaElement.prototype, 'value');
    value?.set?.call(box(), words);
    box().dispatchEvent(new Event('input', { bubbles: true }));
  });
}

async function ask(words: string): Promise<void> {
  await type(words);
  await click(button(en.ask.composer.askButton));
}

const choose = (title: string) =>
  click(
    [...document.querySelectorAll('nav button')].find((b) =>
      b.textContent.startsWith(title),
    ) as HTMLElement,
  );

let route: ReturnType<typeof heldAction>;

beforeEach(() => {
  route = heldAction();
  vi.stubGlobal('fetch', route.action);
  actions.readAskConversation.mockImplementation(({ conversationId }: { conversationId: string }) =>
    Promise.resolve({
      ok: true,
      data: detail(conversationId, conversationId === A ? 'Leads' : 'Stock'),
    }),
  );
});

afterEach(async () => {
  await settled();
  await unmount();
  vi.unstubAllGlobals();
  vi.clearAllMocks();
  window.history.replaceState(null, '', '/');
});

describe('an answer of Ask that comes late', () => {
  it('is shown, and named in the address, in the conversation it was asked in', async () => {
    window.history.replaceState(null, '', `/ask?conversation=${A}`);
    await mount(screen(detail(A, 'Leads')));
    await ask('And now?');
    await route.answer(0, answerIn(A, 'Leads'));
    await settled();
    expect(document.querySelectorAll('article')).toHaveLength(2);
    expect(box().value).toBe('');
    expect(address()).toBe(`/ask?conversation=${A}`);
  });

  it('leaves the conversation chosen meanwhile, what is typed there and the address alone', async () => {
    window.history.replaceState(null, '', `/ask?conversation=${A}`);
    await mount(screen(detail(A, 'Leads')));
    await ask('And now?');
    await choose('Stock');
    await settled();
    await type('How many pumps?');
    await route.answer(0, answerIn(A, 'Leads'));
    await settled();
    expect(heading()).toBe('Stock');
    expect(document.querySelectorAll('article')).toHaveLength(1);
    expect(box().value).toBe('How many pumps?');
    expect(address()).toBe(`/ask?conversation=${B}`);
  });

  it('stays out of a new conversation begun meanwhile', async () => {
    window.history.replaceState(null, '', '/ask');
    await mount(screen());
    await ask('Which leads?');
    await click(button(en.ask.conversations.newConversation));
    await route.answer(0, answerIn(A, 'Leads'));
    await settled();
    expect(heading()).toBe(en.ask.conversations.newConversation);
    expect(address()).toBe('/ask');
  });

  it('leaves the address alone once the person has left, on Ask again or anywhere else', async () => {
    window.history.replaceState(null, '', `/ask?conversation=${A}`);
    await mount(screen(detail(A, 'Leads')));
    await ask('And now?');
    await unmount();
    window.history.replaceState(null, '', `/ask?conversation=${B}`);
    await mount(screen(detail(B, 'Stock')));
    await route.answer(0, answerIn(A, 'Leads'));
    await settled();
    expect(heading()).toBe('Stock');
    expect(address()).toBe(`/ask?conversation=${B}`);
  });
});

describe('Ask shown again by Back, as the server first read it', () => {
  it('opens the conversation the address names, and lists it', async () => {
    window.history.replaceState(null, '', `/ask?conversation=${B}`);
    await mount(screen(undefined, [conversation(A, 'Leads')]));
    await settled();
    expect(actions.readAskConversation).toHaveBeenCalledExactlyOnceWith({ conversationId: B });
    expect(heading()).toBe('Stock');
    expect(document.querySelector('nav')?.textContent).toContain('Stock');
    expect(address()).toBe(`/ask?conversation=${B}`);
  });

  it('opens a new conversation when the address names none', async () => {
    window.history.replaceState(null, '', '/ask');
    await mount(screen(detail(A, 'Leads')));
    await settled();
    expect(heading()).toBe(en.ask.conversations.newConversation);
  });

  it('reads nothing again when the address names what the server read', async () => {
    window.history.replaceState(null, '', `/ask?conversation=${A}`);
    await mount(screen(detail(A, 'Leads')));
    await settled();
    expect(actions.readAskConversation).not.toHaveBeenCalled();
  });

  it('gives way to a person who has begun something else', async () => {
    const read = heldAction();
    actions.readAskConversation.mockImplementation(read.action);
    window.history.replaceState(null, '', `/ask?conversation=${B}`);
    await mount(screen());
    await click(button(en.ask.conversations.newConversation));
    await read.answer(0, { ok: true, data: detail(B, 'Stock') });
    await settled();
    expect(heading()).toBe(en.ask.conversations.newConversation);
    expect(address()).toBe('/ask');
  });
});
