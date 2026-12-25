// @vitest-environment jsdom
import { act, useState, type ReactNode } from 'react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import type { ActionResult } from '../../actions/result';
import { button, click, mount, settled, unmount } from '../../testing/mount';
import { COMPANY_LOOK, CompaniesInViewProvider, InViewOnly } from './opened-for';
import { SignedInPerson } from './person';
import { RecordWatch, useRecordCommand } from './record-watch';
import { useAsRead } from './use-as-read';
import { useCommand, useQuery } from './use-command';
import { heldWith, HOLD_MS, useHeld } from './use-held';
import { usePress } from './use-press';

// Whatever a press goes through, it says which companies its screen was opened for beside its key
// (docs/07-security.md §3.1), and a press whose answer was lost is looked for by that key: found, its
// first answer is what counts; not found, the next one goes under the same key and says the same.

const pressOutcome = vi.hoisted(() => vi.fn());
vi.mock('../../actions/press', () => ({ pressOutcome }));
vi.mock('next/navigation', () => import('../../testing/navigation'));

const KEY = /^[0-9a-f]{8}-/;
interface Beside {
  key: string;
  openedFor: number[];
}
type Action = (input: unknown, beside?: unknown) => Promise<ActionResult<string>>;
const action = vi.fn<Action>();
const sent = (at: number) => action.mock.calls[at] as [unknown, Beside];
const done = vi.fn();
const LOST = { ok: false, error: 'connection_lost' } as const;

const open = (screen: ReactNode) =>
  mount(
    <CompaniesInViewProvider companies={[1]}>
      <SignedInPerson id="person">{screen}</SignedInPerson>
    </CompaniesInViewProvider>,
  );
const press = async () => {
  await click(button('Press'));
  await settled();
};
/** Time goes by: the looks for a lost press wait for one another, and a held one its ten seconds. */
const passes = (ms: number) =>
  act(async () => {
    await vi.advanceTimersByTimeAsync(ms);
  });

beforeEach(() => {
  action.mockReset();
  pressOutcome.mockReset();
  done.mockReset();
  sessionStorage.clear();
  vi.useFakeTimers({ toFake: ['setTimeout', 'clearTimeout'], shouldAdvanceTime: true });
});
afterEach(async () => {
  vi.useRealTimers();
  await unmount();
});

function Pressed({ place }: { place?: string }) {
  const { run } = usePress(action, { place });
  return (
    <button
      type="button"
      onClick={() => {
        run({ name: 'A' }, done);
      }}
    >
      Press
    </button>
  );
}
function OnRecord() {
  const { run } = useRecordCommand(action);
  return (
    <button
      type="button"
      onClick={() => {
        run({ name: 'A' }, done);
      }}
    >
      Press
    </button>
  );
}
const watched = (
  <RecordWatch version="1" now="Now" lastChange={{ at: '2026-12-25T06:00:00.000Z', byName: null }}>
    <OnRecord />
  </RecordWatch>
);

describe.each([
  ['usePress()', <Pressed key="press" />],
  ['useRecordCommand() inside a RecordWatch', watched],
])('%s', (_name, screen) => {
  it('sends its key with the companies', async () => {
    action.mockResolvedValue({ ok: true, data: 'made' });
    await open(screen);
    await press();
    expect(sent(0)).toEqual([
      { name: 'A' },
      { key: expect.stringMatching(KEY) as string, openedFor: [1] },
    ]);
    expect(done).toHaveBeenCalledWith('made', false);
  });

  it('looks for a lost press by its key, and goes on with its first answer', async () => {
    action.mockResolvedValue(LOST);
    pressOutcome.mockResolvedValue({ ok: true, data: { state: 'saved', answer: 'made' } });
    await open(screen);
    await press();
    await vi.waitFor(() => {
      expect(done).toHaveBeenCalledWith('made', false);
    });
    expect(pressOutcome).toHaveBeenCalledWith({ key: sent(0)[1].key });
    expect(action).toHaveBeenCalledOnce();
  });
});

it('a press told as not saved goes again under its key, with the companies', async () => {
  action.mockResolvedValueOnce(LOST).mockResolvedValueOnce({ ok: true, data: 'made' });
  pressOutcome.mockResolvedValue({ ok: true, data: { state: 'none' } });
  await open(<Pressed place="order:1:dealer" />);
  await press();
  await passes(3_000);
  expect(pressOutcome).toHaveBeenCalledTimes(2);
  await press();
  await vi.waitFor(() => {
    expect(done).toHaveBeenCalledWith('made', false);
  });
  expect(sent(1)[1]).toEqual(sent(0)[1]);
  expect(sent(1)[1].openedFor).toEqual([1]);
});

it('what the page showed (`seen`) goes in the input, and the companies beside it', async () => {
  action
    .mockResolvedValueOnce({
      ok: false,
      error: 'concurrent_change',
      asRead: { changed: ['price'], now: { price: '20' }, at: null, by: null },
    } as unknown as ActionResult<string>)
    .mockResolvedValueOnce({ ok: true, data: 'made' });
  function Seen() {
    const [page] = useState({ price: '10' });
    const { run, failure } = useCommand(action);
    const { seen } = useAsRead(page, failure, {
      price: { label: 'Price', show: (value: string) => value },
    });
    return (
      <button
        type="button"
        onClick={() => {
          run({ seen }, done);
        }}
      >
        Press
      </button>
    );
  }
  await open(<Seen />);
  await press();
  await press();
  expect(action.mock.calls.map(([input]) => input)).toEqual([
    { seen: { price: '10' } },
    { seen: { price: '20' } },
  ]);
  expect([sent(0)[1].openedFor, sent(1)[1].openedFor]).toEqual([[1], [1]]);
});

it('a held press keeps the companies it was made for, also when it goes again', async () => {
  action.mockResolvedValueOnce(LOST).mockResolvedValueOnce({ ok: true, data: 'made' });
  function Held() {
    const [refused, setRefused] = useState<Parameters<typeof heldWith>[0]>();
    const { hold } = useHeld<string, string>({
      send: (one) => action(one.input, heldWith(one)),
      onSent: done,
      onRefused: setRefused,
      onLeaving: () => undefined,
    });
    return (
      <button
        type="button"
        onClick={() => {
          if (refused === undefined) hold('called');
          else hold('called', refused as Parameters<typeof hold>[1]);
        }}
      >
        Press
      </button>
    );
  }
  await open(<Held />);
  await press();
  await passes(HOLD_MS);
  expect(action).toHaveBeenCalledOnce();
  await press();
  await passes(HOLD_MS);
  expect(done).toHaveBeenCalled();
  expect(sent(0)[1]).toEqual({ key: expect.stringMatching(KEY) as string, openedFor: [1] });
  expect(sent(1)[1]).toEqual(sent(0)[1]);
});

describe('a list that reads on (`useQuery()`)', () => {
  let answer: ActionResult<string>;
  const looked = vi.fn();
  beforeEach(() => {
    looked.mockReset();
    window.addEventListener(COMPANY_LOOK, looked);
  });
  afterEach(() => {
    window.removeEventListener(COMPANY_LOOK, looked);
  });
  function List() {
    const { load, failure } = useQuery<string>();
    return (
      <>
        <button
          type="button"
          onClick={() => {
            load(() => Promise.resolve(answer), done);
          }}
        >
          Press
        </button>
        <p>{failure?.error}</p>
      </>
    );
  }

  it('takes no rows read with another company in view, and has the tab look', async () => {
    for (const inView of ['2', '1,2']) {
      answer = { ok: true, data: 'rows', inView };
      await open(<List />);
      await press();
      expect(done).not.toHaveBeenCalled();
      expect(document.querySelector('p')?.textContent).toBe('company_changed');
      await unmount();
    }
    expect(looked).toHaveBeenCalledTimes(2);
  });

  it('takes those of its own company, and what a write answers', async () => {
    await open(<List />);
    answer = { ok: true, data: 'rows', inView: '1' };
    await press();
    // A dial comes through here too: placed for its own company with every one in view, it counts.
    answer = { ok: true, data: 'placed' };
    await press();
    expect(done.mock.calls).toEqual([['rows'], ['placed']]);
    expect(looked).not.toHaveBeenCalled();
  });
});

describe('a page that waits for its company', () => {
  const reload = vi.fn();
  beforeEach(() => {
    reload.mockReset();
    // jsdom's own cannot be spied on, and nothing else of it is read here.
    vi.stubGlobal(
      'window',
      Object.assign(Object.create(window) as object, { location: { reload } }),
    );
  });
  afterEach(() => {
    vi.unstubAllGlobals();
  });

  it('is loaded again by itself when nothing else does it, but not under an open dialog', async () => {
    vi.useFakeTimers({ toFake: ['setInterval', 'clearInterval'], shouldAdvanceTime: true });
    const dialog = document.body.appendChild(document.createElement('div'));
    dialog.setAttribute('role', 'alertdialog');
    await open(<InViewOnly companies="2">The page</InViewOnly>);
    await passes(6_000);
    expect(reload).not.toHaveBeenCalled();
    dialog.remove();
    await passes(5_000);
    expect(reload).toHaveBeenCalledOnce();
  });
});
