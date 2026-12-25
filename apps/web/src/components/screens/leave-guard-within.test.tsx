// @vitest-environment jsdom
import { useState } from 'react';
import { afterEach, beforeAll, beforeEach, expect, it, vi } from 'vitest';
import en from '../../../messages/en.json';
import { button, click, mount, settled, unmount } from '../../testing/mount';
import { hearHistoryFirst } from './history-first';
import { useLeaveGuard } from './use-leave-guard';

// A page that keeps its choices in the address (the Agent Inbox): a move from one to another is no
// leaving, however it is made, and the way out is asked about and comes back to the same place.

const router = vi.hoisted(() => ({ push: vi.fn() }));
vi.mock('next/navigation', () => ({ useRouter: () => router }));

const within = (address: URL) => address.pathname === '/list';
/** What the router hears of Back and Forward. */
const heard = vi.fn();

function List() {
  const [unsaved, setUnsaved] = useState(false);
  const guard = useLeaveGuard(unsaved, { within });
  return (
    <>
      <button
        type="button"
        onClick={() => {
          setUnsaved(true);
        }}
      >
        Type
      </button>
      <a href="/list?item=b">Next item</a>
      <a href="/record">Record</a>
      {guard.question}
    </>
  );
}

const link = (name: string) => {
  const found = [...document.querySelectorAll('a')].find((a) => a.textContent === name);
  if (found === undefined) throw new Error(`no link ${name}`);
  return found;
};
const asked = () => document.querySelector('[role="alertdialog"], [role="dialog"]') !== null;
const at = () => window.location.pathname + window.location.search;

async function go(by: number, to: string): Promise<void> {
  window.history.go(by);
  await vi.waitFor(() => {
    expect(at()).toBe(to);
  });
  await settled();
}

beforeAll(async () => {
  hearHistoryFirst();
  window.addEventListener('popstate', heard);
  await import('./leave-question');
});
beforeEach(async () => {
  window.history.pushState(null, '', '/before');
  window.history.pushState(null, '', '/list');
  window.history.pushState(null, '', '/list?item=a');
  await mount(<List />);
  await settled();
  await click(button('Type'));
  heard.mockClear();
});
afterEach(unmount);

it('asks nothing between the places of the page, and the router hears each move', async () => {
  await click(link('Next item'));
  expect(asked()).toBe(false);
  await go(-1, '/list');
  expect(asked()).toBe(false);
  expect(heard).toHaveBeenCalledTimes(1);
  await go(1, '/list?item=a');
  expect(heard).toHaveBeenCalledTimes(2);
});

it('asks on the way out by a link, and by Back, which returns to the same place', async () => {
  await click(link('Record'));
  await settled();
  expect(asked()).toBe(true);
  await click(button(en.unsaved.keep));
  await settled();
  expect(router.push).not.toHaveBeenCalled();

  await go(-1, '/list');
  heard.mockClear();
  window.history.back();
  await vi.waitFor(async () => {
    await settled();
    expect(asked()).toBe(true);
  });
  await vi.waitFor(() => {
    expect(at()).toBe('/list');
  });
  // The router never heard that the page was left, nor that it came back.
  expect(heard).not.toHaveBeenCalled();
});
