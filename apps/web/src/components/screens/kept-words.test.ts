import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

// What a person typed and has not sent, kept in the tab under their own id.

const ONE = '01990000-0000-7000-8000-000000000001';
const TWO = '01990000-0000-7000-8000-000000000002';

/** The browser's store of a tab. */
class TabStore {
  [key: string]: unknown;
  getItem(key: string) {
    return Object.hasOwn(this, key) ? (this[key] as string) : null;
  }
  setItem(key: string, value: string) {
    this[key] = value;
  }
  removeItem(key: string) {
    Reflect.deleteProperty(this, key);
  }
}

let store: TabStore;
/** The page's code anew, as after a reload. */
const page = async () => {
  vi.resetModules();
  return import('./kept-words');
};

beforeEach(() => {
  store = new TabStore();
  vi.stubGlobal('window', { sessionStorage: store });
});
afterEach(() => {
  vi.unstubAllGlobals();
});

describe('words kept in the tab', () => {
  it('are there again for the same person after a reload, and gone once taken off', async () => {
    const first = await page();
    first.keepWords(ONE, (w) => ({ ...w, item: { body: 'Yes, tomorrow at ten.' } }));
    const again = await page();
    expect(again.keptWords(ONE)).toEqual({ item: { body: 'Yes, tomorrow at ten.' } });
    expect(again.keptWords(ONE)).toBe(again.keptWords(ONE));
    again.keepWords(ONE, () => ({}));
    expect(Object.keys(store)).toEqual([]);
  });

  it('are never another person’s, with or without a reload between', async () => {
    const words = await page();
    words.keepWords(ONE, () => ({ item: { body: 'For the first person.' } }));
    expect(words.keptWords(TWO)).toEqual({});
    expect(Object.keys(store)).toEqual([]);
    expect(words.keptWords(ONE)).toEqual({});

    words.keepWords(ONE, () => ({ item: { body: 'For the first person.' } }));
    const again = await page();
    expect(again.keptWords(TWO)).toEqual({});
    expect(JSON.stringify(store)).not.toContain('first person');
  });

  it('go when the person signs out', async () => {
    const words = await page();
    words.keepWords(ONE, () => ({ item: { body: 'Not sent.' } }));
    const told = vi.fn();
    const stop = words.watchKeptWords(told);
    words.forgetKeptWords();
    stop();
    expect(told).toHaveBeenCalledTimes(1);
    expect(words.keptWords(ONE)).toEqual({});
    expect(Object.keys(store)).toEqual([]);
  });

  it('are kept by the page where the browser keeps nothing', async () => {
    vi.stubGlobal('window', {
      get sessionStorage() {
        throw new Error('refused');
      },
    });
    const words = await page();
    words.keepWords(ONE, () => ({ item: { body: 'Still here.' } }));
    expect(words.keptWords(ONE)).toEqual({ item: { body: 'Still here.' } });
    words.forgetKeptWords();
    expect(words.keptWords(ONE)).toEqual({});
  });

  it.each(['no words', '[]', '{"item":"text"}', '{"item":{"body":3}}', 'null'])(
    'are none when the store holds something else: %s',
    async (text) => {
      store.setItem(`bos-kept-words:${ONE}`, text);
      expect((await page()).keptWords(ONE)).toEqual({});
    },
  );
});
