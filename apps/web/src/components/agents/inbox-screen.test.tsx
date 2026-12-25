// @vitest-environment jsdom
import type { InboxItemDto } from '@shakti/contracts';
import { toast } from '@shakti/ui';
import { act } from 'react';
import { afterEach, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest';
import en from '../../../messages/en.json';
import { reply, suggestion } from '../../testing/inbox-items';
import {
  again,
  button,
  click,
  heldAction,
  mount,
  press,
  settled,
  unmount,
} from '../../testing/mount';
import { goTo, router } from '../../testing/navigation';
import { forgetKeptWords } from '../screens/kept-words';
import { askBeforeLeaving, heldPresses, unsavedParts } from '../screens/unsaved';
import { InboxScreen } from './inbox-screen';

// The ten seconds of the Agent Inbox: what is sent, once, for which item and with which words, and
// what a refusal, a second person or a stray press do to it.

const actions = vi.hoisted(() => ({
  approveSuggestion: vi.fn(),
  completeRoutedWork: vi.fn(),
  dismissSuggestion: vi.fn(),
  editSuggestion: vi.fn(),
  listInbox: vi.fn(),
  quoteSuggestion: vi.fn(),
  recheckAnsweredMessages: vi.fn(() => Promise.resolve({ ok: true, data: [] })),
  rejectSuggestion: vi.fn(),
}));
vi.mock('../../actions/agents', () => actions);
vi.mock('next/navigation', () => import('../../testing/navigation'));

const words = en.agentInbox;
const ASHA = reply(1, 'Asha');
const BINA = reply(2, 'Bina');
const CHETAN = reply(3, 'Chetan');
const ME = '01990000-0000-7000-8000-000000000a01';
const SOMEONE_ELSE = '01990000-0000-7000-8000-000000000a02';
const done = { ok: true, data: { state: 'approved' } };

const screen = (items: InboxItemDto[], over: Partial<Parameters<typeof InboxScreen>[0]> = {}) => (
  <InboxScreen
    initial={{ items, nextCursor: null }}
    counts={[{ entityId: 1, group: 'messaging.reply.send', open: items.length }]}
    companies={{ 1: 'Shakti Supreme' }}
    person={ME}
    {...over}
  />
);

const row = (name: string) => {
  const found = [...document.querySelectorAll<HTMLElement>('[data-beside-row]')].find((r) =>
    r.textContent.includes(name),
  );
  if (found === undefined) throw new Error(`no row of ${name}`);
  return found;
};
const listed = () =>
  [...document.querySelectorAll('[data-beside-row]')].map((r) =>
    ['Asha', 'Bina', 'Chetan', 'Divya'].find((n) => r.textContent.includes(n)),
  );
const openItem = () => document.querySelector('h2.text-h2')?.textContent;
const box = () => document.querySelector<HTMLTextAreaElement>('textarea');
const page = () => document.body.textContent;

async function pass(ms: number): Promise<void> {
  await act(() => vi.advanceTimersByTimeAsync(ms));
}

async function open(name: string): Promise<void> {
  await click(row(name));
  await pass(600);
}

async function type(value: string): Promise<void> {
  const area = box();
  if (area === null) throw new Error('no box');
  await act(() => {
    Object.getOwnPropertyDescriptor(HTMLTextAreaElement.prototype, 'value')?.set?.call(area, value);
    area.dispatchEvent(new Event('input', { bubbles: true }));
    return Promise.resolve();
  });
}

const sent = (action: { mock: { calls: unknown[][] } }) =>
  action.mock.calls.map(([input]) => input);

// The parts that load when they are used are there at once.
beforeAll(() =>
  Promise.all([
    import('./add-together'),
    import('./inbox-item'),
    import('./inbox-acts'),
    import('./inbox-leaving'),
    import('./inbox-more'),
    import('./inbox-notes'),
    import('./inbox-question'),
    import('@shakti/ui/held-notice'),
    import('../shell/list-filters'),
  ]),
);
beforeEach(() => {
  Element.prototype.scrollIntoView = vi.fn();
  vi.useFakeTimers({ shouldAdvanceTime: true });
  goTo('/inbox');
  actions.approveSuggestion.mockResolvedValue(done);
  actions.editSuggestion.mockResolvedValue(done);
  actions.rejectSuggestion.mockResolvedValue({ ok: true, data: { state: 'rejected' } });
  actions.listInbox.mockResolvedValue({ ok: true, data: { items: [], nextCursor: null } });
});

afterEach(async () => {
  await settled();
  await unmount();
  forgetKeptWords();
  vi.useRealTimers();
  vi.clearAllMocks();
});

describe('an answer waits ten seconds', () => {
  it('leaves the list and opens the next, and is sent once, only when its time is up', async () => {
    await mount(screen([ASHA, BINA, CHETAN]));
    await open('Asha');
    await click(button(words.kinds.reply.approve));
    expect(listed()).toEqual(['Bina', 'Chetan']);
    expect(openItem()).toBe('Bina');
    expect(page()).toContain('The reply goes in 10 seconds');
    await pass(9_000);
    expect(actions.approveSuggestion).not.toHaveBeenCalled();
    expect(page()).not.toContain(words.kinds.reply.done);
    await pass(2_000);
    expect(sent(actions.approveSuggestion)).toEqual([{ entityId: 1, itemId: ASHA.id }]);
    await pass(20_000);
    expect(actions.approveSuggestion).toHaveBeenCalledTimes(1);
    expect(listed()).toEqual(['Bina', 'Chetan']);
    expect(router.refresh).toHaveBeenCalled();
  });

  it('taken back is never sent: the item stands in its place and is open again', async () => {
    await mount(screen([ASHA, BINA, CHETAN]));
    await open('Bina');
    await type('My own words');
    await click(button(words.kinds.reply.approve));
    expect(listed()).toEqual(['Asha', 'Chetan']);
    await click(button(words.held.undo));
    expect(listed()).toEqual(['Asha', 'Bina', 'Chetan']);
    expect(openItem()).toBe('Bina');
    expect(box()?.value).toBe('My own words');
    await pass(30_000);
    await unmount();
    expect(actions.approveSuggestion).not.toHaveBeenCalled();
    expect(actions.editSuggestion).not.toHaveBeenCalled();
  });

  it('is sent with the words the person typed, and only when they changed them', async () => {
    await mount(screen([ASHA, BINA]));
    await open('Asha');
    await type('Two lines\r\nof mine ');
    await click(button(words.kinds.reply.approve));
    await pass(600);
    await click(button(words.kinds.reply.approve));
    // The second answer sends the first at once.
    expect(sent(actions.editSuggestion)).toEqual([
      { entityId: 1, itemId: ASHA.id, changes: { body: 'Two lines\nof mine' } },
    ]);
    await pass(11_000);
    expect(sent(actions.approveSuggestion)).toEqual([{ entityId: 1, itemId: BINA.id }]);
  });

  it('covers “Do not send” too, and leaving the page sends what is held', async () => {
    await mount(screen([ASHA, BINA]));
    await open('Asha');
    await click(button(words.kinds.reply.reject));
    expect(page()).toContain('leaves your inbox unsent in 10 seconds');
    expect(actions.rejectSuggestion).not.toHaveBeenCalled();
    await unmount();
    expect(sent(actions.rejectSuggestion)).toEqual([{ entityId: 1, itemId: ASHA.id }]);
  });

  it('a double press answers one item: the next one’s button takes no press at once', async () => {
    await mount(screen([ASHA, BINA, CHETAN]));
    await open('Asha');
    await click(button(words.kinds.reply.approve));
    await click(button(words.kinds.reply.approve));
    expect(listed()).toEqual(['Bina', 'Chetan']);
    await pass(11_000);
    expect(sent(actions.approveSuggestion)).toEqual([{ entityId: 1, itemId: ASHA.id }]);
  });

  it('an empty reply is not held: the box says what is missing', async () => {
    await mount(screen([ASHA, BINA]));
    await open('Asha');
    await type('  ');
    await click(button(words.kinds.reply.approve));
    expect(page()).toContain(words.item.noReply);
    expect(document.activeElement).toBe(box());
    expect(listed()).toEqual(['Asha', 'Bina']);
    await pass(11_000);
    expect(actions.approveSuggestion).not.toHaveBeenCalled();
  });
});

describe('an answer that is refused', () => {
  const refusal = { ok: false, error: 'outside_hours', reference: undefined, field: undefined };

  it('puts the item back in its place with the reason and the typed words', async () => {
    actions.editSuggestion.mockResolvedValue(refusal);
    actions.listInbox.mockResolvedValue({ ok: true, data: { items: [ASHA], nextCursor: null } });
    await mount(screen([ASHA, BINA]));
    await open('Asha');
    await type('My words');
    await click(button(words.kinds.reply.approve));
    await pass(11_000);
    await settled();
    expect(listed()).toEqual(['Asha', 'Bina']);
    expect(openItem()).toBe('Bina');
    expect(page()).toContain('This did not go through: Reply to Asha');
    expect(page()).toContain(words.refused.kept);
    await click(button(words.refused.open));
    expect(openItem()).toBe('Asha');
    expect(box()?.value).toBe('My words');
    // Pressed again unchanged it is the same press, so an answer that got lost is not sent twice.
    actions.editSuggestion.mockResolvedValue(done);
    await pass(600);
    await click(button(words.kinds.reply.approve));
    await pass(11_000);
    const keys = actions.editSuggestion.mock.calls.map((call: unknown[]) => call[1]);
    expect(keys).toHaveLength(2);
    expect(keys[0]).toBe(keys[1]);
    expect(page()).not.toContain('This did not go through');
  });

  it('with no signal is not followed by a new page, which would take the typed words away', async () => {
    const dropped = new TypeError('Failed to fetch');
    actions.editSuggestion.mockRejectedValue(dropped);
    actions.listInbox.mockRejectedValue(dropped);
    await mount(screen([ASHA, BINA]));
    await open('Asha');
    await type('My words');
    await click(button(words.kinds.reply.approve));
    await pass(11_000);
    await settled();
    expect(page()).toContain('This did not go through: Reply to Asha');
    expect(router.refresh).not.toHaveBeenCalled();
    await click(button(words.refused.open));
    expect(box()?.value).toBe('My words');
  });

  it('since somebody else had answered it, says so and lets nothing more be pressed', async () => {
    actions.approveSuggestion.mockResolvedValue({ ...refusal, error: 'inbox_item_missing' });
    await mount(screen([ASHA, BINA]));
    await open('Asha');
    await click(button(words.kinds.reply.approve));
    await pass(11_000);
    await settled();
    expect(page()).not.toContain(words.refused.kept);
    await click(button(words.refused.open));
    expect(page()).toContain(words.list.gone);
    expect(() => button(words.kinds.reply.approve)).toThrow();
  });
});

describe('a person on the way out', () => {
  /** What the shell does with a sign-out or a change of company. */
  const leaveFor = async () => {
    const went = vi.fn();
    askBeforeLeaving(went);
    await settled();
    return went;
  };
  const asked = () => document.querySelector<HTMLElement>('[role="alertdialog"], [role="dialog"]');

  it('has the last answer sent and answered first, once, then goes', async () => {
    const approve = heldAction();
    actions.approveSuggestion.mockImplementation(approve.action);
    await mount(screen([ASHA, BINA]));
    await open('Asha');
    await click(button(words.kinds.reply.approve));
    const went = await leaveFor();
    expect(actions.approveSuggestion).toHaveBeenCalledTimes(1);
    expect(went).not.toHaveBeenCalled();
    expect(page()).toContain(words.leaving.waiting);
    await approve.answer(0, done);
    await settled();
    expect(went).toHaveBeenCalledTimes(1);
    expect(heldPresses.size).toBe(0);
    await pass(30_000);
    expect(actions.approveSuggestion).toHaveBeenCalledTimes(1);
  });

  it('with no signal is asked, told what is left undone, and may stay or go', async () => {
    const dropped = new TypeError('Failed to fetch');
    actions.editSuggestion.mockRejectedValue(dropped);
    actions.listInbox.mockRejectedValue(dropped);
    await mount(screen([ASHA, BINA]));
    await open('Asha');
    await type('My words');
    await click(button(words.kinds.reply.approve));
    const went = await leaveFor();
    expect(asked()?.textContent).toContain('“Reply to Asha” has not gone through.');
    expect(asked()?.textContent).toContain(words.leaving.unsentWords);
    expect(went).not.toHaveBeenCalled();
    await click(button(en.unsaved.keep));
    expect(asked()).toBeNull();
    expect(went).not.toHaveBeenCalled();
    await click(button(words.refused.open));
    expect(box()?.value).toBe('My words');
    // Pressed again, and gone all the same.
    await pass(600);
    await click(button(words.kinds.reply.approve));
    const again = await leaveFor();
    await click(button(en.unsaved.leave));
    expect(again).toHaveBeenCalledTimes(1);
    expect(actions.editSuggestion).toHaveBeenCalledTimes(2);
  });

  it('is asked about words typed and not sent; from item to item nobody is', async () => {
    await mount(screen([ASHA, BINA]));
    await open('Asha');
    expect(unsavedParts.size).toBe(0);
    await type('My words');
    expect(unsavedParts.size).toBe(1);
    await click(row('Bina'));
    expect(openItem()).toBe('Bina');
    expect(asked()).toBeNull();
    const went = await leaveFor();
    expect(asked()?.textContent).toContain('What you changed in “Reply to Asha” is not sent.');
    await click(button(en.unsaved.keep));
    expect(went).not.toHaveBeenCalled();
    await open('Asha');
    await type(ASHA.fields[0]?.value ?? '');
    expect(unsavedParts.size).toBe(0);
  });

  it('finds the words again, and nobody else in the tab sees them', async () => {
    await mount(screen([ASHA, BINA]));
    await open('Asha');
    await type('My words');
    await unmount();
    await mount(screen([ASHA, BINA]));
    expect(box()?.value).toBe('My words');
    await unmount();
    await mount(screen([ASHA, BINA], { person: SOMEONE_ELSE }));
    expect(box()?.value).toBe(ASHA.fields[0]?.value);
    await unmount();
    await mount(screen([ASHA, BINA]));
    expect(box()?.value).toBe(ASHA.fields[0]?.value);
  });

  it('leaves no words behind once they are sent, also after the page is left', async () => {
    await mount(screen([ASHA, BINA]));
    await open('Asha');
    await type('My words');
    await click(button(words.kinds.reply.approve));
    await unmount();
    await settled();
    expect(sent(actions.editSuggestion)).toHaveLength(1);
    expect(window.sessionStorage).toHaveLength(0);
  });

  it('is told, once gone, that it did not go through and why, and not that it still waits', async () => {
    const said = vi.spyOn(toast, 'error');
    actions.approveSuggestion.mockResolvedValue({ ok: false, error: 'internal' });
    await mount(screen([ASHA, BINA]));
    await open('Asha');
    await click(button(words.kinds.reply.approve));
    await unmount();
    await settled();
    expect(said).toHaveBeenCalledWith('This did not go through: Reply to Asha', {
      description: en.errors.internal,
    });
  });
});

describe('the list while answers are on their way', () => {
  it('an answer that comes late moves neither the open item nor what is typed in it', async () => {
    const approve = heldAction();
    actions.approveSuggestion.mockImplementation(approve.action);
    await mount(screen([ASHA, BINA, CHETAN]));
    await open('Asha');
    await click(button(words.kinds.reply.approve));
    await pass(11_000);
    await open('Chetan');
    await type('Half a sentence');
    await approve.answer(0, done);
    await settled();
    expect(listed()).toEqual(['Bina', 'Chetan']);
    expect(openItem()).toBe('Chetan');
    expect(box()?.value).toBe('Half a sentence');
  });

  it('keeps what Load more brought, and the server’s new first page brings nothing back', async () => {
    const first = { items: [ASHA, BINA], nextCursor: 'next' };
    actions.listInbox.mockResolvedValue({ ok: true, data: { items: [CHETAN], nextCursor: null } });
    await mount(screen([], { initial: first }));
    await click(button(words.list.loadMore));
    await settled();
    expect(listed()).toEqual(['Asha', 'Bina', 'Chetan']);
    await open('Asha');
    await click(button(words.kinds.reply.approve));
    expect(listed()).toEqual(['Bina', 'Chetan']);
    await pass(11_000);
    expect(listed()).toEqual(['Bina', 'Chetan']);
  });
});

describe('a kind with more waiting than the page holds', () => {
  const counts = [{ entityId: 1, group: 'messaging.reply.send' as const, open: 11 }];
  const first = { items: [ASHA, BINA], nextCursor: 'next' };
  const more = () =>
    [...document.querySelectorAll('a')].find((a) => a.textContent === '9 more, show them');

  it('says so under its rows, with the way to that kind alone', async () => {
    await mount(screen([], { initial: first, counts }));
    expect(more()?.getAttribute('href')).toBe('/inbox?kind=messaging.reply.send');
  });

  it('has Load more alone once it is the kind shown', async () => {
    goTo('/inbox?kind=messaging.reply.send');
    await mount(screen([], { initial: first, counts }));
    expect(more()).toBeUndefined();
    expect(button(words.list.loadMore)).toBeDefined();
  });
});

describe('the address', () => {
  it('holds the open item, so the way back returns to the list', async () => {
    await mount(screen([ASHA, BINA]));
    await click(row('Bina'));
    expect(window.location.search).toBe(`?item=${BINA.id}`);
    window.history.back();
    await pass(100);
    await vi.waitFor(() => {
      expect(window.location.search).toBe('');
    });
    // Beside the list, where there is room, the first stands again.
    expect(openItem()).toBe('Asha');
    expect(document.activeElement).toBe(row('Bina'));
  });

  it('names an item that is not in the inbox: it says so', async () => {
    goTo(`/inbox?item=${CHETAN.id}`);
    await mount(screen([ASHA], { opened: null }));
    expect(page()).toContain(words.list.gone);
  });

  it('names a kind nobody knows: every kind is shown, and no filter says otherwise', async () => {
    goTo('/inbox?kind=no.such.kind');
    await mount(screen([ASHA, BINA]));
    // With one kind in one company there is nothing to filter by.
    await vi.waitFor(() => {
      expect(listed()).toEqual(['Asha', 'Bina']);
    });
    await pass(200);
    expect(document.querySelector('[role="search"]')).toBeNull();
  });

  it('names an item that could not be read: it says why, and never that it is gone', async () => {
    goTo(`/inbox?item=${CHETAN.id}`);
    const openedFailure = { error: 'internal' as const, sentence: en.errors.internal, attempt: 0 };
    await mount(screen([ASHA], { openedFailure }));
    expect(page()).toContain(en.errors.internal);
    expect(page()).not.toContain(words.list.gone);
  });

  it('names an item further down than the first page: it opens', async () => {
    goTo(`/inbox?item=${CHETAN.id}`);
    await mount(screen([ASHA], { opened: CHETAN }));
    expect(openItem()).toBe('Chetan');
  });
});

describe('before one is chosen', () => {
  it('the first stands beside the list, ready to answer, and the address names none', async () => {
    await mount(screen([ASHA, BINA, CHETAN]));
    await pass(100);
    expect(openItem()).toBe('Asha');
    expect(row('Asha').hasAttribute('data-first')).toBe(true);
    expect(window.location.search).toBe('');
    // A phone shows the list alone: the first is neither the current row nor the page's open item.
    expect(row('Asha').getAttribute('aria-current')).toBeNull();
    expect(document.querySelector('[data-beside-open]')).toBeNull();
    await click(button(words.kinds.reply.approve));
    expect(window.location.search).toBe(`?item=${BINA.id}`);
    expect(document.querySelector('[data-first]')).toBeNull();
    await pass(11_000);
    expect(sent(actions.approveSuggestion)).toEqual([{ entityId: 1, itemId: ASHA.id }]);
  });

  it('one that arrives above it leaves it in place, with the words typed in it', async () => {
    await mount(screen([BINA, CHETAN]));
    await pass(100);
    await type('My own words');
    await again(screen([ASHA, BINA, CHETAN]));
    expect(listed()).toEqual(['Asha', 'Bina', 'Chetan']);
    expect(openItem()).toBe('Bina');
    expect(box()?.value).toBe('My own words');
    // Once somebody else has answered it, the next first one takes its place.
    await again(screen([ASHA, CHETAN]));
    expect(openItem()).toBe('Asha');
  });

  it('a key acts on it only where it is in sight', async () => {
    const inSight = vi.spyOn(Element.prototype, 'getClientRects');
    await mount(screen([ASHA, BINA]));
    await pass(100);
    button(words.kinds.reply.approve).focus();
    inSight.mockReturnValue([] as unknown as DOMRectList);
    await press('a');
    await settled();
    expect(document.querySelector('[role="dialog"]')).toBeNull();
    inSight.mockReturnValue([{}] as unknown as DOMRectList);
    await press('a');
    await vi.waitFor(() => {
      expect(document.querySelector('[role="dialog"]')?.textContent ?? '').toContain('Asha');
    });
    inSight.mockRestore();
  });
});

describe('a key', () => {
  const question = async () => {
    const dialog = await vi.waitFor(() => {
      const found = document.querySelector<HTMLElement>('[role="dialog"]');
      if (found === null) throw new Error('no question is open');
      return found;
    });
    await settled();
    return dialog;
  };

  it('asks first, about the row in focus, and its answer has its ten seconds too', async () => {
    await mount(screen([ASHA, BINA]));
    row('Bina').focus();
    await press('a');
    const asked = await question();
    expect(asked.textContent).toContain('Bina');
    expect(asked.textContent).toContain('Yes, it is in stock');
    await click(button(words.kinds.reply.approve, asked));
    await pass(5_000);
    expect(actions.approveSuggestion).not.toHaveBeenCalled();
    // U takes it back by keyboard.
    await press('u');
    await pass(11_000);
    expect(actions.approveSuggestion).not.toHaveBeenCalled();
    expect(listed()).toEqual(['Asha', 'Bina']);
  });

  it('a key pressed in the open question never turns it into another', async () => {
    await mount(screen([ASHA, BINA]));
    row('Bina').focus();
    await press('a');
    const asked = await question();
    button(words.kinds.reply.approve, asked).focus();
    await press('r');
    await press('j');
    await settled();
    const still = await question();
    expect(still.textContent).toContain('Bina');
    await click(button(words.kinds.reply.approve, still));
    await pass(11_000);
    expect(actions.approveSuggestion).toHaveBeenCalledTimes(1);
    expect(actions.rejectSuggestion).not.toHaveBeenCalled();
  });

  it('J and K go from row to row, and beside an open item from item to item', async () => {
    await mount(screen([ASHA, BINA, CHETAN]));
    row('Asha').focus();
    await press('j');
    expect(document.activeElement).toBe(row('Bina'));
    await press('k');
    expect(document.activeElement).toBe(row('Asha'));
    await open('Asha');
    await press('j');
    // The rows hold no focus once an item is open, so the open one moves.
    expect(openItem()).toBe('Bina');
  });

  it('typed in the reply is a letter, never a decision', async () => {
    await mount(screen([ASHA, BINA]));
    await open('Asha');
    box()?.focus();
    await press('a');
    await press('r');
    await settled();
    expect(document.querySelector('[role="dialog"]')).toBeNull();
  });
});

describe('calls for the same person', () => {
  const calls = [suggestion(1, 'Asha'), suggestion(2, 'Bina'), suggestion(4, 'Divya')];
  const counts = [{ entityId: 1, group: 'crm.task.create' as const, open: 3 }];

  it('are added together after one question, each with a key of its own; it says which was refused', async () => {
    actions.approveSuggestion
      .mockResolvedValueOnce(done)
      .mockResolvedValueOnce({ ok: false, error: 'task_outside_hours' })
      .mockResolvedValueOnce(done);
    await mount(screen(calls, { counts }));
    await click(button('Add all 3'));
    // The question is fetched when it is asked.
    await vi.waitFor(async () => {
      await pass(50);
      expect(document.querySelector('[role="alertdialog"]')).not.toBeNull();
    });
    expect(page()).toContain('Add these 3 tasks?');
    expect(actions.approveSuggestion).not.toHaveBeenCalled();
    await click(button('Add 3 tasks'));
    await settled();
    expect(sent(actions.approveSuggestion)).toEqual(
      calls.map((c) => ({ entityId: 1, itemId: c.id })),
    );
    expect(new Set(actions.approveSuggestion.mock.calls.map((c: unknown[]) => c[1])).size).toBe(3);
    expect(listed()).toEqual(['Bina']);
    expect(page()).toContain('This did not go through: Call to Bina');
  });

  it('counts one a colleague had answered meanwhile as gone, and says nothing else of it', async () => {
    const said = vi.spyOn(toast, 'error');
    actions.approveSuggestion
      .mockResolvedValueOnce(done)
      .mockResolvedValueOnce({ ok: false, error: 'inbox_item_missing' })
      .mockResolvedValueOnce({ ok: false, error: 'task_outside_hours' });
    actions.listInbox.mockImplementation(({ itemId }: { itemId?: string }) =>
      Promise.resolve({
        ok: true,
        data: { items: calls.filter((c) => c.id === itemId && c !== calls[1]), nextCursor: null },
      }),
    );
    await mount(screen(calls, { counts }));
    await click(button('Add all 3'));
    await vi.waitFor(async () => {
      await pass(50);
      expect(document.querySelector('[role="alertdialog"]')).not.toBeNull();
    });
    await click(button('Add 3 tasks'));
    await settled();
    expect(said.mock.calls.map(([text]) => text)).toEqual([
      '1 task is added. 1 did not go through and still waits. 1 had left your inbox already.',
    ]);
    const notices = [...document.querySelectorAll('[role="alert"], section, div')]
      .map((n) => n.textContent)
      .filter((text) => text.startsWith('This did not go through: Call to Bina'));
    expect(notices.every((text) => !text.startsWith(words.refused.kept))).toBe(true);
    // The kept words are said of the one that waits, and once only.
    expect(page().split(words.refused.kept)).toHaveLength(2);
  });

  it('with no signal all stay in the list, on the page they stand on', async () => {
    actions.approveSuggestion.mockRejectedValue(new TypeError('Failed to fetch'));
    await mount(screen(calls, { counts }));
    await click(button('Add all 3'));
    await vi.waitFor(async () => {
      await pass(50);
      expect(document.querySelector('[role="alertdialog"]')).not.toBeNull();
    });
    await click(button('Add 3 tasks'));
    await settled();
    expect(listed()).toEqual(['Asha', 'Bina', 'Divya']);
    expect(router.refresh).not.toHaveBeenCalled();
  });

  it('no message to a customer has such a button', async () => {
    await mount(screen([ASHA, BINA, CHETAN]));
    expect(page()).not.toMatch(/Add (both|all)/);
  });
});
