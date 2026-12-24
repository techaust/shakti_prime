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
  mountAfter,
  press,
  settled,
  unmount,
} from '../../testing/mount';
import { InboxScreen } from './inbox-screen';

// The inbox's keys act on the card that holds the focus, whatever the list does meanwhile: the page
// not ready yet, an earlier decision's answer arriving, a card going while its question is open.

const actions = vi.hoisted(() => ({
  approveSuggestion: vi.fn(),
  completeRoutedWork: vi.fn(),
  dismissSuggestion: vi.fn(),
  editSuggestion: vi.fn(),
  listInbox: vi.fn(),
  recheckAnsweredMessages: vi.fn(() => Promise.resolve({ ok: true, data: [] })),
  rejectSuggestion: vi.fn(),
}));
vi.mock('../../actions/agents', () => actions);
vi.mock('next/navigation', () => ({ useRouter: () => ({ push: vi.fn(), refresh: vi.fn() }) }));

const words = en.agents.inbox;
const id = (n: number) => `01990000-0000-7000-8000-0000000000${String(n).padStart(2, '0')}`;

function task(n: number, customer: string, over: Partial<InboxItemDto> = {}): InboxItemDto {
  return {
    id: id(n),
    entityId: 1,
    kind: 'agent_suggestion',
    agent: 'agent:copilot',
    actionType: 'crm.task.create',
    autonomy: 'needs_approval',
    subjectType: 'opportunity',
    subjectId: id(n + 40),
    subjectName: customer,
    accountId: id(n + 60),
    assigneeId: null,
    refusalReason: null,
    visitEnded: false,
    project: null,
    answers: null,
    summary: [],
    fields: [{ name: 'title', kind: 'text', value: `Call ${customer}`, maxLength: 200 }],
    segment: null,
    note: null,
    consentChannel: null,
    createdAt: '2026-11-30T06:30:00.000Z',
    ...over,
  };
}

const ASHA = task(1, 'Asha');
const BINA = task(2, 'Bina');
const CHETAN = task(3, 'Chetan');

const screen = (items: InboxItemDto[], nextCursor: string | null = null) => (
  <InboxScreen initial={{ items, nextCursor }} companies={{ 1: 'Shakti Supreme' }} />
);

function card(text: string): HTMLElement {
  const found = [...document.querySelectorAll('li')].find((li) => li.textContent.includes(text));
  if (found === undefined) throw new Error(`no card with "${text}"`);
  return found;
}

/** The customers of the cards, in the order shown. */
const customers = () =>
  [...document.querySelectorAll('li')].map((li) =>
    ['Asha', 'Bina', 'Chetan'].find((name) => li.textContent.includes(`For ${name}`)),
  );

async function focus(text: string): Promise<void> {
  await acted(() => {
    card(text).focus();
  });
}

const question = () => document.querySelector<HTMLElement>('[role="dialog"]');

/** Presses the key and gives the question it opened; its words load when first asked. */
async function ask(key: string): Promise<HTMLElement> {
  await press(key);
  return vi.waitFor(async () => {
    await settled();
    const open = question();
    if (open === null) throw new Error('no question is open');
    return open;
  });
}

let approve: ReturnType<typeof heldAction>;
const done = { ok: true, data: { state: 'approved' } };
const sent = () => approve.action.mock.calls.map(([input]) => (input as { itemId: string }).itemId);

beforeEach(() => {
  approve = heldAction();
  actions.approveSuggestion.mockImplementation(approve.action);
});

afterEach(async () => {
  await settled();
  await unmount();
  vi.clearAllMocks();
});

describe('a key on the inbox acts on the card in focus', () => {
  it('when the card was focused before the page was ready', async () => {
    await mountAfter(screen([ASHA, BINA]), () => {
      card('Bina').focus();
    });
    const open = await ask('a');
    expect(open.textContent).toContain('For Bina');
    await click(button(words.approve, open));
    expect(sent()).toEqual([BINA.id]);
  });

  it('when the card was focused while the page was becoming ready', async () => {
    let early = false;
    await mountAfter(screen([ASHA, BINA]), () => {
      // React has started once it has asked for its first turn; the focus falls in that gap.
      setTimeout(() => {
        early = true;
        card('Bina').focus();
      });
    });
    await vi.waitFor(() => {
      expect(early).toBe(true);
    });
    expect((await ask('a')).textContent).toContain('For Bina');
  });

  it('when an earlier decision is answered while the person is on another card', async () => {
    await mount(screen([ASHA, BINA, CHETAN]));
    await click(button(words.approve, card('Asha')));
    await focus('Chetan');
    await approve.answer(0, done);
    await settled();
    expect(customers()).toEqual(['Bina', 'Chetan']);
    expect(document.activeElement).toBe(card('Chetan'));
    expect((await ask('a')).textContent).toContain('For Chetan');
  });

  it('when the key falls as the list changes', async () => {
    await mount(screen([ASHA, BINA, CHETAN]));
    await click(button(words.approve, card('Asha')));
    await focus('Chetan');
    await approve.answer(0, done);
    // At once, before any frame in which a screen could move the focus.
    expect((await ask('a')).textContent).toContain('For Chetan');
  });

  it('when another decision is answered while its question is open', async () => {
    await mount(screen([ASHA, BINA, CHETAN]));
    await click(button(words.approve, card('Asha')));
    await focus('Bina');
    const open = await ask('a');
    await approve.answer(0, done);
    await settled();
    expect(question()).toBe(open);
    expect(open.contains(document.activeElement)).toBe(true);
    await click(button(words.approve, open));
    expect(sent()).toEqual([ASHA.id, BINA.id]);
  });

  it('J and K go on from the card in focus', async () => {
    await mountAfter(screen([ASHA, BINA, CHETAN]), () => {
      card('Bina').focus();
    });
    await press('j');
    expect(document.activeElement).toBe(card('Chetan'));
    await press('j');
    expect(document.activeElement).toBe(card('Chetan'));
    await press('k');
    expect(document.activeElement).toBe(card('Bina'));
  });
});

describe('the question a key asks', () => {
  it('closes when its card has gone, and the focus goes to the next card', async () => {
    await mount(screen([ASHA, BINA, CHETAN]));
    await click(button(words.approve, card('Bina')));
    await focus('Bina');
    await ask('a');
    await approve.answer(0, done);
    await settled();
    expect(question()).toBeNull();
    expect(document.activeElement).toBe(card('Chetan'));
    expect(sent()).toEqual([BINA.id]);
  });

  it('tells apart two suggestions of one kind for one customer', async () => {
    const reply = (n: number, body: string, asked: string) =>
      task(n, 'Asha', {
        agent: 'agent:concierge',
        actionType: 'messaging.reply.send',
        answers: {
          threadId: id(90),
          body: asked,
          sentAt: '2026-11-30T05:00:00.000Z',
          wroteAgainAt: null,
        },
        fields: [{ name: 'body', kind: 'text', value: body, maxLength: 600 }],
      });
    await mount(
      screen([
        reply(1, 'It is in stock.', 'Do you have the pump?'),
        reply(2, 'We open at nine.', 'When do you open?'),
      ]),
    );
    await focus('We open at nine.');
    const open = await ask('a');
    expect(open.textContent).toContain('We open at nine.');
    expect(open.textContent).toContain('When do you open?');
    expect(open.textContent).not.toContain('It is in stock.');
    // The words are part of what the question is read out as.
    const described = open.getAttribute('aria-describedby') ?? '';
    expect(document.getElementById(described)?.textContent).toContain('We open at nine.');
  });

  it('shows an enquiry’s own note before it is marked done', async () => {
    const routed = (n: number, note: string) =>
      task(n, 'Asha', { kind: 'routed_work', agent: null, actionType: null, autonomy: null, note });
    await mount(screen([routed(1, 'Wants a pump'), routed(2, 'Wants solar panels')]));
    await focus('Wants solar panels');
    expect((await ask('d')).textContent).toContain('Wants solar panels');
  });
});

describe('the inbox after a decision', () => {
  it('moves the focus on from the decided card, to the heading once none is left', async () => {
    await mount(screen([ASHA, BINA]));
    await click(button(words.approve, card('Bina')));
    await approve.answer(0, done);
    await settled();
    expect(document.activeElement).toBe(card('Asha'));
    await click(button(words.approve, card('Asha')));
    await approve.answer(1, done);
    await settled();
    expect(document.activeElement?.tagName).toBe('H2');
  });

  it('never brings a decided card back when two answers cross', async () => {
    await mount(screen([ASHA, BINA, CHETAN]));
    await click(button(words.approve, card('Asha')));
    await click(button(words.approve, card('Bina')));
    await approve.answer(1, done);
    await approve.answer(0, done);
    await settled();
    expect(customers()).toEqual(['Chetan']);
  });

  it('keeps the cards Show more brought while a decision waited', async () => {
    const more = heldAction();
    actions.listInbox.mockImplementation(more.action);
    await mount(screen([ASHA, BINA], 'next'));
    await click(button(words.approve, card('Asha')));
    await click(button(words.loadMore));
    await more.answer(0, { ok: true, data: { items: [CHETAN], nextCursor: null } });
    await approve.answer(0, done);
    await settled();
    expect(customers()).toEqual(['Bina', 'Chetan']);
  });
});
