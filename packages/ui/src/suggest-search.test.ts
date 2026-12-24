import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { PAUSE_MS, suggestPlace, suggestSearch, type SuggestState } from './suggest-search';

/** A server whose every answer the test gives by hand, in any order. */
function server() {
  const asked: {
    words: string;
    signal: AbortSignal;
    answer: (items: string[]) => Promise<void>;
    fail: () => Promise<void>;
  }[] = [];
  const find = (words: string, signal: AbortSignal) =>
    new Promise<string[]>((resolve, reject) => {
      const settle = () => vi.advanceTimersByTimeAsync(0).then(() => undefined);
      asked.push({
        words,
        signal,
        answer: (items) => {
          resolve(items);
          return settle();
        },
        fail: () => {
          reject(new Error('no line'));
          return settle();
        },
      });
    });
  return { asked, find };
}

describe('suggestSearch', () => {
  beforeEach(() => {
    vi.useFakeTimers();
  });
  afterEach(() => {
    vi.useRealTimers();
  });

  function box(from = 2) {
    const shown: SuggestState<string>[] = [];
    const { asked, find } = server();
    const search = suggestSearch<string>((state) => shown.push(state), from);
    return {
      asked,
      search,
      now: () => shown.at(-1),
      type: async (text: string, pause = PAUSE_MS) => {
        search.typed(text, find);
        await vi.advanceTimersByTimeAsync(pause);
      },
      find,
    };
  }

  it('asks once for a word typed fast, and says at once that it is looking', async () => {
    const b = box();
    await b.type('pu', 50);
    expect(b.now()).toEqual({ kind: 'waiting', long: false });
    await b.type('pum', 50);
    await b.type('pump');
    expect(b.asked.map((a) => a.words)).toEqual(['pump']);
    await b.asked[0]?.answer(['5 HP']);
    expect(b.now()).toEqual({ kind: 'found', items: ['5 HP'] });
  });

  it('never shows a late answer, nor a late failure, nor what earlier words found', async () => {
    const b = box();
    await b.type('pump');
    await b.type('panel');
    expect(b.asked[0]?.signal.aborted).toBe(true);
    await b.asked[1]?.answer(['540 W']);
    await b.asked[0]?.answer(['5 HP']);
    expect(b.now()).toEqual({ kind: 'found', items: ['540 W'] });

    await b.type('panels');
    expect(b.now()).toEqual({ kind: 'waiting', long: false });
    await b.type('starter');
    await b.asked[2]?.fail();
    expect(b.now()).toEqual({ kind: 'waiting', long: false });
  });

  it('shows nothing once it is closed or the words are too few', async () => {
    const b = box();
    await b.type('pump');
    b.search.close();
    await b.asked[0]?.answer(['5 HP']);
    expect(b.now()).toEqual({ kind: 'closed' });
    await b.type('pump');
    await b.type(' p ');
    await b.asked[1]?.answer(['5 HP']);
    expect(b.now()).toEqual({ kind: 'closed' });
    expect(b.asked).toHaveLength(2);
  });

  it('does not ask again for a space more', async () => {
    const b = box();
    await b.type('5 hp');
    await b.type('5  hp ');
    expect(b.asked.map((a) => a.words)).toEqual(['5 hp']);
  });

  it('closes when the page itself changes the words, and drops the answer to the old ones', async () => {
    const b = box();
    b.search.drawn('');
    b.search.typed('wire', b.find);
    b.search.drawn('wire');
    await vi.advanceTimersByTimeAsync(PAUSE_MS);
    b.search.drawn('wire');
    expect(b.now()).toEqual({ kind: 'waiting', long: false });
    b.search.drawn('');
    expect(b.now()).toEqual({ kind: 'closed' });
    expect(b.asked[0]?.signal.aborted).toBe(true);
    await b.asked[0]?.answer(['Copper wire']);
    expect(b.now()).toEqual({ kind: 'closed' });
  });

  it('goes on when the page writes what is typed in its own way', async () => {
    const b = box();
    b.search.drawn('');
    b.search.typed('sp-05', b.find);
    b.search.drawn('SP-05');
    b.search.typed('sp-05 ', b.find);
    b.search.drawn('SP-05 ');
    await vi.advanceTimersByTimeAsync(PAUSE_MS);
    await b.asked[0]?.answer(['5 HP']);
    b.search.drawn('SP-05 ');
    expect(b.now()).toEqual({ kind: 'found', items: ['5 HP'] });
  });

  it('says that nothing is found, and tries again after a failure', async () => {
    const b = box();
    await b.type('tank');
    await b.asked[0]?.answer([]);
    expect(b.now()).toEqual({ kind: 'nothing' });
    await b.type('pump');
    await b.asked[1]?.fail();
    expect(b.now()).toEqual({ kind: 'failed' });
    b.search.again(b.find);
    await vi.advanceTimersByTimeAsync(0);
    expect(b.asked[2]?.words).toBe('pump');
    await b.asked[2]?.answer(['5 HP']);
    expect(b.now()).toEqual({ kind: 'found', items: ['5 HP'] });
  });

  it('counts a search that throws at once as failed', async () => {
    const shown: SuggestState<string>[] = [];
    const search = suggestSearch<string>((state) => shown.push(state), 1);
    search.typed('a', () => {
      throw new Error('no line');
    });
    await vi.advanceTimersByTimeAsync(PAUSE_MS);
    expect(shown.at(-1)).toEqual({ kind: 'failed' });
  });

  it('marks a wait that lasts, until the answer is there', async () => {
    const b = box();
    await b.type('pump', PAUSE_MS + 1000);
    expect(b.now()).toEqual({ kind: 'waiting', long: true });
    await b.asked[0]?.answer(['5 HP']);
    await vi.advanceTimersByTimeAsync(5000);
    expect(b.now()).toEqual({ kind: 'found', items: ['5 HP'] });
  });
});

describe('suggestPlace', () => {
  const screen = { left: 0, top: 0, width: 1280, height: 800 };

  it('stands under the box, as wide as it is', () => {
    expect(suggestPlace({ left: 300, top: 100, bottom: 136, width: 400 }, screen)).toEqual({
      left: 300,
      width: 400,
      top: 140,
      above: false,
      maxHeight: 320,
    });
  });

  it('goes above a box near the foot', () => {
    expect(suggestPlace({ left: 300, top: 700, bottom: 736, width: 400 }, screen)).toEqual({
      left: 300,
      width: 400,
      top: 696,
      above: true,
      maxHeight: 320,
    });
  });

  it("stays in what a phone's keyboard leaves in sight", () => {
    const phone = { left: 0, top: 120, width: 360, height: 380 };
    const place = suggestPlace({ left: 32, top: 180, bottom: 224, width: 296 }, phone);
    expect(place.top).toBe(228);
    // The keyboard starts at 500.
    expect(place.top + place.maxHeight).toBe(492);
  });

  it('is wide enough to read beside a small box, and never past the edge', () => {
    const place = suggestPlace(
      { left: 200, top: 100, bottom: 144, width: 100 },
      { left: 0, top: 0, width: 320, height: 600 },
    );
    expect(place).toMatchObject({ left: 56, width: 256 });
  });
});
