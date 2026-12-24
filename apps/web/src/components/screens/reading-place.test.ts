import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import { backToPlace, reloadInPlace } from './reading-place';

const kept = new Map<string, string>();
const page = {
  scrollY: 640,
  location: { href: 'https://bos.test/leads?stage=new', reload: vi.fn() },
  scrollTo: vi.fn(),
  sessionStorage: {
    getItem: (key: string) => kept.get(key) ?? null,
    setItem: (key: string, value: string) => kept.set(key, value),
    removeItem: (key: string) => kept.delete(key),
  },
};

beforeEach(() => {
  kept.clear();
  vi.clearAllMocks();
  Object.assign(page, { scrollY: 640 });
  page.location.href = 'https://bos.test/leads?stage=new';
  vi.stubGlobal('window', page);
});
afterEach(() => {
  vi.unstubAllGlobals();
});

it('brings the person back to where they read, once', () => {
  reloadInPlace();
  expect(page.location.reload).toHaveBeenCalledOnce();
  page.scrollY = 0;
  backToPlace();
  expect(page.scrollTo).toHaveBeenCalledExactlyOnceWith(0, 640);
  backToPlace();
  expect(page.scrollTo).toHaveBeenCalledOnce();
});

it('leaves alone who is back already, or on another page', () => {
  reloadInPlace();
  backToPlace();
  reloadInPlace();
  page.scrollY = 0;
  page.location.href = 'https://bos.test/home';
  backToPlace();
  expect(page.scrollTo).not.toHaveBeenCalled();
});

it('still loads the page again where nothing can be kept', () => {
  vi.stubGlobal('window', { ...page, sessionStorage: undefined });
  reloadInPlace();
  expect(page.location.reload).toHaveBeenCalledOnce();
  expect(backToPlace).not.toThrow();
});
