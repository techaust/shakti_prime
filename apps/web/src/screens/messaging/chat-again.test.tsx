// @vitest-environment jsdom
import type { ThreadViewDto, WhatsAppMessageDto } from '@shakti/contracts';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { acted, again, mount, unmount } from '../../testing/mount';
import { WAITING_POLL_MS } from './waiting';

// An open chat that no list beside it speaks for: in Answered today once its row has gone, and on a
// lead's or a customer's page. What the customer writes next comes by itself.

const reads = vi.hoisted(() => ({
  recheck: vi.fn<(input: unknown) => Promise<unknown>>(),
  load: vi.fn<(input: unknown) => Promise<unknown>>(),
}));
vi.mock('../../actions/messaging', () => ({
  loadThread: reads.load,
  recheckThread: reads.recheck,
  returnThread: vi.fn(),
  sendWhatsAppMessage: vi.fn(),
  takeOverThread: vi.fn(),
}));
vi.mock('../../actions/agents', () => ({
  approveSuggestion: vi.fn(),
  editSuggestion: vi.fn(),
  rejectSuggestion: vi.fn(),
}));
vi.mock('../../actions/files', () => ({}));
vi.mock('../../actions/concierge', () => ({ loadConciergeDraft: vi.fn() }));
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
const screen = (heardAt?: string | null) => (
  <WhatsAppThread
    entityId={1}
    threadId={ID}
    initial={before}
    {...(heardAt === undefined ? {} : { heardAt })}
  />
);
const pass = (ms: number) =>
  acted(() => {
    vi.advanceTimersByTime(ms);
  });
const text = () => document.body.textContent;

beforeEach(() => {
  vi.useFakeTimers();
  reads.recheck.mockResolvedValue({ ok: true, data: chat(message(2, NEXT), message(1, FIRST)) });
});
afterEach(async () => {
  await unmount();
  vi.useRealTimers();
  reads.recheck.mockReset();
});

describe('a chat no list speaks for', () => {
  it('shows what the customer writes next, without a press', async () => {
    await mount(screen());
    expect(text()).not.toContain(NEXT);
    await pass(WAITING_POLL_MS);
    expect(reads.recheck).toHaveBeenCalledWith({ entityId: 1, threadId: ID });
    expect(text()).toContain(NEXT);
    expect(text()).toContain(FIRST);
  });

  it('is read again from the moment its row leaves the list beside it', async () => {
    const heardAt = before.thread.lastInboundAt;
    await mount(screen(heardAt));
    await pass(3 * WAITING_POLL_MS);
    expect(reads.recheck).not.toHaveBeenCalled();
    await again(screen());
    await pass(WAITING_POLL_MS);
    expect(text()).toContain(NEXT);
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
