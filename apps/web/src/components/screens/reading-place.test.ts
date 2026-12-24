import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import { watchPresses } from './pause';
import { backToPlace, reloadInPlace } from './reading-place';

const kept = new Map<string, string>();
/** As far down as the page goes for now, and what is told when it grows. */
let end = 0;
let grown: (() => void) | undefined;

const page = Object.assign(new EventTarget(), {
  scrollY: 0,
  location: { href: '', reload: vi.fn() },
  scrollTo(_: number, down: number) {
    page.scrollY = Math.min(down, end);
  },
  sessionStorage: {
    getItem: (key: string) => kept.get(key) ?? null,
    setItem: (key: string, value: string) => kept.set(key, value),
    removeItem: (key: string) => kept.delete(key),
  },
});

class FakeObserver {
  constructor(told: () => void) {
    grown = told;
  }
  observe() {
    return undefined;
  }
  disconnect() {
    grown = undefined;
  }
}

/** The page is loaded again from 640 down, and is `tall` as it works. */
function openedAgain(tall: number) {
  page.scrollY = 640;
  reloadInPlace();
  page.scrollY = 0;
  end = tall;
}
function grows(tall: number) {
  end = tall;
  grown?.();
}

let stop: () => void;
beforeEach(() => {
  kept.clear();
  grown = undefined;
  page.location.href = 'https://bos.test/leads?stage=new';
  page.location.reload.mockClear();
  vi.useFakeTimers({ toFake: ['performance', 'setTimeout'] });
  vi.stubGlobal('window', page);
  vi.stubGlobal('document', { body: {} });
  vi.stubGlobal('ResizeObserver', FakeObserver);
  stop = watchPresses();
});
afterEach(() => {
  vi.stubGlobal('window', page);
  stop();
  vi.useRealTimers();
  vi.unstubAllGlobals();
});

it('brings the person back to where they read, once', () => {
  openedAgain(5_000);
  expect(page.location.reload).toHaveBeenCalledOnce();
  backToPlace();
  expect(page.scrollY).toBe(640);
  expect(grown).toBeUndefined();
  page.scrollY = 0;
  backToPlace();
  expect(page.scrollY).toBe(0);
});

it('goes on as the list comes, and not after that', () => {
  openedAgain(75);
  backToPlace();
  expect(page.scrollY).toBe(75);
  grows(5_000);
  expect(page.scrollY).toBe(640);
  expect(grown).toBeUndefined();
});

it('leaves it to the person once they move, and gives up on a list that does not come', () => {
  openedAgain(75);
  backToPlace();
  vi.advanceTimersByTime(10);
  page.dispatchEvent(new Event('wheel'));
  grows(5_000);
  expect(page.scrollY).toBe(75);
  expect(grown).toBeUndefined();

  openedAgain(75);
  vi.advanceTimersByTime(10);
  backToPlace();
  expect(grown).toBeDefined();
  vi.advanceTimersByTime(10_000);
  expect(grown).toBeUndefined();
});

it('does nothing on another page', () => {
  openedAgain(5_000);
  page.location.href = 'https://bos.test/home';
  backToPlace();
  expect(page.scrollY).toBe(0);
});

it('still loads the page again where nothing can be kept', () => {
  vi.stubGlobal('window', { location: page.location });
  reloadInPlace();
  expect(page.location.reload).toHaveBeenCalledOnce();
  expect(backToPlace).not.toThrow();
});
