// @vitest-environment jsdom
import type {
  AskConversationDetailDto,
  AskConversationDto,
  AskMessageDto,
  AskStreamEvent,
} from '@shakti/contracts';
import { afterEach, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest';
import en from '../../../messages/en.json';
import { acted, button, click, heldAction, mount, settled, unmount } from '../../testing/mount';
import { AskScreen } from './ask-screen';

// The open conversation, the page's address and an answer that comes late (F6): what is shown and
// what the address names are always one conversation.

const actions = vi.hoisted(() => ({
  deleteAskConversation: vi.fn(),
  listAskConversations: vi.fn(),
  readAskConversation: vi.fn(),
}));
vi.mock('../../actions/ask', () => actions);
vi.mock('next/navigation', () => import('../../testing/navigation'));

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
const heading = () => document.querySelector('h1')?.textContent;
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
  await acted(() => {
    const value = Object.getOwnPropertyDescriptor(HTMLTextAreaElement.prototype, 'value');
    value?.set?.call(box(), words);
    box().dispatchEvent(new Event('input', { bubbles: true }));
  });
}

async function ask(words: string): Promise<void> {
  await type(words);
  await click(button(en.ask.composer.askButton));
}

/** Opens More and chooses to delete; the menu and the question load when first used. */
async function askToDelete(): Promise<void> {
  const more = document.querySelector<HTMLElement>(`[aria-label="${en.ask.more}"]`);
  if (more === null) throw new Error('no More button');
  await acted(() => {
    more.focus();
    more.dispatchEvent(new KeyboardEvent('keydown', { key: 'Enter', bubbles: true }));
    more.click();
  });
  const item = await vi.waitFor(() => {
    const found = document.querySelector<HTMLElement>('[role="menuitem"]');
    if (found === null) throw new Error('no menu');
    return found;
  });
  await click(item);
  await vi.waitFor(() => button(en.ask.delete.deleteForGood));
}

const choose = (title: string) =>
  click(
    [...document.querySelectorAll('nav[aria-label="Earlier questions"] button')].find((b) =>
      b.textContent.startsWith(title),
    ) as HTMLElement,
  );

let route: ReturnType<typeof heldAction>;

// An answer's own part loads when one is shown; here it is there at once.
beforeAll(() => import('./ask-turn'));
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
    await click(button(en.ask.newQuestion));
    await route.answer(0, answerIn(A, 'Leads'));
    await settled();
    expect(heading()).toBe(en.ask.newTitle);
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
    expect(document.querySelector('nav[aria-label="Earlier questions"]')?.textContent).toContain(
      'Stock',
    );
    expect(address()).toBe(`/ask?conversation=${B}`);
  });

  it('opens a new conversation when the address names none', async () => {
    window.history.replaceState(null, '', '/ask');
    await mount(screen(detail(A, 'Leads')));
    await settled();
    expect(heading()).toBe(en.ask.newTitle);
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
    await ask('Which leads?');
    await read.answer(0, { ok: true, data: detail(B, 'Stock') });
    await settled();
    expect(heading()).toBe('Which leads?');
  });
});

describe('a conversation of Ask deleted', () => {
  let removal: ReturnType<typeof heldAction>;

  /** Opens Leads and asks to delete it; the answer is the test's to give. */
  async function deleteLeads(): Promise<void> {
    removal = heldAction();
    actions.deleteAskConversation.mockImplementation(removal.action);
    window.history.replaceState(null, '', `/ask?conversation=${A}`);
    await mount(screen(detail(A, 'Leads')));
    await askToDelete();
    await click(button(en.ask.delete.deleteForGood));
    expect(removal.action.mock.calls[0]?.[0]).toEqual({ conversationId: A });
  }
  const deleted = async () => {
    await removal.answer(0, { ok: true, data: { conversationId: A } });
    await settled();
  };
  const listed = () =>
    document.querySelector('nav[aria-label="Earlier questions"] ul')?.textContent ?? '';

  it('gives its place to a new one, in the address too, when nothing else was done', async () => {
    await deleteLeads();
    await deleted();
    expect(heading()).toBe(en.ask.newTitle);
    expect(address()).toBe('/ask');
    expect(listed()).not.toContain('Leads');
    expect(listed()).toContain('Stock');
    expect(document.body.textContent).toContain(en.ask.delete.done);
  });

  it('leaves the conversation chosen meanwhile, its question and the address alone', async () => {
    await deleteLeads();
    await choose('Stock');
    await settled();
    await type('How many pumps?');
    await askToDelete();
    await deleted();
    expect(heading()).toBe('Stock');
    expect(box().value).toBe('How many pumps?');
    expect(address()).toBe(`/ask?conversation=${B}`);
    expect(listed()).not.toContain('Leads');
    // Named, so nobody reads it as the one on the screen, whose own question still stands.
    expect(document.body.textContent).toContain('The question “Leads” is deleted.');
    expect(document.body.textContent).toContain(en.ask.delete.title);
  });

  it('gives way to the conversation still being read when the answer comes', async () => {
    const read = heldAction();
    actions.readAskConversation.mockImplementation(read.action);
    await deleteLeads();
    await choose('Stock');
    await deleted();
    await read.answer(0, { ok: true, data: detail(B, 'Stock') });
    await settled();
    expect(heading()).toBe('Stock');
    expect(address()).toBe(`/ask?conversation=${B}`);
  });

  it('leaves a new conversation begun meanwhile, and the answer it waits for', async () => {
    await deleteLeads();
    await click(button(en.ask.newQuestion));
    await ask('Which stock is low?');
    await deleted();
    await route.answer(0, answerIn(B, 'Stock'));
    await settled();
    expect(heading()).toBe('Stock');
    expect(document.querySelectorAll('article')).toHaveLength(1);
    expect(address()).toBe(`/ask?conversation=${B}`);
    expect(listed()).not.toContain('Leads');
  });

  it('goes although a question was asked in it meanwhile, and does not come back', async () => {
    await deleteLeads();
    await ask('And now?');
    await deleted();
    expect(heading()).toBe(en.ask.newTitle);
    await route.answer(0, answerIn(A, 'Leads'));
    await settled();
    expect(heading()).toBe(en.ask.newTitle);
    expect(address()).toBe('/ask');
    expect(listed()).not.toContain('Leads');
  });

  it('does not open again from a read of it that comes after', async () => {
    const read = heldAction();
    actions.readAskConversation.mockImplementation(read.action);
    await deleteLeads();
    await choose('Leads');
    await deleted();
    await read.answer(0, { ok: true, data: detail(A, 'Leads') });
    await settled();
    expect(heading()).toBe(en.ask.newTitle);
    expect(address()).toBe('/ask');
  });

  it('leaves everything as it was when it fails', async () => {
    await deleteLeads();
    await removal.answer(0, { ok: false, error: 'internal' });
    await settled();
    expect(heading()).toBe('Leads');
    expect(document.querySelectorAll('article')).toHaveLength(1);
    expect(address()).toBe(`/ask?conversation=${A}`);
    expect(listed()).toContain('Leads');
    expect(document.body.textContent).toContain(en.ask.delete.title);
  });
});

describe('a question on its way', () => {
  it('leaves the box, is the heading, and its steps and its answer are said aloud', async () => {
    let send: ReadableStreamDefaultController<Uint8Array> | undefined;
    const body = new ReadableStream<Uint8Array>({ start: (c) => void (send = c) });
    window.history.replaceState(null, '', '/ask');
    await mount(screen());
    await ask('Which leads?');
    expect(box().value).toBe('');
    expect(heading()).toBe('Which leads?');
    await route.answer(0, new Response(body));
    const line = (event: AskStreamEvent) =>
      send?.enqueue(new TextEncoder().encode(`${JSON.stringify(event)}\n`));
    const said = () => [...document.querySelectorAll('[role="status"]')].map((s) => s.textContent);
    line({ type: 'lookup', lookup: 'list_leads' });
    await settled();
    expect(said()).toContain(en.ask.lookup.list_leads);
    line({
      type: 'answer',
      turn: { conversation: conversation(A, 'Leads'), message: message(A, 'Which leads?') },
      sources: [],
    });
    send?.close();
    await settled();
    expect(said()).toContain('The answer: Answer to Which leads?');
    // The focus is where the person left it.
    expect(document.activeElement?.tagName).toBe('BUTTON');
  });

  it('comes back to the box when it fails, unless the next one is being typed there', async () => {
    await mount(screen());
    await ask('Which leads?');
    await route.answer(0, Response.json({ error: { code: 'rate_limited' } }, { status: 429 }));
    await settled();
    expect(box().value).toBe('Which leads?');
    await ask('Which leads?');
    await type('And the orders?');
    await route.answer(1, Response.json({ error: { code: 'rate_limited' } }, { status: 429 }));
    await settled();
    expect(box().value).toBe('And the orders?');
  });

  it('one of the questions to begin with is asked as it stands', async () => {
    window.history.replaceState(null, '', '/ask');
    await mount(
      <AskScreen
        initial={{ conversations: [], nextCursor: null }}
        companyNames={{ 1: 'Shakti Supreme' }}
        start={['leadsByStage']}
      />,
    );
    await click(button(en.ask.start.leadsByStage));
    const [, sent] = route.action.mock.calls[0] as [string, { body: string }];
    expect(JSON.parse(sent.body)).toEqual({
      conversationId: null,
      question: en.ask.start.leadsByStage,
    });
  });
});
