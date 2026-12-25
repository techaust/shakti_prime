// @vitest-environment jsdom
import type { KnowledgeFileDto, KnowledgeSearchDto } from '@shakti/contracts';
import { afterEach, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest';
import en from '../../../messages/en.json';
import { button, click, heldAction, mount, settled, unmount } from '../../testing/mount';
import { FilesList, withFirstPage } from './files-list';
import { WordsInside } from './words-inside';

const actions = vi.hoisted(() => ({
  listKnowledgeFiles: vi.fn(),
  recheckKnowledgeFiles: vi.fn(),
  searchKnowledge: vi.fn(),
}));
vi.mock('../../actions/knowledge', () => actions);
vi.mock('next/navigation', () => import('../../testing/navigation'));

const id = (n: number) => `01990000-0000-7000-8000-00000000f${String(n).padStart(3, '0')}`;
const file = (n: number, more: Partial<KnowledgeFileDto> = {}): KnowledgeFileDto => ({
  id: id(n),
  entityId: 1,
  fileId: id(n + 500),
  title: `Guide ${String(n)}`,
  sensitivity: 'management',
  sourceType: 'word',
  state: 'indexed',
  chunks: 2,
  indexedAt: '2026-11-30T06:30:00.000Z',
  errorReason: null,
  createdAt: '2026-11-30T06:30:00.000Z',
  updatedAt: '2026-11-30T06:30:00.000Z',
  ...more,
});
const ANY = { find: '', kind: null, company: null } as const;
const words = en.knowledge;

const list = (files: KnowledgeFileDto[], props: { tellsWho?: boolean; cursor?: string } = {}) => (
  <FilesList
    initial={{ files, nextCursor: props.cursor ?? null }}
    look={{ find: 'guide', kind: 'word', company: 'group' }}
    companyNames={{ 1: 'Shakti Supreme' }}
    tellsWho={props.tellsWho ?? false}
    empty={<p>nothing here</p>}
  />
);

// The parts that load when they are used are there at once.
beforeAll(() => Promise.all([import('./file-standing'), import('./files-more')]));
beforeEach(() => {
  for (const action of Object.values(actions)) action.mockReset();
});
afterEach(async () => {
  vi.useRealTimers();
  await unmount();
});

describe('the list of files', () => {
  it('opens each file on its page, with its kind and whom it is for', async () => {
    await mount(list([file(1), file(2, { entityId: null, state: 'failed' })]));
    const table = document.querySelector('table');
    expect(table?.querySelector('a')?.getAttribute('href')).toBe(`/knowledge/files/${id(1)}`);
    await settled();
    const rows = [...(table?.querySelectorAll('tbody tr') ?? [])].map((r) => r.textContent);
    expect(rows[0]).toBe('Guide 1Word documentShakti Supreme30-11-2026');
    // Only a file that is not ready says where it stands.
    expect(rows[1]).toContain(words.state.failed);
    expect(rows[1]).toContain(words.list.everyCompany);
  });

  it('says who can find a file only to those who may change it', async () => {
    await mount(list([file(1)]));
    expect(document.body.textContent).not.toContain(words.sensitivity.management);
    await unmount();
    await mount(list([file(1)], { tellsWho: true }));
    expect(document.body.textContent).toContain(words.sensitivity.management);
  });

  it('reads the next page with the same filters', async () => {
    actions.listKnowledgeFiles.mockResolvedValue({
      ok: true,
      data: { files: [file(2)], nextCursor: null },
    });
    await mount(list([file(1)], { cursor: 'next-place' }));
    await settled();
    await click(button(en.common.loadMore));
    await settled();
    expect(actions.listKnowledgeFiles).toHaveBeenCalledWith({
      query: 'guide',
      sourceType: 'word',
      company: 'group',
      cursor: 'next-place',
    });
    expect(document.querySelectorAll('tbody tr')).toHaveLength(2);
  });

  it('reads the filtered list again while a file is being read, and stops when it is', async () => {
    vi.useFakeTimers({ toFake: ['setInterval', 'clearInterval'] });
    actions.recheckKnowledgeFiles.mockResolvedValue({
      ok: true,
      data: { files: [file(1)], nextCursor: null },
    });
    await mount(list([file(1, { state: 'waiting' })]));
    await settled();
    expect(document.body.textContent).toContain(words.state.waiting);
    vi.advanceTimersByTime(4_000);
    await settled();
    expect(actions.recheckKnowledgeFiles).toHaveBeenCalledWith({
      query: 'guide',
      sourceType: 'word',
      company: 'group',
    });
    expect(document.body.textContent).not.toContain(words.state.waiting);
    vi.advanceTimersByTime(20_000);
    expect(actions.recheckKnowledgeFiles).toHaveBeenCalledTimes(1);
  });

  it('puts a new file first and keeps the pages read below', () => {
    const all = withFirstPage(
      [file(2, { state: 'waiting' }), file(3), file(4)],
      [file(1), file(2), file(3)],
    );
    expect(all.map((f) => [f.title, f.state])).toEqual([
      ['Guide 1', 'indexed'],
      ['Guide 2', 'indexed'],
      ['Guide 3', 'indexed'],
      ['Guide 4', 'indexed'],
    ]);
  });
});

describe('words inside files', () => {
  const hit = (n: number, position: number, text: string) => ({
    knowledgeFileId: id(n),
    title: `Guide ${String(n)}`,
    position,
    text,
    distance: 0.3,
  });
  const show = async (answer: KnowledgeSearchDto, canAsk = true, filtered = false) => {
    vi.useFakeTimers({ toFake: ['setTimeout', 'clearTimeout'], shouldAdvanceTime: true });
    actions.searchKnowledge.mockResolvedValue({ ok: true, data: answer });
    await mount(<WordsInside find="pump stopped" filtered={filtered} canAsk={canAsk} />);
    vi.advanceTimersByTime(700);
    await settled();
  };

  it('opens the file at the very place, with the words marked', async () => {
    await show({
      available: true,
      hits: [
        hit(1, 2, 'If the pump has <b>stopped</b>, wait.'),
        hit(1, 4, 'Call us.'),
        hit(2, 0, 'Pumps'),
      ],
    });
    expect(document.querySelector('ol a')?.getAttribute('href')).toBe(
      `/knowledge/files/${id(1)}?part=3&find=pump+stopped#part-3`,
    );
    expect(document.querySelector('ol a')?.textContent).toBe('Guide 1, part 3');
    expect([...document.querySelectorAll('mark')].map((m) => m.textContent)).toEqual([
      'pump',
      'stopped',
      'Pumps',
    ]);
    // What a file says is text, never markup.
    expect(document.querySelector('ol b')).toBeNull();
    expect(document.querySelector('[role="status"]')?.textContent).toBe('Found in 2 files.');
    expect(document.body.textContent).toContain(words.found.noOther);
  });

  it('says when nothing is close, and offers the same words to Ask', async () => {
    await show({ available: true, hits: [] });
    expect(document.body.textContent).toContain('No file is close to these words.');
    expect(document.querySelector('ol')).toBeNull();
    expect(document.querySelector('a')?.getAttribute('href')).toBe('/ask?question=pump%20stopped');
  });

  it('names no page a person may not open, and says what the filters do not narrow', async () => {
    await show({ available: true, hits: [] }, false, true);
    expect(document.querySelector('a')).toBeNull();
    expect(document.body.textContent).toContain(words.found.allFiles);
  });

  it('says plainly that the search is not switched on', async () => {
    await show({ available: false, hits: [] });
    expect(document.body.textContent).toContain(words.found.notSwitchedOn);
  });

  it('searches once the typing rests, not for each word on the way', async () => {
    vi.useFakeTimers({ toFake: ['setTimeout', 'clearTimeout'] });
    const search = heldAction();
    actions.searchKnowledge.mockImplementation(search.action);
    await mount(<WordsInside key="a" find="pu" filtered={false} canAsk />);
    vi.advanceTimersByTime(300);
    await unmount();
    vi.advanceTimersByTime(2_000);
    expect(search.action).not.toHaveBeenCalled();
  });
});

it('reads the whole list when nothing narrows it', async () => {
  await mount(
    <FilesList
      initial={{ files: [], nextCursor: null }}
      look={ANY}
      companyNames={{}}
      tellsWho={false}
      empty={<p>nothing here</p>}
    />,
  );
  expect(document.body.textContent).toBe('nothing here');
});
