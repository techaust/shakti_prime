// @vitest-environment jsdom
import { NextIntlClientProvider } from 'next-intl';
import { act } from 'react';
import { createRoot, type Root } from 'react-dom/client';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import en from '../../../messages/en.json';

// The filter row of every list with no signal (docs/runs/phase7/vs-shell-panels.md, the lead's note of
// 25-12-2026): the page and what was typed stay, the row says so, and what was asked for goes once
// the signal is back. `no-signal.spec.ts` does the same in a browser, with the router.

const params = vi.hoisted(() => ({ now: new URLSearchParams('view=all') }));
const router = vi.hoisted(() => ({ replace: vi.fn<(address: string, options: object) => void>() }));
vi.mock('next/navigation', () => ({
  useRouter: () => router,
  usePathname: () => '/orders',
  useSearchParams: () => params.now,
}));

const { ListFilters } = await import('./list-filters');

const SAID = `${en.shell.filters.noSignal} ${en.shell.filters.held}`;
let root: Root;
let page: HTMLElement;
let signal: boolean;
const reach = vi.fn<() => Promise<Response>>(() =>
  signal ? Promise.resolve(new Response()) : Promise.reject(new TypeError('Failed to fetch')),
);

/** A moment for the typing's pause and what waits, as the browser's clock and answers go. */
const pass = (ms: number) =>
  act(async () => {
    await vi.advanceTimersByTimeAsync(ms);
  });
async function draw() {
  await act(async () => {
    root.render(
      <NextIntlClientProvider locale="en" messages={en} timeZone="Asia/Kolkata">
        <ListFilters
          label="Find orders"
          search={{ param: 'find', label: 'Find an order', least: 2 }}
          filters={[
            { param: 'mine', label: 'My orders' },
            {
              param: 'state',
              label: 'State',
              all: 'All states',
              options: [{ value: 'held', label: 'Held' }],
            },
          ]}
        />
      </NextIntlClientProvider>,
    );
    await Promise.resolve();
  });
}
const box = () => page.querySelector('input') ?? document.createElement('input');
const mine = () => [...page.querySelectorAll('button')].find((b) => b.textContent === 'My orders');
async function type(words: string) {
  await act(async () => {
    Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value')?.set?.call(box(), words);
    box().dispatchEvent(new Event('input', { bubbles: true }));
    await Promise.resolve();
  });
  await pass(300);
}
async function press(button: HTMLElement | undefined) {
  await act(async () => {
    button?.click();
    await Promise.resolve();
  });
}
function lose() {
  signal = false;
  vi.spyOn(window.navigator, 'onLine', 'get').mockReturnValue(false);
}
async function comeBack() {
  signal = true;
  vi.spyOn(window.navigator, 'onLine', 'get').mockReturnValue(true);
  await act(async () => {
    window.dispatchEvent(new Event('online'));
    await vi.advanceTimersByTimeAsync(0);
  });
}

beforeEach(async () => {
  vi.useFakeTimers();
  vi.stubGlobal('IS_REACT_ACT_ENVIRONMENT', true);
  vi.stubGlobal('fetch', reach);
  signal = true;
  params.now = new URLSearchParams('view=all');
  router.replace.mockImplementation((address) => {
    params.now = new URL(address, window.location.href).searchParams;
  });
  page = document.body.appendChild(document.createElement('div'));
  root = createRoot(page);
  await draw();
});
afterEach(async () => {
  await act(async () => {
    root.unmount();
    await Promise.resolve();
  });
  page.remove();
  vi.restoreAllMocks();
  vi.unstubAllGlobals();
  vi.useRealTimers();
  router.replace.mockReset();
  reach.mockClear();
});

describe('a list’s row with no signal', () => {
  it('asks at once with one, and says nothing', async () => {
    await type('pump');
    expect(router.replace).toHaveBeenCalledExactlyOnceWith('/orders?view=all&find=pump', {
      scroll: false,
    });
    expect(page.textContent).not.toContain(SAID);
    expect(reach).not.toHaveBeenCalled();
  });

  it('goes nowhere, keeps what was typed and says so, until the signal is back', async () => {
    lose();
    await type('pump');
    await pass(10_000);
    expect(router.replace).not.toHaveBeenCalled();
    expect(box().value).toBe('pump');
    expect(page.querySelector('[role="status"]')?.textContent).toBe(SAID);
    await type('pumps for Chomu');
    await comeBack();
    expect(router.replace).toHaveBeenCalledExactlyOnceWith(
      '/orders?view=all&find=pumps+for+Chomu',
      { scroll: false },
    );
    expect(page.textContent).not.toContain(SAID);
    expect(box().value).toBe('pumps for Chomu');
  });

  it('keeps a filter pressed, with the words typed before it', async () => {
    lose();
    await type('pump');
    await press(mine());
    expect(mine()?.getAttribute('aria-pressed')).toBe('true');
    expect(router.replace).not.toHaveBeenCalled();
    await comeBack();
    expect(router.replace).toHaveBeenCalledExactlyOnceWith('/orders?view=all&find=pump&mine=1', {
      scroll: false,
    });
  });

  it('has nothing to wait for once the filter is taken back', async () => {
    lose();
    await press(mine());
    expect(page.textContent).toContain(SAID);
    await press(mine());
    expect(mine()?.getAttribute('aria-pressed')).toBe('false');
    expect(page.textContent).not.toContain(SAID);
    await comeBack();
    expect(router.replace).not.toHaveBeenCalled();
  });

  it('believes an answer and not the browser, which may say too early that it is online', async () => {
    lose();
    await type('pump');
    vi.spyOn(window.navigator, 'onLine', 'get').mockReturnValue(true);
    await act(async () => {
      window.dispatchEvent(new Event('online'));
      await vi.advanceTimersByTimeAsync(0);
    });
    expect(router.replace).not.toHaveBeenCalled();
    signal = true;
    await pass(3000);
    expect(router.replace).toHaveBeenCalledOnce();
    // It asks no more once there is nothing to wait for.
    const asked = reach.mock.calls.length;
    await pass(30_000);
    expect(reach).toHaveBeenCalledTimes(asked);
  });
});

describe('a line that says it is online while nothing arrives', () => {
  /** The browser is about to leave the page for `address`, as the router asks when it has given up. */
  function leaves(address: string, navigationType = 'replace') {
    const event = Object.assign(new Event('navigate', { cancelable: true }), {
      navigationType,
      destination: { url: new URL(address, window.location.href).href, sameDocument: false },
    });
    navigation.dispatchEvent(event);
    return !event.defaultPrevented;
  }
  const navigation = new EventTarget();

  beforeEach(async () => {
    vi.stubGlobal('navigation', navigation);
    await act(async () => {
      root.unmount();
      await Promise.resolve();
    });
    root = createRoot(page);
    await draw();
  });

  it('keeps the page the router would leave, and no other way out', async () => {
    signal = false;
    router.replace.mockImplementation(() => undefined);
    await type('pump');
    expect(router.replace).toHaveBeenCalledOnce();
    let left = true;
    await act(async () => {
      expect(leaves('/customers')).toBe(true);
      expect(leaves('/orders?view=all&find=pump', 'reload')).toBe(true);
      left = leaves('/orders?view=all&find=pump');
      await vi.advanceTimersByTimeAsync(0);
    });
    expect(left).toBe(false);
    expect(page.textContent).toContain(SAID);
    expect(box().value).toBe('pump');
  });
});
