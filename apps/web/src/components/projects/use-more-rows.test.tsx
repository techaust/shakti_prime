// @vitest-environment jsdom
import { useState } from 'react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import type { ActionResult } from '../../actions/result';
import { button, click, heldAction, mount, unmount } from '../../testing/mount';
import { LoadMore } from './load-more';
import { useMoreRows } from './use-more-rows';

// A list keeps its place (docs/runs/phase7/vs-projects.md, finding S16): after an act the server
// draws the first page again, and the lines read after it stay and are read again behind it.

interface Row {
  id: string;
  words: string;
}
type Page = ActionResult<{ rows: readonly Row[]; cursor: string | null }>;

const row = (n: number, words = 'as it was'): Row => ({ id: String(n), words });
const page = (rows: readonly Row[], cursor: string | null): Page => ({
  ok: true,
  data: { rows, cursor },
});
let reads = heldAction<Page>();
let next: { first: readonly Row[]; cursor: string | null };
/** The server draws the first page again. */
async function draw(first: readonly Row[], cursor: string | null) {
  next = { first, cursor };
  const asked = reads.action.mock.calls.length;
  await click(button('Drawn again'));
  // The code that reads the rest again comes when it is first needed.
  await vi.waitFor(() => {
    expect(reads.action.mock.calls.length).toBeGreaterThan(asked);
  });
}

function List({ first, cursor }: { first: readonly Row[]; cursor: string | null }) {
  const list = useMoreRows({ rows: first, cursor }, (after) => reads.action(after));
  return (
    <>
      <ol>
        {list.rows.map((r) => (
          <li key={r.id}>{`${r.id} ${r.words}`}</li>
        ))}
      </ol>
      <LoadMore list={list} />
    </>
  );
}

function Screen() {
  const [now, setNow] = useState<{ first: readonly Row[]; cursor: string | null }>({
    first: [row(1), row(2)],
    cursor: 'after 2',
  });
  return (
    <>
      <List {...now} />
      <button
        type="button"
        onClick={() => {
          setNow(next);
        }}
      >
        Drawn again
      </button>
    </>
  );
}

const lines = () => [...document.querySelectorAll('li')].map((li) => li.textContent);

beforeEach(async () => {
  window.matchMedia = vi.fn(() => ({
    matches: false,
    addEventListener: vi.fn(),
    removeEventListener: vi.fn(),
  })) as unknown as typeof window.matchMedia;
  reads = heldAction<Page>();
  await mount(<Screen />);
  await click(button('Load more'));
  await reads.answer(0, page([row(3), row(4)], 'after 4'));
});
afterEach(unmount);

describe('a list drawn again after an act', () => {
  it('keeps the lines read since, and reads them again behind the first page', async () => {
    // The first line is done with, so the page begins with the ones after it.
    await draw([row(2), row(3, 'now')], 'after 3');
    expect(lines()).toEqual(['2 as it was', '3 now', '4 as it was']);
    expect(reads.action).toHaveBeenLastCalledWith('after 3');
    await reads.answer(1, page([row(4, 'now'), row(5)], null));
    expect(lines()).toEqual(['2 as it was', '3 now', '4 now', '5 as it was']);
    expect(() => button('Load more')).toThrow();
  });

  it('is its first page alone when the rest cannot be read, and reads on from there', async () => {
    await draw([row(1, 'now'), row(2)], 'after 2');
    await reads.answer(1, { ok: false, error: 'internal' });
    expect(lines()).toEqual(['1 now', '2 as it was']);
    await click(button('Load more'));
    await reads.answer(2, page([row(3)], null));
    expect(lines()).toEqual(['1 now', '2 as it was', '3 as it was']);
  });
});
