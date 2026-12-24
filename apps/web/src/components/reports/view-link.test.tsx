// @vitest-environment jsdom
import type { Route } from 'next';
import type { ReactNode } from 'react';
import { afterEach, expect, it, vi } from 'vitest';
import { acted, mount, unmount } from '../../testing/mount';

// A tab of a report with no signal (docs/runs/phase7/vs-insight.md, review F8): the page stays with
// its figures and says why, where the browser would show an error of its own.

const said = vi.hoisted(() => vi.fn());
vi.mock('@shakti/ui', () => ({ toast: { error: said } }));
vi.mock('next/link', () => ({
  default: ({
    href,
    children,
    onClick,
  }: {
    href: string;
    children: ReactNode;
    onClick: React.MouseEventHandler;
  }) => (
    <a href={href} onClick={onClick}>
      {children}
    </a>
  ),
}));
const { ViewLink } = await import('./view-link');

const OFFLINE = 'There is no internet connection.';

/** Whether pressing the tab goes on to its address. */
async function goes(how: MouseEventInit = {}): Promise<boolean> {
  await mount(
    <ViewLink href={'/reports/funnel?group=caller' as Route} offline={OFFLINE}>
      Caller
    </ViewLink>,
  );
  const press = new MouseEvent('click', { bubbles: true, cancelable: true, ...how });
  let left = false;
  // jsdom follows no link, so the press is asked before it would.
  const ask = (event: Event) => {
    left = !event.defaultPrevented;
    event.preventDefault();
  };
  window.addEventListener('click', ask, { once: true });
  await acted(() => document.querySelector('a')?.dispatchEvent(press));
  return left;
}

afterEach(async () => {
  await unmount();
  vi.restoreAllMocks();
  said.mockClear();
});

it('goes to its address while there is a signal', async () => {
  expect(await goes()).toBe(true);
  expect(said).not.toHaveBeenCalled();
});

it('keeps the page and says why while there is none', async () => {
  vi.spyOn(navigator, 'onLine', 'get').mockReturnValue(false);
  expect(await goes()).toBe(false);
  expect(said).toHaveBeenCalledExactlyOnceWith(OFFLINE);
});

it('leaves a tab asked for in another window to the browser', async () => {
  vi.spyOn(navigator, 'onLine', 'get').mockReturnValue(false);
  expect(await goes({ ctrlKey: true })).toBe(true);
  expect(said).not.toHaveBeenCalled();
});
