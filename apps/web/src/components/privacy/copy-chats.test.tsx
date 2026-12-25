// @vitest-environment jsdom
import type { PrivacyCopyChatDto, PrivacyRequestDto } from '@shakti/contracts';
import { afterEach, describe, expect, it, vi } from 'vitest';
import en from '../../../messages/en.json';
import type { ActionResult } from '../../actions/result';
import { acted, mount, settled, unmount } from '../../testing/mount';
import { CopyChats } from './copy-chats';

/** The answers of the saves under way, given when a test says so. */
const answers = vi.hoisted(() => [] as ((answer: ActionResult<unknown>) => void)[]);
const sent = vi.hoisted(() => [] as unknown[]);
vi.mock('../../actions/privacy', () => ({
  choosePrivacyCopyChat: (input: unknown) => {
    sent.push(input);
    return new Promise<ActionResult<unknown>>((resolve) => answers.push(resolve));
  },
}));
const read = vi.hoisted(() => ({ times: 0 }));
vi.mock('next/navigation', () => ({
  useRouter: () => ({
    refresh: () => {
      read.times += 1;
    },
  }),
}));

const { chats: words } = en.privacy.copy;
const REQUEST = { id: '01a2a4b1-de10-7043-9c48-dc321fda95b7', entityId: 1 };
const CHAT: PrivacyCopyChatDto = {
  kind: 'chat',
  recordId: '01a2a4b1-de10-7043-9c48-000000000001',
  entityId: 1,
  at: '2026-11-20T05:00:00.000Z',
  closed: null,
  uploadedBy: null,
  text: 'When will the pump come?',
  detail: null,
  customer: null,
  owner: null,
  namesAsker: false,
  order: null,
  choice: null,
};

const shown = async (
  chats: readonly PrivacyCopyChatDto[],
  state: PrivacyRequestDto['state'] = 'in_progress',
) => {
  await mount(
    <CopyChats
      request={{ ...REQUEST, state } as unknown as PrivacyRequestDto}
      chats={chats}
      companies={{}}
    />,
  );
  // The choice's own code comes a moment after the page.
  await vi.waitFor(async () => {
    await settled();
    expect(document.querySelector('.animate-pulse')).toBeNull();
  });
};
const radio = (value: string) =>
  document.querySelector<HTMLInputElement>(`input[type="radio"][value="${value}"]`);
const text = () => document.body.textContent;

afterEach(async () => {
  answers.length = 0;
  sent.length = 0;
  read.times = 0;
  await unmount();
});

describe('the chats a copy leaves out', () => {
  it('are not spoken of when there are none', async () => {
    await shown([]);
    expect(text()).not.toContain(words.title);
  });

  it('say what was written last, and take whose each is as it is pressed', async () => {
    await shown([CHAT]);
    expect(text()).toContain(CHAT.text);
    expect(text()).toContain(words.intro);
    expect([radio('theirs')?.checked, radio('not_theirs')?.checked]).toEqual([false, false]);
    await acted(() => radio('theirs')?.click());
    expect(sent).toEqual([
      {
        entityId: 1,
        requestId: REQUEST.id,
        threadId: CHAT.recordId,
        choice: 'theirs',
        seen: { at: CHAT.at },
      },
    ]);
    // Another press waits for the first to be saved: what is shown is what was saved last.
    await acted(() => radio('not_theirs')?.click());
    expect(sent).toHaveLength(1);
    expect(radio('theirs')?.checked).toBe(true);
    answers[0]?.({ ok: true, data: {} });
    await settled();
    await acted(() => radio('not_theirs')?.click());
    expect(sent[1]).toMatchObject({ choice: 'not_theirs' });
    answers[1]?.({ ok: true, data: {} });
    await settled();
  });

  it('go back to what was saved when a press is not, and say why', async () => {
    await shown([{ ...CHAT, choice: 'not_theirs' }]);
    await acted(() => radio('theirs')?.click());
    answers[0]?.({ ok: false, error: 'internal' });
    await settled();
    expect(radio('not_theirs')?.checked).toBe(true);
    // Why it was not saved is said in words that come when they are first needed.
    await vi.waitFor(async () => {
      await settled();
      expect(document.querySelector('li [role="alert"]')?.textContent ?? '').toContain(
        en.errors.internal,
      );
    });
    expect(read.times).toBe(0);
    await acted(() => radio('theirs')?.click());
    answers[1]?.({ ok: false, error: 'privacy_item_missing' });
    await settled();
    expect(read.times).toBe(1);
  });

  it('ask to open the case again when a message came since it was read', async () => {
    await shown([CHAT]);
    await acted(() => radio('theirs')?.click());
    const at = '2026-11-20T06:00:00.000Z';
    answers[0]?.({
      ok: false,
      error: 'changed_since_read',
      asRead: { changed: ['at'], by: null, at, now: { at } },
    } as unknown as ActionResult<unknown>);
    await settled();
    expect(radio('theirs')?.checked).toBe(false);
    // The notice's code comes when it is first needed.
    await vi.waitFor(async () => {
      await settled();
      expect(text()).toContain(en.common.changed.heading);
    });
    expect(text()).toContain(words.lastMessage);
    const open = [...document.querySelectorAll('button')].find(
      (b) => b.textContent === en.common.changed.openAgain,
    );
    await acted(() => open?.click());
    expect(read.times).toBe(1);
  });

  it('are left to a colleague who can open them, and only told once the case is answered', async () => {
    await shown([{ ...CHAT, closed: 'elsewhere', text: null }]);
    expect(text()).toContain(words.hidden);
    expect(radio('theirs')).toBeNull();
    expect(text()).toContain(words.notChosen);
    await unmount();
    await shown([{ ...CHAT, choice: 'theirs' }], 'answered');
    expect(text()).toContain(words.answered);
    expect(radio('theirs')).toBeNull();
    expect(text()).toContain(en.activity.values.privacyItemChoice.theirs);
  });
});
