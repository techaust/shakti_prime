// @vitest-environment jsdom
import type { InboxItemDto } from '@shakti/contracts';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import en from '../../../messages/en.json';
import {
  acted,
  button,
  click,
  heldAction,
  mount,
  press,
  settled,
  unmount,
} from '../../testing/mount';
import { InboxScreen } from './inbox-screen';

// A drafted reply says when the customer has written again since (docs/runs/phase7/fu-told-before.md
// point 1): on its card, in the question a key asks about it and in the Edit dialog, for a message
// that was there when the page was read and for one that comes while any of the three is open.

const actions = vi.hoisted(() => ({
  approveSuggestion: vi.fn(),
  completeRoutedWork: vi.fn(),
  dismissSuggestion: vi.fn(),
  editSuggestion: vi.fn(),
  listInbox: vi.fn(),
  recheckAnsweredMessages: vi.fn(),
  rejectSuggestion: vi.fn(),
}));
vi.mock('../../actions/agents', () => actions);
vi.mock('next/navigation', () => ({ useRouter: () => ({ push: vi.fn(), refresh: vi.fn() }) }));

const words = en.agents.inbox;
const id = (n: number) => `01990000-0000-7000-8000-${n.toString(16).padStart(12, '0')}`;
const THREAD = id(0x70);

type Answers = NonNullable<InboxItemDto['answers']>;
const asked: Answers = {
  threadId: THREAD,
  body: 'Is the 5 HP pump in stock?',
  sentAt: '2026-11-30T06:00:00.000Z',
  wroteAgainAt: null,
};
const since = (wroteAgainAt: string): Answers => ({ ...asked, wroteAgainAt });
const EARLIER = '2026-11-30T07:00:00.000Z';
const LATER = '2026-11-30T08:15:00.000Z';
const sentence = (when: string) =>
  `The customer has written again since, 30-11-2026 ${when}. Read the chat before you send this.`;
const AGAIN = 'The customer has written again since';

function reply(n: number, answers: Answers | null, over: Partial<InboxItemDto> = {}): InboxItemDto {
  return {
    id: id(n),
    entityId: 2,
    kind: 'agent_suggestion',
    agent: 'agent:concierge',
    actionType: 'messaging.reply.send',
    autonomy: 'needs_approval',
    subjectType: 'account',
    subjectId: id(n + 0x20),
    subjectName: `Customer ${String(n)}`,
    accountId: id(n + 0x20),
    assigneeId: null,
    refusalReason: null,
    visitEnded: false,
    project: null,
    answers,
    summary: [],
    fields: [{ name: 'body', kind: 'text', value: 'It is in stock.', maxLength: 600 }],
    segment: null,
    note: null,
    consentChannel: null,
    createdAt: '2026-11-30T06:30:00.000Z',
    ...over,
  };
}

let reads: ReturnType<typeof heldAction>;
let visibility: DocumentVisibilityState;
/** The page's answer to its `call`-th read again: what each reply answers now. */
const answerRead = (
  call: number,
  now: Record<number, Answers | null>,
  ended: readonly number[] = [],
) =>
  reads.answer(call, {
    ok: true,
    data: Object.entries(now).map(([n, answers]) => ({
      id: id(Number(n)),
      answers,
      visitEnded: ended.includes(Number(n)),
    })),
  });

const open = (items: InboxItemDto[]) =>
  mount(
    <InboxScreen initial={{ items, nextCursor: null }} companies={{ 2: 'Shakti Motor Pumps' }} />,
  );
const card = (n: number): HTMLElement =>
  document.querySelector<HTMLElement>(`li[aria-labelledby="inbox-item-${id(n)}"]`) ??
  document.createElement('li');
const dialog = (): Promise<HTMLElement> =>
  vi.waitFor(async () => {
    await settled();
    const shown = document.querySelector<HTMLElement>('[role="dialog"]');
    if (shown === null) throw new Error('no dialog is open');
    return shown;
  });
async function ask(n: number, key: string): Promise<HTMLElement> {
  await acted(() => {
    card(n).focus();
  });
  await press(key);
  return dialog();
}
/** The time between two reads passes. */
const poll = () =>
  acted(() => {
    vi.advanceTimersByTime(15_000);
  });
const read = () => actions.recheckAnsweredMessages.mock.calls.length;

beforeEach(() => {
  vi.useFakeTimers({ toFake: ['setInterval', 'clearInterval'] });
  reads = heldAction();
  actions.recheckAnsweredMessages.mockImplementation(reads.action);
  visibility = 'visible';
  vi.spyOn(document, 'visibilityState', 'get').mockImplementation(() => visibility);
});
afterEach(async () => {
  await settled();
  await unmount();
  vi.useRealTimers();
  vi.restoreAllMocks();
  vi.clearAllMocks();
});

describe('a drafted reply whose customer has written again', () => {
  it('says when on its card, with the way to the chat, and only on that card', async () => {
    await open([reply(1, since(EARLIER)), reply(2, asked)]);
    expect(card(1).textContent).toContain(sentence('12:30'));
    expect(card(1).querySelector(`time[datetime="${EARLIER}"]`)).not.toBeNull();
    const link = [...card(1).querySelectorAll('a')].find((a) => a.textContent === words.openChat);
    expect(link?.getAttribute('href')).toBe(`/messages?company=2&thread=${THREAD}`);
    expect(card(2).textContent).not.toContain(AGAIN);
    expect(card(2).textContent).not.toContain(words.openChat);
  });

  it('says so in the question a key asks', async () => {
    await open([reply(1, since(EARLIER)), reply(2, asked)]);
    const question = await ask(1, 'a');
    expect(question.textContent).toContain(sentence('12:30'));
    expect(question.querySelector('a')?.textContent).toBe(words.openChat);
    // Approving is not refused.
    expect(button(words.approve, question).disabled).toBe(false);
    await click(button(en.common.cancel, question));
    await settled();
    expect((await ask(2, 'a')).textContent).not.toContain(AGAIN);
  });

  it('says so in the Edit dialog, whose chat opens beside the words being written', async () => {
    await open([reply(1, since(EARLIER))]);
    const edit = await ask(1, 'e');
    expect(edit.textContent).toContain(sentence('12:30'));
    const link = edit.querySelector('a');
    expect(link?.getAttribute('target')).toBe('_blank');
    expect(link?.textContent).toBe(`${words.openChat}${words.newTab}`);
  });
});

describe('a message that comes after the page was read', () => {
  it('marks the card at the next read, and no card leaves or comes back', async () => {
    await open([reply(1, asked), reply(2, asked)]);
    expect(read()).toBe(0);
    await poll();
    expect(read()).toBe(1);
    // The read holds a reply filed since, and no longer holds the second one.
    await answerRead(0, { 1: since(EARLIER), 3: asked });
    expect(card(1).textContent).toContain(sentence('12:30'));
    expect(document.querySelectorAll('li')).toHaveLength(2);
    expect(card(2).textContent).not.toContain(AGAIN);
  });

  it('is said in the question already open, and read out there', async () => {
    await open([reply(1, asked)]);
    const question = await ask(1, 'a');
    // Asked again at once: the page may have been read a while ago.
    expect(read()).toBe(1);
    const status = question.querySelector('[role="status"]');
    expect(status?.textContent).toBe('');
    // Out of sight and still there for a screen reader: one not displayed would come with its words.
    expect(status?.className).toBe('sr-only');
    await answerRead(0, { 1: since(EARLIER) });
    expect(status?.textContent).toContain(sentence('12:30'));
    expect(status?.className).toBe('');
    await poll();
    await answerRead(1, { 1: since(LATER) });
    expect(status?.textContent).toContain(sentence('13:45'));
  });

  it('is said in the Edit dialog already open, and the words typed there stay', async () => {
    await open([reply(1, asked)]);
    const edit = await ask(1, 'e');
    const box = edit.querySelector('textarea') ?? document.createElement('textarea');
    await acted(() => {
      box.value = 'Yes, two of them.';
    });
    await answerRead(0, { 1: since(EARLIER) });
    expect(edit.querySelector('[role="status"]')?.textContent).toContain(sentence('12:30'));
    expect(edit.querySelector('textarea')?.value).toBe('Yes, two of them.');
  });

  it('shows on coming back to the page, which asks nothing while it is out of view', async () => {
    await open([reply(1, asked)]);
    visibility = 'hidden';
    await poll();
    expect(read()).toBe(0);
    visibility = 'visible';
    await acted(() => {
      document.dispatchEvent(new Event('visibilitychange'));
    });
    expect(read()).toBe(1);
    await answerRead(0, { 1: since(EARLIER) });
    expect(card(1).textContent).toContain(sentence('12:30'));
  });

  it('shows as soon as the signal returns, without waiting for the next read', async () => {
    await open([reply(1, asked)]);
    await acted(() => {
      window.dispatchEvent(new Event('online'));
    });
    expect(read()).toBe(1);
    await answerRead(0, { 1: since(EARLIER) });
    expect(card(1).textContent).toContain(sentence('12:30'));
  });

  it('is not lost to an older read that answers late, nor to one that fails', async () => {
    await open([reply(1, asked)]);
    await poll();
    await poll();
    await answerRead(1, { 1: since(LATER) });
    await answerRead(0, { 1: asked });
    expect(card(1).textContent).toContain(sentence('13:45'));
    await poll();
    await reads.answer(2, { ok: false, error: 'internal' });
    expect(card(1).textContent).toContain(sentence('13:45'));
    expect(document.querySelector('[role="alert"]')).toBeNull();
  });

  it('takes the whole chat off a card once the person may no longer read it', async () => {
    await open([reply(1, since(EARLIER))]);
    await poll();
    await answerRead(0, { 1: null });
    expect(card(1).textContent).not.toContain(AGAIN);
    expect(card(1).textContent).not.toContain(words.answers);
  });

  it('is asked for only while a drafted reply is listed, and at once only for one opened', async () => {
    const task = reply(1, null, { agent: 'agent:copilot', actionType: 'crm.task.create' });
    await open([task]);
    await poll();
    expect(read()).toBe(0);
    await unmount();
    await open([task, reply(2, asked)]);
    await ask(1, 'a');
    expect(read()).toBe(0);
  });
});

describe('a drafted reply about a visit whose project ends while its card is open', () => {
  it('leaves the card only to be rejected, says why, and no older read takes that back', async () => {
    await open([reply(1, asked), reply(2, asked)]);
    expect(card(1).textContent).toContain(words.approve);
    await poll();
    await poll();
    await answerRead(1, { 1: asked, 2: asked }, [1]);
    await answerRead(0, { 1: asked, 2: asked });
    expect(card(1).textContent).toContain(words.visitEnded);
    expect(card(1).querySelector('[aria-keyshortcuts="A"]')).toBeNull();
    expect(card(1).querySelector('[aria-keyshortcuts="E"]')).toBeNull();
    expect(card(1).querySelector('[aria-keyshortcuts="R"]')).not.toBeNull();
    expect(card(2).textContent).not.toContain(words.visitEnded);
  });

  it.each([
    ['question', 'a'],
    ['Edit dialog', 'e'],
  ])('says so in the %s already open', async (_where, key) => {
    await open([reply(1, asked)]);
    const shown = await ask(1, key);
    await answerRead(0, { 1: since(EARLIER) }, [1]);
    const status = shown.querySelector('[role="status"]');
    expect(status?.textContent).toBe(words.visitEnded);
    if (key === 'a') {
      await click(button(words.approve, shown));
      expect(actions.approveSuggestion).not.toHaveBeenCalled();
      expect(card(1).textContent).toContain(words.visitEnded);
    }
  });
});
