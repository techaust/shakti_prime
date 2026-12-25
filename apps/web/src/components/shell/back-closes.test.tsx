// @vitest-environment jsdom
import { act, useState } from 'react';
import { createRoot, type Root } from 'react-dom/client';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { hearHistoryFirst } from '../screens/history-first';
import { useBackCloses } from './back-closes';

// Back closes what stands over the page, and the page stays (P8 of the people's review). The whole
// of it, with the router and each panel, is `shell-panels.spec.ts`'s.

vi.stubGlobal('IS_REACT_ACT_ENVIRONMENT', true);
hearHistoryFirst();
/** What the router hears: the addresses it would draw. */
const drawn: string[] = [];
window.addEventListener('popstate', () => drawn.push(window.location.pathname));

/** A panel with a button of its own that opens and closes it. */
function Panel() {
  const [open, setOpen] = useState(false);
  useBackCloses(open, () => {
    setOpen(false);
  });
  return (
    <button
      type="button"
      aria-expanded={open}
      onClick={() => {
        setOpen(!open);
      }}
    />
  );
}
const button = () => document.querySelector('button');
const isOpen = () => button()?.getAttribute('aria-expanded') === 'true';

let root: Root;
const change = (open: boolean) =>
  act(async () => {
    if (isOpen() !== open) button()?.click();
    await Promise.resolve();
  });
const back = () =>
  act(async () => {
    window.history.back();
    // jsdom moves in a task of its own, and a mark that is passed over takes a second one.
    await new Promise((resolve) => setTimeout(resolve, 60));
  });
/** Goes to another page, as the router writes one. */
const go = (path: string) => {
  window.history.pushState({ __NA: true }, '', path);
};

beforeEach(async () => {
  go('/leads');
  go('/messages');
  drawn.length = 0;
  root = createRoot(document.body.appendChild(document.createElement('div')));
  await act(async () => {
    root.render(<Panel />);
    await Promise.resolve();
  });
});
afterEach(async () => {
  await act(async () => {
    root.unmount();
    await Promise.resolve();
  });
  document.body.replaceChildren();
});

describe('Back, while a panel is open', () => {
  it('closes it and leaves the page, each time it is opened', async () => {
    for (let time = 0; time < 3; time += 1) {
      await change(true);
      await back();
      expect(isOpen()).toBe(false);
      expect(window.location.pathname).toBe('/messages');
    }
    // The router had nothing to draw.
    expect(drawn).toEqual([]);
    await back();
    expect(window.location.pathname).toBe('/leads');
    expect(drawn).toEqual(['/leads']);
  });

  it('is one press from the page before once the panel was closed another way', async () => {
    await change(true);
    await change(false);
    await change(true);
    await change(false);
    await back();
    expect(window.location.pathname).toBe('/leads');
  });

  it('leads from a page opened in the panel to the page under it, and then before it', async () => {
    await change(true);
    await change(false);
    go('/quotes');
    await back();
    expect(window.location.pathname).toBe('/messages');
    expect(drawn).toEqual(['/messages']);
    await back();
    expect(window.location.pathname).toBe('/leads');
  });

  it('works when the page wrote its own state over the mark meanwhile', async () => {
    await change(true);
    window.history.replaceState({ __NA: true }, '');
    await back();
    expect(isOpen()).toBe(false);
    await change(true);
    window.history.replaceState({ __NA: true }, '');
    await change(false);
    await change(true);
    await change(false);
    await back();
    expect(window.location.pathname).toBe('/leads');
  });
});
