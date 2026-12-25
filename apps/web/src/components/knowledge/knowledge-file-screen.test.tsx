// @vitest-environment jsdom
import {
  KNOWLEDGE_TEXT_PARTS,
  type KnowledgeFileFactsDto,
  type KnowledgeFileTextDto,
} from '@shakti/contracts';
import type { ComponentProps } from 'react';
import { afterEach, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest';
import en from '../../../messages/en.json';
import { acted, button, click, mount, settled, unmount } from '../../testing/mount';
import { KnowledgeFileScreen } from './knowledge-file-screen';
import { PARTS_PER_READ, readHolding } from './parts';

const actions = vi.hoisted(() => ({
  archiveKnowledgeFile: vi.fn(),
  correctKnowledgeTranscript: vi.fn(),
  getKnowledgeFileText: vi.fn(),
  openKnowledgeFile: vi.fn(),
  playKnowledgeRecording: vi.fn(),
  recheckKnowledgeFile: vi.fn(),
  recheckKnowledgeFileText: vi.fn(),
  reindexKnowledgeFile: vi.fn(),
}));
vi.mock('../../actions/knowledge', () => actions);
vi.mock('next/navigation', () => import('../../testing/navigation'));

const ID = '01990000-0000-7000-8000-00000000f001';
const FILE: KnowledgeFileFactsDto = {
  id: ID,
  entityId: 1,
  fileId: '01990000-0000-7000-8000-00000000f002',
  title: 'Pump care guide',
  sensitivity: 'staff_ai_ok',
  sourceType: 'pdf',
  state: 'indexed',
  chunks: 3,
  indexedAt: '2026-11-30T06:30:00.000Z',
  errorReason: null,
  createdAt: '2026-11-30T06:30:00.000Z',
  updatedAt: '2026-11-30T06:30:00.000Z',
  transcript: null,
  transcriptCorrectedAt: null,
  addedByName: null,
};
const KEEPER = { entityId: 1, waitingStaleSeconds: 900 };

/** Parts from a place, each saying which it is. */
const textOf = (from: number, count: number, total: number): KnowledgeFileTextDto => ({
  knowledgeFileId: ID,
  total,
  parts: Array.from({ length: count }, (_, i) => ({
    position: from + i,
    text: `Words of place ${String(from + i + 1)}`,
  })),
  next: from + count < total ? from + count : null,
});

type Props = Partial<ComponentProps<typeof KnowledgeFileScreen>>;
const screen = (file: Partial<KnowledgeFileFactsDto> = {}, props: Props = {}) => (
  <KnowledgeFileScreen
    initial={{ ...FILE, ...file }}
    text={textOf(0, 3, 3)}
    company="Shakti Supreme"
    {...props}
  />
);
/** The page as the browser shows it, with the parts that load when they are used. */
const shown = async (
  file: Partial<KnowledgeFileFactsDto> = {},
  props: Props = {},
): Promise<string> => {
  await unmount();
  await mount(screen(file, props));
  await settled();
  return document.body.innerHTML;
};

const words = en.knowledge.file;
const more = () => document.querySelector(`[aria-label="More actions for ${FILE.title}"]`);
/** Opens More and gives the item with these words; the menu loads when it is first used. */
async function moreItem(name: string): Promise<HTMLElement> {
  const trigger = more();
  if (!(trigger instanceof HTMLElement)) throw new Error('no More button');
  await acted(() => {
    trigger.focus();
    trigger.dispatchEvent(new KeyboardEvent('keydown', { key: 'Enter', bubbles: true }));
    trigger.click();
  });
  return vi.waitFor(() => {
    const item = [...document.querySelectorAll<HTMLElement>('[role="menuitem"]')].find((i) =>
      i.textContent.startsWith(name),
    );
    if (item === undefined) throw new Error(`no item "${name}"`);
    return item;
  });
}

// The parts that load when they are used are there at once.
beforeAll(() =>
  Promise.all([
    import('./marked'),
    import('./file-standing'),
    import('./rules-of-file'),
    import('./recording-player'),
    import('./correct-words'),
    import('@shakti/ui/notice-band'),
  ]),
);
beforeEach(() => {
  Element.prototype.scrollIntoView = vi.fn();
  for (const action of Object.values(actions)) action.mockReset();
});
afterEach(async () => {
  await unmount();
  vi.useRealTimers();
});

describe('a file’s page', () => {
  it.each(['pdf', 'photo'] as const)('opens a %s in the browser', async (sourceType) => {
    const html = await shown({ sourceType });
    expect(html).toContain(words.openButton);
    expect(html).not.toContain(words.download);
  });

  it.each(['word', 'excel'] as const)('downloads a file of kind %s', async (sourceType) => {
    const html = await shown({ sourceType });
    expect(html).toContain(words.download);
    expect(html).not.toContain(words.openButton);
  });

  it('says that its text or its rules could not be read, never that there are none', async () => {
    const failed = { error: 'internal' as const, sentence: en.errors.internal, attempt: 0 };
    const html = await shown(
      {},
      { text: textOf(0, 0, 0), textFailure: failed, rules: undefined, rulesFailure: failed },
    );
    expect(html).not.toContain(words.noText);
    expect(html).not.toContain(words.rules.none);
    expect(html).toContain(words.rules.title);
    expect(html.split(en.errors.internal)).toHaveLength(3);
  });

  it('offers nothing the server would refuse', async () => {
    for (const html of [
      await shown({ state: 'archived' }),
      await shown({ state: 'failed', errorReason: 'knowledge_file_rejected' }, { keeper: KEEPER }),
    ]) {
      expect(html).not.toContain(words.openButton);
      expect(html).not.toContain(words.download);
    }
    expect(await shown({ state: 'archived' }, { keeper: KEEPER })).toContain(words.openButton);
  });

  it('keeps who can find it, who added it and its changes for those who may change it', async () => {
    const html = await shown();
    expect(html).not.toContain(en.knowledge.list.whoFinds);
    expect(html).not.toContain(words.addedBy);
    expect(html).not.toContain('More actions');
    const kept = await shown({ addedByName: 'An Executive' }, { keeper: KEEPER });
    expect(kept).toContain(en.knowledge.sensitivity.staff_ai_ok);
    expect(kept).toContain('An Executive');
    expect(kept).toContain('More actions');
  });

  it('shows an archived recording’s player and words only to whoever may add files', async () => {
    const recording = {
      sourceType: 'audio',
      state: 'archived',
      transcript: 'Pump ki service har chhe mahine.',
    } as const;
    const none = { text: textOf(0, 0, 0) };
    expect(await shown(recording, none)).not.toContain('Pump ki service');
    expect(await shown(recording, { ...none, keeper: KEEPER })).toContain('Pump ki service');
  });

  it('says a recording is archived where its company is out of reach, not that storage failed', async () => {
    const recording = { sourceType: 'audio', state: 'archived', entityId: null } as const;
    const html = await shown(recording, { keeper: KEEPER, audio: { archived: true } });
    expect(html).toContain(en.errors.knowledge_file_archived);
    expect(html).not.toContain(words.cannotPlay);
    expect(await shown(recording, { keeper: KEEPER })).toContain(words.cannotPlay);
  });

  it('writes what a file says as text, never as markup', async () => {
    const text = textOf(0, 1, 1);
    const html = await shown(
      { title: '<img src=x>' },
      {
        text: {
          ...text,
          parts: [{ position: 0, text: '<script>alert(1)</script> pump <b>on</b>' }],
        },
        part: 1,
        find: 'pump',
      },
    );
    expect(html).not.toMatch(/<script|<img src=x|<b>on/);
    expect(html).toContain('&lt;script&gt;');
  });
});

describe('a file opened at a place', () => {
  it('reads as many parts at a time as the server answers', () => {
    expect(PARTS_PER_READ).toBe(KNOWLEDGE_TEXT_PARTS);
    expect([1, 20, 21, 45].map(readHolding)).toEqual([0, 0, 20, 40]);
  });

  it('goes to the part, says which it is, and marks there the words it was found by', async () => {
    await mount(screen({}, { part: 2, find: 'place 2' }));
    const place = document.getElementById('part-2');
    expect(place?.contains(document.activeElement)).toBe(true);
    expect(document.activeElement?.textContent).toBe('Part 2 of 3. The place you opened');
    expect([...document.querySelectorAll('mark')].map((m) => m.textContent)).toEqual([
      'place',
      '2',
    ]);
    expect([...document.querySelectorAll('mark')].every((m) => place?.contains(m))).toBe(true);
  });

  it('says that a place has gone, and shows the text from its start', async () => {
    const html = await shown({}, { part: 9 });
    expect(html).toContain(words.partGone);
    expect(html).toContain('Words of place 1');
    expect(html).not.toMatch(new RegExp(`<h3[^>]*>[^<]*${words.opened}`));
  });

  it('reads on, before and after, without a part twice', async () => {
    actions.getKnowledgeFileText.mockImplementation(({ from }: { from: number }) =>
      Promise.resolve({ ok: true, data: textOf(from, Math.min(20, 45 - from), 45) }),
    );
    await mount(screen({}, { part: 25, text: textOf(20, 20, 45) }));
    await click(button(words.after));
    await click(button(words.before));
    await settled();
    expect(actions.getKnowledgeFileText.mock.calls.map(([sent]) => sent as unknown)).toEqual([
      { knowledgeFileId: ID, from: 40 },
      { knowledgeFileId: ID, from: 0 },
    ]);
    const parts = [...document.querySelectorAll('h3')].map((h) => h.textContent.split('.')[0]);
    expect(parts).toEqual(Array.from({ length: 45 }, (_, i) => `Part ${String(i + 1)} of 45`));
    expect(document.body.textContent).not.toContain(words.after);
    expect(document.body.textContent).not.toContain(words.before);
  });
});

describe('a file being read', () => {
  it('shows its text by itself once it has been read', async () => {
    vi.useFakeTimers({ toFake: ['setInterval', 'clearInterval'] });
    actions.recheckKnowledgeFile.mockResolvedValue({ ok: true, data: FILE });
    actions.recheckKnowledgeFileText.mockResolvedValue({ ok: true, data: textOf(0, 1, 1) });
    await mount(screen({ state: 'waiting' }, { text: textOf(0, 0, 0) }));
    expect(document.body.textContent).toContain(words.waiting.title);
    expect(document.body.textContent).toContain(words.noText);
    vi.advanceTimersByTime(4_000);
    await settled();
    expect(document.body.textContent).toContain('Words of place 1');
    expect(document.body.textContent).not.toContain(words.waiting.title);
    vi.advanceTimersByTime(20_000);
    expect(actions.recheckKnowledgeFile).toHaveBeenCalledTimes(1);
  });
});

describe('correcting the words of a recording', () => {
  const recording = { sourceType: 'audio', transcript: 'Pump ki sarvice.' } as const;

  it('opens one box from More, saves it with the page’s button and shows the words as kept', async () => {
    actions.correctKnowledgeTranscript.mockResolvedValue({
      ok: true,
      data: { ...FILE, ...recording, transcript: 'Pump ki service. [phone]', state: 'waiting' },
    });
    await mount(screen(recording, { keeper: KEEPER }));
    expect(document.querySelector('textarea')).toBeNull();
    await click(await moreItem(words.correct));
    await vi.waitFor(() => {
      expect(document.querySelector('textarea')).not.toBeNull();
    });
    const box = document.querySelector('textarea');
    expect(box?.value).toBe('Pump ki sarvice.');
    expect(document.activeElement).toBe(box);
    await click(button(en.knowledge.correcting.saveButton));
    await settled();
    expect(actions.correctKnowledgeTranscript).toHaveBeenCalledWith(
      {
        entityId: 1,
        knowledgeFileId: ID,
        transcript: 'Pump ki sarvice.',
        seen: { transcriptCorrectedAt: null },
      },
      expect.anything(),
    );
    expect(document.querySelector('textarea')).toBeNull();
    expect(document.body.textContent).toContain('Pump ki service. [phone]');
  });

  it('does not save over a colleague’s words unread: shows them, and keeps what was typed', async () => {
    const correctedAt = '2026-12-24T06:00:00.000Z';
    actions.correctKnowledgeTranscript.mockResolvedValue({
      ok: false,
      error: 'changed_since_read',
      asRead: {
        changed: ['transcriptCorrectedAt'],
        now: { transcriptCorrectedAt: correctedAt },
        by: null,
        at: correctedAt,
      },
    });
    actions.recheckKnowledgeFile.mockResolvedValue({
      ok: true,
      data: {
        ...FILE,
        ...recording,
        transcript: 'Their words.',
        transcriptCorrectedAt: correctedAt,
      },
    });
    await mount(screen(recording, { keeper: KEEPER }));
    await click(await moreItem(words.correct));
    const box = await vi.waitFor(() => {
      const found = document.querySelector('textarea');
      if (found === null) throw new Error('no box');
      return found;
    });
    await acted(() => {
      Object.getOwnPropertyDescriptor(HTMLTextAreaElement.prototype, 'value')?.set?.call(
        box,
        'My words.',
      );
      box.dispatchEvent(new Event('input', { bubbles: true }));
    });
    await click(button(en.knowledge.correcting.saveButton));
    await settled();
    expect(document.body.textContent).toContain(en.common.changed.heading);
    await click(button(en.common.changed.openAgain));
    await settled();
    expect(box.value).toBe('My words.');
    expect(document.body.textContent).toContain(en.knowledge.correcting.keptNow);
    expect(document.body.textContent).toContain('Their words.');
    expect(document.body.textContent).not.toContain(en.common.changed.heading);
    actions.correctKnowledgeTranscript.mockResolvedValue({
      ok: true,
      data: { ...FILE, ...recording, transcript: 'My words.', state: 'waiting' },
    });
    await click(button(en.knowledge.correcting.saveButton));
    await settled();
    expect(
      actions.correctKnowledgeTranscript.mock.calls.map(
        ([sent]) => (sent as { seen: unknown }).seen,
      ),
    ).toEqual([{ transcriptCorrectedAt: null }, { transcriptCorrectedAt: correctedAt }]);
  });

  it('keeps the box and its words when the save is refused', async () => {
    actions.correctKnowledgeTranscript.mockResolvedValue({
      ok: false,
      error: 'knowledge_transcript_not_roman',
    });
    await mount(screen(recording, { keeper: KEEPER }));
    await click(await moreItem(words.correct));
    await vi.waitFor(() => {
      expect(document.querySelector('textarea')).not.toBeNull();
    });
    await click(button(en.knowledge.correcting.saveButton));
    await settled();
    expect(document.querySelector('textarea')?.value).toBe('Pump ki sarvice.');
    expect(document.querySelector('[role="alert"]')?.textContent).toContain(
      en.errors.knowledge_transcript_not_roman,
    );
  });

  it('cannot be opened while the recording is being read', async () => {
    await mount(screen({ ...recording, state: 'waiting' }, { keeper: KEEPER }));
    const item = await moreItem(words.correct);
    expect(item.getAttribute('aria-disabled')).toBe('true');
    expect(item.textContent).toContain(words.correctWait);
  });
});

describe('archiving a file', () => {
  it('asks once, and does nothing when it is kept', async () => {
    await mount(screen({}, { keeper: KEEPER }));
    await click(await moreItem(words.archive.archiveButton));
    await click(await vi.waitFor(() => button(words.archive.keepIt)));
    await settled();
    expect(actions.archiveKnowledgeFile).not.toHaveBeenCalled();
  });

  it('archives it on the answer and goes back to Files', async () => {
    actions.archiveKnowledgeFile.mockResolvedValue({ ok: true, data: FILE });
    const { router } = await import('../../testing/navigation');
    router.push.mockClear();
    await mount(screen({}, { keeper: KEEPER }));
    await click(await moreItem(words.archive.archiveButton));
    await vi.waitFor(() => button(words.archive.keepIt));
    await click(button(words.archive.archiveButton));
    await settled();
    expect(actions.archiveKnowledgeFile).toHaveBeenCalledWith(
      { entityId: 1, knowledgeFileId: ID },
      expect.anything(),
    );
    expect(router.push).toHaveBeenCalledWith('/knowledge');
  });
});

describe('the rules a file gave', () => {
  it('names each with its state and opens it in the Playbook', async () => {
    const html = await shown(
      {},
      {
        rules: {
          rules: [
            {
              id: ID,
              entityId: null,
              type: 'policy',
              title: 'No promise about subsidy',
              state: 'approved',
              sourcePosition: 0,
            },
          ],
          more: false,
        },
      },
    );
    expect(html).toContain(`/knowledge/playbook?rule=${ID}`);
    expect(html).toContain('No promise about subsidy');
    expect(await shown()).not.toContain(words.rules.title);
  });
});
