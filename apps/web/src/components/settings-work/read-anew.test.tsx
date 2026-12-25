// @vitest-environment jsdom
import type { ChangedMeanwhile, DispositionDto } from '@shakti/contracts';
import { useEffect, useState } from 'react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import type { ActionResult } from '../../actions/result';
import { acted, button, click, heldAction, mount, settled, unmount } from '../../testing/mount';

// A form of the settings opened again by the browser's Back, in both ways a browser has: the app's
// own pages, which the router shows as they were read before, and a page the browser kept whole.

const router = { push: vi.fn(), refresh: vi.fn() };
vi.mock('next/navigation', () => ({ useRouter: () => router, usePathname: () => '/settings' }));
let save = heldAction<ActionResult<{ dispositions: DispositionDto[] }>>();
vi.mock('../../actions/crm-settings', () => ({
  setDispositions: (...sent: unknown[]) => save.action(...sent),
}));
// jsdom lays nothing out, so it has nothing to observe or to scroll.
Element.prototype.scrollIntoView = () => undefined;
vi.stubGlobal(
  'ResizeObserver',
  class {
    observe = () => undefined;
    disconnect = () => undefined;
  },
);

const { ReadAnew } = await import('./read-anew');
const { OutcomesForm } = await import('../pipelines/outcomes-form');

const row = (id: number, label: string): DispositionDto => ({
  id: `01990000-0000-7000-8000-${String(id).padStart(12, '0')}`,
  entityId: null,
  segment: null,
  key: 1,
  code: 'interested',
  label,
  nextAction: 'callback',
});

/** What the server sends: one reading of the list, with its mark. */
interface Reading {
  mark: string;
  rows: DispositionDto[];
}
const ARRIVES = 'reading';
/** Puts another reading on the page, as the answer to `router.refresh()` does. */
const arrives = (next: Reading) =>
  acted(() => {
    window.dispatchEvent(new CustomEvent<Reading>(ARRIVES, { detail: next }));
  });

function EditPage({ first }: { first: Reading }) {
  const [reading, setReading] = useState(first);
  useEffect(() => {
    const show = (event: Event) => {
      setReading((event as CustomEvent<Reading>).detail);
    };
    window.addEventListener(ARRIVES, show);
    return () => {
      window.removeEventListener(ARRIVES, show);
    };
  }, []);
  return (
    <ReadAnew read={reading.mark} loading={<p>Loading the form</p>}>
      <OutcomesForm
        scope={{ entityId: null, segment: null }}
        whose="Every company."
        initial={reading.rows}
        back="/settings/call-results"
      />
    </ReadAnew>
  );
}

const box = () => document.querySelector<HTMLInputElement>('input[id$="-label"]');
const text = () => document.body.textContent;
let online = true;
Object.defineProperty(window.navigator, 'onLine', { get: () => online, configurable: true });

async function type(value: string): Promise<void> {
  const input = box();
  if (input === null) throw new Error('no box');
  await acted(() => {
    Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value')?.set?.call(input, value);
    input.dispatchEvent(new Event('input', { bubbles: true }));
  });
}

/** The browser gives the page back: whole as it was left (`persisted`), or as one it loaded. */
const givenBack = (persisted: boolean) =>
  acted(() => {
    window.dispatchEvent(new PageTransitionEvent('pageshow', { persisted }));
  });

let serial = 0;
const reading = (rows: DispositionDto[]): Reading => ({
  mark: `reading ${String((serial += 1))}`,
  rows,
});

beforeEach(() => {
  online = true;
  save = heldAction();
  vi.clearAllMocks();
});
afterEach(unmount);

describe('a form opened again by Back in the app', () => {
  it('after the person’s own save shows the list as it was saved, and saves again', async () => {
    const before = reading([row(1, 'Interested')]);
    await mount(<EditPage first={before} />);
    expect(router.refresh).not.toHaveBeenCalled();
    await type('Very interested');
    await click(button('Save call results'));
    const saved = [row(2, 'Very interested')];
    await save.answer(0, { ok: true, data: { dispositions: saved } });
    await settled();
    expect(router.push).toHaveBeenCalledWith('/settings/call-results');
    await unmount();

    // Back: the router shows the page as it was read before the save.
    await mount(<EditPage first={before} />);
    expect(box()).toBeNull();
    expect(text()).toContain('Loading the form');
    expect(router.refresh).toHaveBeenCalledTimes(1);
    await arrives(reading(saved));
    expect(box()?.value).toBe('Very interested');
    await type('Interested again');
    await click(button('Save call results'));
    // Opened on what is stored now, so nobody is told off for their own change.
    expect(save.action.mock.calls[1]?.[0]).toMatchObject({ opened: [saved[0]?.id] });
  });

  it('is not read twice when it is new, and keeps what is typed when the page is read again', async () => {
    await mount(<EditPage first={reading([row(1, 'Interested')])} />);
    await type('Very interested');
    // Any other refresh of the page: the form stays, as nothing here is old.
    await arrives(reading([row(1, 'Interested')]));
    expect(box()?.value).toBe('Very interested');
    expect(router.refresh).not.toHaveBeenCalled();
  });

  it('waits for the signal when there is none, and says so', async () => {
    const before = reading([row(1, 'Interested')]);
    await mount(<EditPage first={before} />);
    await unmount();
    online = false;
    await mount(<EditPage first={before} />);
    expect(document.querySelector('[role="status"]')?.textContent).toBe(
      'You are not connected to the internet. The form opens once you are.',
    );
    expect(box()).toBeNull();
    expect(router.refresh).not.toHaveBeenCalled();
    online = true;
    await acted(() => {
      window.dispatchEvent(new Event('online'));
    });
    expect(router.refresh).toHaveBeenCalledTimes(1);
    await arrives(reading([row(1, 'Interested')]));
    expect(box()?.value).toBe('Interested');
  });
});

describe('a page the browser kept whole', () => {
  it('is read again before it can be changed when nothing on it is unsaved', async () => {
    await mount(<EditPage first={reading([row(1, 'Interested')])} />);
    await givenBack(false);
    expect(router.refresh).not.toHaveBeenCalled();
    await givenBack(true);
    expect(box()).toBeNull();
    expect(router.refresh).toHaveBeenCalledTimes(1);
    await arrives(reading([row(2, 'Not interested')]));
    expect(box()?.value).toBe('Not interested');
  });

  it('keeps what was typed and not saved, and the save says what changed meanwhile', async () => {
    await mount(<EditPage first={reading([row(1, 'Interested')])} />);
    await type('Very interested');
    await givenBack(true);
    expect(box()?.value).toBe('Very interested');
    expect(router.refresh).not.toHaveBeenCalled();
    await click(button('Save call results'));
    expect(save.action.mock.calls).toHaveLength(1);
    const changed: ChangedMeanwhile = {
      by: ['The other Executive'],
      self: false,
      things: [{ how: 'changed', name: 'Interested' }],
    };
    await save.answer(0, { ok: false, error: 'dispositions_changed_meanwhile', changed });
    await settled();
    expect(document.querySelector('[role="alert"]')?.textContent).toContain(
      'The other Executive changed this list of call results after you opened it on this page.',
    );
    expect(box()?.value).toBe('Very interested');
  });
});
