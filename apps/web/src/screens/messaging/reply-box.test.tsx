// @vitest-environment jsdom
import type { ThreadViewDto } from '@shakti/contracts';
import { afterEach, describe, expect, it, vi } from 'vitest';
import en from '../../../messages/en.json';
import {
  acted,
  again as shownAgain,
  button,
  click,
  mount,
  settled,
  unmount,
} from '../../testing/mount';

const sent = vi.hoisted(() => {
  const done = () => Promise.resolve({ ok: true, data: {} });
  return {
    own: vi.fn<(...sent: unknown[]) => ReturnType<typeof done>>(done),
    approve: vi.fn<(...sent: unknown[]) => ReturnType<typeof done>>(done),
    edit: vi.fn<(...sent: unknown[]) => ReturnType<typeof done>>(done),
    reject: vi.fn<(...sent: unknown[]) => ReturnType<typeof done>>(done),
  };
});
const router = vi.hoisted(() => ({ push: vi.fn() }));
vi.mock('next/navigation', () => ({ useRouter: () => router }));
vi.mock('../../actions/messaging', () => ({ sendWhatsAppMessage: sent.own }));
vi.mock('../../actions/agents', () => ({
  approveSuggestion: sent.approve,
  editSuggestion: sent.edit,
  rejectSuggestion: sent.reject,
}));

const { DRAFT_MAX, ReplyBox, replyWay } = await import('./reply-box');

const ID = '01990000-0000-7000-8000-00000000d001';
/** The newest message of the chat as it stands on the page. */
const NEWEST = '01990000-0000-7000-8000-00000000d104';
const draft = {
  itemId: '01990000-0000-7000-8000-00000000f001',
  body: 'Thank you. How deep is your bore, in feet?',
  createdAt: '2026-11-18T06:30:00.000Z',
  decidable: true,
  visitEnded: false,
};
const view = {
  thread: { id: ID, windowOpen: true, windowOpenUntil: '2026-11-19T06:30:00.000Z' },
  templates: [],
} as unknown as ThreadViewDto;
const { reply, thread } = en.messaging;

const box = () => document.querySelector('textarea') ?? new HTMLTextAreaElement();
/** Types into the reply as a person does. */
const type = (words: string) =>
  acted(() => {
    // Past React's own copy of the value, so it hears a change.
    const value = Object.getOwnPropertyDescriptor(HTMLTextAreaElement.prototype, 'value');
    value?.set?.call(box(), words);
    box().dispatchEvent(new Event('input', { bubbles: true }));
  });
const onSent = vi.fn();
const onChanged = vi.fn();
const theBox = (with_: typeof draft | undefined) => (
  <ReplyBox
    entityId={1}
    view={view}
    draft={with_}
    newest={NEWEST}
    onDraftGone={() => undefined}
    onSent={onSent}
    onChanged={onChanged}
  />
);
const show = (with_: typeof draft | undefined) => mount(theBox(with_));
/** The chat was read again meanwhile, with this draft. */
const again = (with_: typeof draft | undefined) => shownAgain(theBox(with_));
const send = async () => {
  await click(button(thread.send));
  await settled();
};

afterEach(async () => {
  await unmount();
  for (const action of [...Object.values(sent), onSent, onChanged]) action.mockClear();
});

describe('replyWay', () => {
  it('tells the draft as it is, a changed one and the person’s own words apart', () => {
    expect(replyWay(draft.body, draft)).toBe('draft');
    expect(replyWay(`${draft.body} Please.`, draft)).toBe('changed');
    expect(replyWay('x'.repeat(DRAFT_MAX), draft)).toBe('changed');
    expect(replyWay('x'.repeat(DRAFT_MAX + 1), draft)).toBe('own');
    expect(replyWay(draft.body, undefined)).toBe('own');
  });
});

describe('the one reply box', () => {
  it('holds the assistant’s draft, says so, and sends it as it is', async () => {
    await show(draft);
    expect(box().value).toBe(draft.body);
    expect(document.body.textContent).toContain(reply.drafted);
    await send();
    expect(sent.approve.mock.calls[0]?.[0]).toEqual({ entityId: 1, itemId: draft.itemId });
    expect(sent.own).not.toHaveBeenCalled();
    expect(box().value).toBe('');
  });

  it('sends a changed draft as the person’s edit of it', async () => {
    await show(draft);
    await type('How deep is the bore?');
    await send();
    expect(sent.edit.mock.calls[0]?.[0]).toEqual({
      entityId: 1,
      itemId: draft.itemId,
      changes: { body: 'How deep is the bore?' },
    });
    expect(sent.approve).not.toHaveBeenCalled();
  });

  it('says before Send that a long reply goes as their own, and sets the draft aside first', async () => {
    await show(draft);
    const long = 'word '.repeat(150).trim();
    await type(long);
    expect(document.body.textContent).toContain(reply.tooLong);
    await send();
    expect(sent.reject.mock.calls[0]?.[0]).toEqual({ entityId: 1, itemId: draft.itemId });
    expect(sent.own.mock.calls[0]?.[0]).toEqual({
      entityId: 1,
      threadId: ID,
      kind: 'text',
      body: long,
      seen: { newestMessageId: NEWEST },
    });
    expect(sent.reject.mock.invocationCallOrder[0]).toBeLessThan(
      sent.own.mock.invocationCallOrder[0] ?? 0,
    );
  });

  const own = 'Our engineer comes on Friday.';

  it('sets aside a draft that came while the person wrote, and sends their words alone', async () => {
    await show(undefined);
    await type(own);
    await again(draft);
    // Whatever was typed stays.
    expect(box().value).toBe(own);
    await send();
    expect(sent.reject.mock.calls[0]?.[0]).toEqual({ entityId: 1, itemId: draft.itemId });
    expect(sent.own.mock.calls[0]?.[0]).toMatchObject({ body: own });
    expect(sent.reject.mock.invocationCallOrder[0]).toBeLessThan(
      sent.own.mock.invocationCallOrder[0] ?? 0,
    );
    // The box is empty, so one more press answers nobody twice.
    expect(box().value).toBe('');
    expect(button(thread.send).disabled).toBe(true);
    expect(sent.approve).not.toHaveBeenCalled();
  });

  it('sets aside a draft that comes while the reply is on its way', async () => {
    await show(undefined);
    await type(own);
    let arrive: (answer: { ok: boolean; data: object }) => void = () => undefined;
    sent.own.mockImplementationOnce(() => new Promise((resolve) => void (arrive = resolve)));
    await send();
    await again(draft);
    await acted(() => {
      arrive({ ok: true, data: {} });
    });
    await settled();
    expect(box().value).toBe('');
    expect(sent.reject.mock.calls[0]?.[0]).toEqual({ entityId: 1, itemId: draft.itemId });
  });

  it('keeps a reply whose draft was decided elsewhere, and sends it at the next press', async () => {
    await show(draft);
    await type('word '.repeat(150).trim());
    sent.reject.mockResolvedValueOnce({ ok: false, error: 'conflict', reference: 'r1' } as never);
    await send();
    expect(sent.own).not.toHaveBeenCalled();
    expect(box().value).toContain('word word');
    await send();
    expect(sent.own).toHaveBeenCalledOnce();
    // The draft that is gone is not set aside again, which would be refused each time.
    expect(sent.reject).toHaveBeenCalledOnce();
  });

  it('leaves spaces a person typed as they are when a draft comes', async () => {
    await show(undefined);
    await type('  ');
    await again(draft);
    expect(box().value).toBe('  ');
  });

  it('sets the draft aside with Clear, and sends nothing', async () => {
    await show(draft);
    await click(button(reply.clear));
    await settled();
    expect(sent.reject).toHaveBeenCalledOnce();
    expect(sent.own).not.toHaveBeenCalled();
    expect(box().value).toBe('');
  });

  it('sends a person’s own words, and offers nothing to send in an empty box', async () => {
    await show(undefined);
    expect(button(thread.send).disabled).toBe(true);
    expect(document.body.textContent).not.toContain(reply.drafted);
    await type('Our engineer comes on Friday.');
    await send();
    expect(sent.own.mock.calls[0]?.[0]).toMatchObject({
      body: 'Our engineer comes on Friday.',
      seen: { newestMessageId: NEWEST },
    });
    expect(onChanged).not.toHaveBeenCalled();
  });

  it('keeps the words of a reply that the chat went on without, and leaves it to the chat to say so', async () => {
    const asRead = {
      changed: ['newestMessageId'],
      now: { newestMessageId: ID },
      by: null,
      at: null,
    };
    sent.own.mockResolvedValueOnce({ ok: false, error: 'changed_since_read', asRead } as never);
    await show(undefined);
    await type('Our engineer comes on Friday.');
    await send();
    expect(box().value).toBe('Our engineer comes on Friday.');
    expect(onChanged.mock.calls[0]?.[0]).toMatchObject({ asRead });
    expect(onSent).not.toHaveBeenCalled();
    expect(document.querySelector('[role="alert"]')).toBeNull();
  });
});
