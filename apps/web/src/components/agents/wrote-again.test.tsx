// @vitest-environment jsdom
import type { InboxItemDto } from '@shakti/contracts';
import { afterEach, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest';
import en from '../../../messages/en.json';
import { goTo } from '../../testing/navigation';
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
// point 1): on the open item, above the words a person may be changing, and in the question a key asks
// about it, for a message that was there when the page was read and for one that comes meanwhile.

const actions = vi.hoisted(() => ({
  approveSuggestion: vi.fn(),
  completeRoutedWork: vi.fn(),
  dismissSuggestion: vi.fn(),
  editSuggestion: vi.fn(),
  listInbox: vi.fn(),
  quoteSuggestion: vi.fn(),
  recheckAnsweredMessages: vi.fn(),
  rejectSuggestion: vi.fn(),
}));
vi.mock('../../actions/agents', () => actions);
vi.mock('next/navigation', () => import('../../testing/navigation'));

const words = en.agents.inbox;
const inbox = en.agentInbox;
const id = (n: number) => `01990000-0000-7000-8000-${n.toString(16).padStart(12, '0')}`;
const THREAD = id(0x70);
const ME = id(0x99);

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

/** Shows the inbox with one item open; `chosen` null opens none. */
const open = (items: InboxItemDto[], chosen: number | null = 1) => {
  goTo(chosen === null ? '/inbox' : `/inbox?item=${id(chosen)}`);
  return mount(
    <InboxScreen
      initial={{ items, nextCursor: null }}
      counts={[]}
      companies={{ 2: 'Shakti Motor Pumps' }}
      person={ME}
    />,
  );
};
/** The item that stands open, by its customer. */
const item = (n: number): HTMLElement =>
  document.querySelector<HTMLElement>(
    `section[aria-label$="Customer ${String(n)}"][tabindex="-1"]`,
  ) ?? document.createElement('section');
const rows = () => [...document.querySelectorAll('[data-beside-row]')];
const dialog = (): Promise<HTMLElement> =>
  vi.waitFor(async () => {
    await settled();
    const shown = document.querySelector<HTMLElement>('[role="dialog"]');
    if (shown === null) throw new Error('no dialog is open');
    return shown;
  });
async function ask(n: number, key: string): Promise<HTMLElement> {
  await acted(() => {
    item(n).focus();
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

// The parts that load when they are used are there at once, however busy the machine.
beforeAll(() =>
  Promise.all([import('./inbox-item'), import('./inbox-question'), import('./watch-replies')]),
);
beforeEach(() => {
  Element.prototype.scrollIntoView = vi.fn();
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
  it('says when on the item, with the way to the chat beside the words, and on no other', async () => {
    await open([reply(1, since(EARLIER)), reply(2, asked)]);
    expect(item(1).textContent).toContain(sentence('12:30'));
    expect(item(1).querySelector(`time[datetime="${EARLIER}"]`)).not.toBeNull();
    const link = [...item(1).querySelectorAll('a')].find(
      (a) => a.textContent === `${words.openChat}${words.newTab}`,
    );
    expect(link?.getAttribute('href')).toBe(`/messages?company=2&thread=${THREAD}`);
    // It opens beside the words being written.
    expect(link?.getAttribute('target')).toBe('_blank');
    await unmount();
    await open([reply(1, since(EARLIER)), reply(2, asked)], 2);
    expect(item(2).textContent).toContain(inbox.item.customerWrote);
    expect(document.body.textContent).not.toContain(AGAIN);
  });

  it('says so in the question a key asks, which still sends', async () => {
    await open([reply(1, since(EARLIER)), reply(2, asked)]);
    const question = await ask(1, 'a');
    expect(question.textContent).toContain(sentence('12:30'));
    expect(button(inbox.kinds.reply.approve, question).disabled).toBe(false);
  });
});

describe('a message that comes after the page was read', () => {
  it('marks the item at the next read, and no row leaves or comes back', async () => {
    await open([reply(1, asked), reply(2, asked)]);
    // Asked at once for the reply that is open: the page may have been read a while ago.
    expect(read()).toBe(1);
    await poll();
    expect(read()).toBe(2);
    // The read holds a reply filed since, and no longer holds the second one.
    await answerRead(1, { 1: since(EARLIER), 3: asked });
    expect(item(1).textContent).toContain(sentence('12:30'));
    expect(rows()).toHaveLength(2);
  });

  it('is said in the question already open, and read out there', async () => {
    await open([reply(1, asked)]);
    const question = await ask(1, 'a');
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

  it('is said above the words being changed, which stay', async () => {
    await open([reply(1, asked)]);
    const box = item(1).querySelector('textarea') ?? document.createElement('textarea');
    await acted(() => {
      Object.getOwnPropertyDescriptor(HTMLTextAreaElement.prototype, 'value')?.set?.call(
        box,
        'Yes, two of them.',
      );
      box.dispatchEvent(new Event('input', { bubbles: true }));
    });
    await answerRead(0, { 1: since(EARLIER) });
    expect(item(1).querySelector('[role="status"]')?.textContent).toContain(sentence('12:30'));
    expect(item(1).querySelector('textarea')?.value).toBe('Yes, two of them.');
  });

  it('shows on coming back to the page, which asks nothing while it is out of view', async () => {
    visibility = 'hidden';
    await open([reply(1, asked)]);
    await poll();
    expect(read()).toBe(0);
    visibility = 'visible';
    await acted(() => {
      document.dispatchEvent(new Event('visibilitychange'));
    });
    expect(read()).toBe(1);
    await answerRead(0, { 1: since(EARLIER) });
    expect(item(1).textContent).toContain(sentence('12:30'));
  });

  it('shows as soon as the signal returns, without waiting for the next read', async () => {
    await open([reply(1, asked)]);
    await acted(() => {
      window.dispatchEvent(new Event('online'));
    });
    expect(read()).toBe(2);
    await answerRead(1, { 1: since(EARLIER) });
    expect(item(1).textContent).toContain(sentence('12:30'));
  });

  it('is not lost to an older read that answers late, nor to one that fails', async () => {
    await open([reply(1, asked)]);
    await poll();
    await answerRead(1, { 1: since(LATER) });
    await answerRead(0, { 1: asked });
    expect(item(1).textContent).toContain(sentence('13:45'));
    await poll();
    await reads.answer(2, { ok: false, error: 'internal' });
    expect(item(1).textContent).toContain(sentence('13:45'));
    expect(document.querySelector('[role="alert"]')).toBeNull();
  });

  it('takes the whole chat off an item once the person may no longer read it', async () => {
    await open([reply(1, since(EARLIER))]);
    await answerRead(0, { 1: null });
    expect(item(1).textContent).not.toContain(AGAIN);
    expect(item(1).textContent).not.toContain(inbox.item.customerWrote);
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
    await unmount();
    await open([task, reply(2, asked)], null);
    expect(read()).toBe(0);
    await poll();
    expect(read()).toBe(1);
  });
});

describe('a drafted reply about a visit whose project ends while it is open', () => {
  it('leaves it only to be left unsent, says why once, and no older read takes that back', async () => {
    await open([reply(1, asked), reply(2, asked)]);
    expect(button(inbox.kinds.reply.approve, item(1))).toBeDefined();
    await poll();
    await answerRead(1, { 1: asked, 2: asked }, [1]);
    await answerRead(0, { 1: asked, 2: asked });
    expect(item(1).textContent.split(words.visitEnded)).toHaveLength(2);
    const names = [...item(1).querySelectorAll('button')].map((b) => b.textContent);
    expect(names).not.toContain(inbox.kinds.reply.approve);
    expect(names).toContain(inbox.kinds.reply.reject);
    expect(item(1).querySelector('textarea')).toBeNull();
  });

  it('says so in the question already open, which then sends nothing', async () => {
    await open([reply(1, asked)]);
    const question = await ask(1, 'a');
    await answerRead(0, { 1: since(EARLIER) }, [1]);
    expect(question.querySelector('[role="status"]')?.textContent).toBe(words.visitEnded);
    await click(button(inbox.kinds.reply.approve, question));
    await settled();
    expect(actions.approveSuggestion).not.toHaveBeenCalled();
    expect(document.body.textContent).not.toContain(inbox.held.undo);
    expect(item(1).textContent).toContain(words.visitEnded);
  });
});
