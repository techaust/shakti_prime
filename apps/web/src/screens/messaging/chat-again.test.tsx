// @vitest-environment jsdom
import type { ThreadViewDto, WhatsAppMessageDto } from '@shakti/contracts';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import en from '../../../messages/en.json';
import { acted, button, click, mount, unmount } from '../../testing/mount';
import { WAITING_POLL_MS } from './waiting';

// An open chat, in Messages, on a lead's page or on a customer's: what the customer writes next and
// what the assistant drafts for it come by themselves, and move nobody who reads elsewhere.

const reads = vi.hoisted(() => ({
  recheck: vi.fn<(input: unknown) => Promise<unknown>>(),
  load: vi.fn<(input: unknown) => Promise<unknown>>(),
}));
vi.mock('../../actions/messaging', () => ({
  loadThread: reads.load,
  recheckThread: reads.recheck,
  returnThread: vi.fn(),
  sendWhatsAppMessage: (...sent: unknown[]) => assistant.own(...sent),
  takeOverThread: vi.fn(),
}));
vi.mock('../../actions/agents', () => ({
  approveSuggestion: vi.fn(),
  editSuggestion: vi.fn(),
  rejectSuggestion: (...sent: unknown[]) => assistant.set(...sent),
}));
vi.mock('../../actions/files', () => ({}));
const assistant = vi.hoisted(() => ({
  draft: vi.fn<(input: unknown) => Promise<unknown>>(),
  set: vi.fn<(...sent: unknown[]) => Promise<unknown>>(),
  own: vi.fn<(...sent: unknown[]) => Promise<unknown>>(),
}));
vi.mock('../../actions/concierge', () => ({
  loadConciergeDraft: assistant.draft,
  recheckConciergeDraft: assistant.draft,
}));
vi.mock('../../actions/visits', () => ({
  loadThreadVisitOffers: vi.fn(() => Promise.resolve({ ok: true, data: { offers: [] } })),
}));
vi.mock('next/navigation', () => ({ useRouter: () => ({ push: vi.fn() }) }));

const { WhatsAppThread } = await import('./whatsapp-thread');

const ID = '01990000-0000-7000-8000-00000000d001';
const FIRST = 'How much is a 5 HP pump?';
const NEXT = 'And when can you come?';
const message = (n: number, body: string) =>
  ({
    id: `01990000-0000-7000-8000-00000000d10${String(n)}`,
    threadId: ID,
    direction: 'inbound',
    kind: 'text',
    templateName: null,
    templateParams: null,
    body,
    status: null,
    refusal: null,
    mediaSummary: null,
    isOffer: false,
    createdAt: `2030-03-05T10:0${String(n)}:00.000Z`,
  }) as unknown as WhatsAppMessageDto;
const chat = (...messages: WhatsAppMessageDto[]) =>
  ({
    thread: {
      id: ID,
      entityId: 1,
      number: '+919876540051',
      customerName: 'Sunita Meena',
      accountId: ID,
      windowOpen: false,
      optedOut: false,
      handledBy: 'people',
      lastInboundAt: messages[0]?.createdAt ?? null,
    },
    messages,
    nextCursor: null,
    holders: [],
    templates: [],
    canSend: false,
    assistantOn: false,
    offersHeld: false,
  }) as unknown as ThreadViewDto;

const before = chat(message(1, FIRST));
const screen = (view = before) => <WhatsAppThread entityId={1} threadId={ID} initial={view} />;
const pass = (ms: number) =>
  acted(() => {
    vi.advanceTimersByTime(ms);
  });
const text = () => document.body.textContent;

beforeEach(() => {
  vi.useFakeTimers();
  assistant.draft.mockResolvedValue({ ok: true, data: { draft: null } });
  assistant.set.mockResolvedValue({ ok: true, data: {} });
  assistant.own.mockResolvedValue({ ok: true, data: {} });
  reads.recheck.mockResolvedValue({ ok: true, data: chat(message(2, NEXT), message(1, FIRST)) });
});
afterEach(async () => {
  await unmount();
  vi.useRealTimers();
  reads.recheck.mockReset();
  for (const action of Object.values(assistant)) action.mockReset();
  vi.restoreAllMocks();
});

describe('a chat that stands open', () => {
  it('shows what the customer writes next, without a press', async () => {
    await mount(screen());
    expect(text()).not.toContain(NEXT);
    await pass(WAITING_POLL_MS);
    expect(reads.recheck).toHaveBeenCalledWith({ entityId: 1, threadId: ID });
    expect(text()).toContain(NEXT);
    expect(text()).toContain(FIRST);
  });

  it('is not read while the page is out of sight', async () => {
    const state = vi.spyOn(document, 'visibilityState', 'get').mockReturnValue('hidden');
    await mount(screen());
    await pass(3 * WAITING_POLL_MS);
    expect(reads.recheck).not.toHaveBeenCalled();
    state.mockRestore();
    await acted(() => {
      document.dispatchEvent(new Event('visibilitychange'));
    });
    expect(text()).toContain(NEXT);
  });
});

const open = (...messages: WhatsAppMessageDto[]) => {
  const view = chat(...messages);
  return {
    ...view,
    canSend: true,
    thread: { ...view.thread, windowOpen: true, windowOpenUntil: '2030-03-06T10:00:00.000Z' },
  } as ThreadViewDto;
};
/** A reply of one of our people. */
const reply = (n: number, over: object = {}) =>
  ({
    ...message(n, 'Our engineer comes on Friday.'),
    direction: 'outbound',
    status: 'queued',
    sentBy: ID,
    sentByName: 'Neha Saini',
    ...over,
  }) as WhatsAppMessageDto;
const draft = {
  itemId: '01990000-0000-7000-8000-00000000f001',
  body: 'Thank you for writing to us. How deep is the bore?',
  createdAt: '2030-03-05T10:01:20.000Z',
  decidable: true,
  visitEnded: false,
};
const box = () => document.querySelector('textarea') ?? new HTMLTextAreaElement();
const type = (words: string) =>
  acted(() => {
    // Past React's own copy of the value, so it hears a change.
    Object.getOwnPropertyDescriptor(HTMLTextAreaElement.prototype, 'value')?.set?.call(
      box(),
      words,
    );
    box().dispatchEvent(new Event('input', { bubbles: true }));
  });
const filed = () => {
  assistant.draft.mockResolvedValue({ ok: true, data: { draft } });
};

describe('the assistant’s draft on an open chat', () => {
  const asked = open(message(1, FIRST));

  it('comes though it was filed after the chat was read, with nothing new in the chat', async () => {
    reads.recheck.mockResolvedValue({ ok: true, data: asked });
    await mount(screen(asked));
    expect(box().value).toBe('');
    filed();
    await pass(WAITING_POLL_MS);
    expect(box().value).toBe(draft.body);
  });

  it.each([
    ['', [reply(2), message(1, FIRST)]],
    [
      ', also where the customer wrote again meanwhile',
      [message(3, NEXT), reply(2), message(1, FIRST)],
    ],
  ])('is set aside when the person has just answered in their own words%s', async (_, now) => {
    const read = { ok: true, data: open(...now) };
    reads.recheck.mockResolvedValue({ ok: true, data: asked });
    // The message comes into the open chat by itself, and the draft 1.5 seconds after it.
    await mount(screen(open()));
    await pass(WAITING_POLL_MS);
    expect(text()).toContain(FIRST);
    await pass(1_500);
    filed();
    assistant.set.mockImplementation(() => {
      assistant.draft.mockResolvedValue({ ok: true, data: { draft: null } });
      return Promise.resolve({ ok: true, data: {} });
    });
    await type('Our engineer comes on Friday.');
    reads.load.mockResolvedValue(read);
    reads.recheck.mockResolvedValue(read);
    await click(button(en.messaging.thread.send));
    await pass(0);
    expect(assistant.own).toHaveBeenCalledOnce();
    // The box is empty, so one more press sends nobody a second answer.
    expect(box().value).toBe('');
    expect(assistant.set.mock.calls[0]?.[0]).toEqual({ entityId: 1, itemId: draft.itemId });
    for (let i = 0; i < 3; i += 1) await pass(WAITING_POLL_MS);
    expect(box().value).toBe('');
    expect(assistant.set).toHaveBeenCalledOnce();
  });

  it('is not offered, and is left to its person, where a colleague has answered', async () => {
    const answered = open(reply(2), message(1, FIRST));
    reads.recheck.mockResolvedValue({ ok: true, data: answered });
    filed();
    await mount(screen(answered));
    await pass(WAITING_POLL_MS);
    expect(box().value).toBe('');
    expect(assistant.set).not.toHaveBeenCalled();
  });
});

describe('a message that comes by itself', () => {
  /** Draws the last message of before at this height of the page, the page's own height being 768. */
  const lastAt = (top: number) => {
    const jump = vi.spyOn(Element.prototype, 'scrollIntoView').mockImplementation(() => undefined);
    vi.spyOn(Element.prototype, 'getBoundingClientRect').mockReturnValue(
      new DOMRect(0, top, 300, 40),
    );
    return jump;
  };

  it('is brought into sight where the last message stood in sight', async () => {
    await mount(screen());
    const jump = lastAt(400);
    await pass(WAITING_POLL_MS);
    expect(text()).toContain(NEXT);
    expect(jump).toHaveBeenCalledOnce();
  });

  it('moves nobody who reads elsewhere on the page', async () => {
    await mount(screen());
    const jump = lastAt(1_200);
    await pass(WAITING_POLL_MS);
    expect(text()).toContain(NEXT);
    expect(jump).not.toHaveBeenCalled();
  });

  it('is brought into sight wherever the person is when it is their own reply', async () => {
    reads.load.mockResolvedValue({ ok: true, data: open(reply(2), message(1, FIRST)) });
    await mount(screen(open(message(1, FIRST))));
    const jump = lastAt(1_200);
    await type('Our engineer comes on Friday.');
    await click(button(en.messaging.thread.send));
    await pass(0);
    expect(jump).toHaveBeenCalledOnce();
  });
});
