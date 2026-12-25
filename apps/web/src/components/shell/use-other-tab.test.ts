import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import type { InView } from '../screens/company-tabs';

// One tab of two (docs/08-design-system.md §5): what it does when the company, a cookie they share,
// is changed in the other one. The server is what `browser.cookie` says; the journeys
// (`e2e/two-tabs.spec.ts`) run it in a browser.

interface Browser {
  cookie: number | null;
  signedIn: boolean;
  refuse: boolean;
  refreshed: number;
  looks: number;
}
const browser = vi.hoisted((): Browser => ({
  cookie: 1,
  signedIn: true,
  refuse: false,
  refreshed: 0,
  looks: 0,
}));
vi.mock('next/navigation', () => ({
  useRouter: () => router,
}));
const router = {
  refresh: () => {
    browser.refreshed += 1;
  },
};
vi.mock('../../actions/company', () => ({
  companyInView: () => {
    browser.looks += 1;
    return Promise.resolve(
      browser.signedIn
        ? { ok: true, data: { company: browser.cookie } }
        : { ok: false, error: 'connection_lost' },
    );
  },
  stayInCompany: (input: { company: number | null }) => {
    if (browser.refuse) return Promise.resolve({ ok: false, error: 'forbidden' });
    browser.cookie = input.company;
    return Promise.resolve({ ok: true, data: input });
  },
}));

/** The other tabs: what they were told, and what they say. */
class FakeChannel extends EventTarget {
  static told: InView[] = [];
  static tab: FakeChannel | undefined;
  constructor() {
    super();
    // One for the tab, whichever test opened it first.
    FakeChannel.tab = this;
  }
  postMessage(company: InView) {
    FakeChannel.told.push(company);
  }
}
vi.stubGlobal('BroadcastChannel', FakeChannel);

/** A place on the page as far as the focus goes: the question's button, or a box on the page. */
class FakePlace extends EventTarget {
  isConnected = true;
  focused = 0;
  constructor(readonly inQuestion: boolean) {
    super();
  }
  closest() {
    return this.inQuestion ? this : null;
  }
  focus() {
    this.focused += 1;
  }
}
const goOnHere = new FakePlace(true);

/** Something happens on the page at `target`; whether it was let through. */
function happens(type: string, target: EventTarget = goOnHere, key?: string): boolean {
  const event = new Event(type, { cancelable: true });
  Object.defineProperties(event, { target: { value: target }, key: { value: key } });
  return document.dispatchEvent(event);
}

const { mountHook } = await import('../screens/mount-hook');
const { lookAgain } = await import('../screens/opened-for');
const { chooseHere } = await import('../screens/company-tabs');
const { keepTab } = await import('../screens/work-in-hand');
const { PAUSE_MS } = await import('../screens/pause');
const { FIRST_MOMENT_MS } = await import('./first-moment');
const { useOtherTab } = await import('./use-other-tab');

/**
 * A page came for these companies, and the frame shows its waiting block in place of it
 * (`InViewOnly`); the function it answers takes the block away.
 */
function pageOfOthers(companies: string): () => void {
  const block = { dataset: { companyWait: companies } };
  Object.assign(document, {
    querySelector: (selector: string) => (selector === '[data-company-wait]' ? block : null),
  });
  lookAgain();
  return () => {
    Object.assign(document, { querySelector: () => null });
  };
}

async function openTab(shown: InView) {
  browser.cookie = shown;
  const tab = await mountHook(useOtherTab, { shown });
  const opened: string[] = [];
  vi.stubGlobal('Element', FakePlace);
  vi.stubGlobal('HTMLElement', FakePlace);
  Object.assign(document, { querySelector: () => null });
  Object.assign(window.location, {
    pathname: '/leads',
    search: '?stage=new&cursor=abc',
    replace: (address: string) => {
      opened.push(address);
    },
    reload: () => {
      opened.push('again');
    },
  });
  browser.looks = 0;
  browser.refreshed = 0;
  FakeChannel.told = [];
  return {
    ...tab,
    /** The pages this tab loaded afresh. */
    opened,
    otherTabChooses: (company: InView, heard = true) =>
      tab.act(() => {
        browser.cookie = company;
        if (heard) {
          FakeChannel.tab?.dispatchEvent(new MessageEvent('message', { data: company }));
        }
      }),
    comesToTheFront: () =>
      tab.act(() => {
        document.dispatchEvent(new Event('visibilitychange'));
      }),
  };
}

// One clock for all of them, which only goes on.
vi.useFakeTimers({ toFake: ['performance', 'setTimeout', 'clearTimeout'] });

let done: (() => void) | undefined;
beforeEach(() => {
  Object.assign(browser, { signedIn: true, refuse: false });
});
afterEach(() => {
  done?.();
  done = undefined;
  chooseHere(undefined);
  // What was pressed in one test is long ago in the next.
  vi.advanceTimersByTime(60_000);
});

describe('a tab with nothing in hand', () => {
  it('opens its page again in the company chosen in the other tab', async () => {
    const tab = await openTab(1);
    await tab.otherTabChooses(2);
    expect(tab.opened).toEqual(['/leads?stage=new']);
    expect(tab.current().theirs).toBeUndefined();
    await tab.leave();
  });

  it('loads the same address again in its place, which keeps where the person read', async () => {
    const tab = await openTab(1);
    window.location.search = '?stage=new';
    await tab.otherTabChooses(2);
    expect(tab.opened).toEqual(['again']);
    await tab.leave();
  });

  it('waits until the person pauses, also when they go on while it asks', async () => {
    const tab = await openTab(1);
    window.dispatchEvent(new Event('wheel'));
    await tab.otherTabChooses(2);
    expect(browser.looks).toBe(0);
    vi.advanceTimersByTime(PAUSE_MS - 100);
    window.dispatchEvent(new Event('keydown'));
    await tab.act(() => {
      vi.advanceTimersByTime(PAUSE_MS - 100);
    });
    expect(browser.looks).toBe(0);
    await tab.act(() => {
      vi.advanceTimersByTime(100);
      // The answer is on its way when the next key comes.
      vi.advanceTimersByTime(10);
      window.dispatchEvent(new Event('keydown'));
    });
    expect(browser.looks).toBe(1);
    expect(tab.opened).toEqual([]);
    await tab.act(() => {
      vi.advanceTimersByTime(PAUSE_MS);
    });
    expect(tab.opened).toHaveLength(1);
    await tab.leave();
  });

  it('finds out when it comes to the front, if it slept', async () => {
    const tab = await openTab(1);
    await tab.otherTabChooses(null, false);
    expect(tab.opened).toEqual([]);
    await tab.comesToTheFront();
    expect(tab.opened).toHaveLength(1);
    await tab.leave();
  });

  it('finds out when Back brings its page as it stood, and not when a page is loaded', async () => {
    const tab = await openTab(1);
    await tab.otherTabChooses(2, false);
    const shown = (persisted: boolean) =>
      tab.act(() => {
        window.dispatchEvent(Object.assign(new Event('pageshow'), { persisted }));
      });
    await shown(false);
    expect(browser.looks).toBe(0);
    await shown(true);
    expect(tab.opened).toHaveLength(1);
    await tab.leave();
  });

  it('stays when the company is still its own, and when nobody answers', async () => {
    const tab = await openTab(1);
    await tab.otherTabChooses(1);
    expect(browser.looks).toBe(0);
    await tab.comesToTheFront();
    expect(browser.looks).toBe(1);
    browser.signedIn = false;
    await tab.otherTabChooses(2);
    expect(tab.opened).toEqual([]);
    expect(tab.current().theirs).toBeUndefined();
    await tab.leave();
  });

  it('asks again when the signal is back, if nobody answered', async () => {
    const tab = await openTab(1);
    browser.signedIn = false;
    await tab.otherTabChooses(2);
    expect(tab.opened).toEqual([]);
    browser.signedIn = true;
    await tab.act(() => {
      window.dispatchEvent(new Event('online'));
    });
    expect(tab.opened).toEqual(['/leads?stage=new']);
    await tab.leave();
  });
});

describe('a page that came for another company than the frame’s', () => {
  it('is opened again at once in its own, with nobody asked', async () => {
    const tab = await openTab(1);
    browser.cookie = 2;
    // The link that brought it was pressed only now.
    window.dispatchEvent(new Event('pointerdown'));
    await tab.act(() => {
      done = pageOfOthers('2');
    });
    expect(tab.opened).toEqual(['/leads?stage=new']);
    expect(browser.looks).toBe(0);
    await tab.leave();
  });

  it('is opened again also when it was here before the tab could follow', async () => {
    const tab = await mountHook(
      (props: { shown: InView }) => {
        // The block was there before the part that follows.
        if (done === undefined) done = pageOfOthers('1,2');
        return useOtherTab(props);
      },
      { shown: 1 },
    );
    expect(tab.visited[0]).toBe('again');
    await tab.leave();
  });

  it('waits for the signal, and is drawn again when its company is the frame’s once more', async () => {
    const tab = await openTab(1);
    Object.assign(window, { navigator: { onLine: false } });
    browser.signedIn = false;
    await tab.act(() => {
      done = pageOfOthers('2');
    });
    expect(tab.opened).toEqual([]);
    browser.signedIn = true;
    await tab.act(() => {
      window.dispatchEvent(new Event('online'));
    });
    expect(tab.opened).toEqual([]);
    expect(browser.refreshed).toBe(1);
    await tab.leave();
  });

  it('is asked about where something is in hand, and drawn again for going on here', async () => {
    const tab = await openTab(1);
    const finished = keepTab();
    browser.cookie = 2;
    let right: (() => void) | undefined;
    await tab.act(() => {
      right = pageOfOthers('2');
    });
    expect(tab.opened).toEqual([]);
    expect(tab.current()).toMatchObject({ mine: 1, theirs: { company: 2 } });
    await tab.act(() => {
      tab.current().stay();
    });
    expect(browser.refreshed).toBe(1);
    right?.();
    finished();
    await tab.leave();
  });
});

describe('a tab with work in hand', () => {
  it('stays and says which company is chosen now, and later that it is its own again', async () => {
    const tab = await openTab(1);
    done = keepTab();
    await tab.otherTabChooses(2);
    expect(tab.current()).toMatchObject({ mine: 1, theirs: { company: 2 } });
    await tab.otherTabChooses(null);
    expect(tab.current().theirs).toEqual({ company: null });
    // The work was finished meanwhile: the question still waits for its answer.
    done();
    await tab.otherTabChooses(3);
    expect(tab.current().theirs).toEqual({ company: 3 });
    await tab.otherTabChooses(1);
    expect(tab.current().theirs).toBeUndefined();
    expect(tab.opened).toEqual([]);
    await tab.leave();
  });

  it('goes on in its own company, which the other tabs hear', async () => {
    const tab = await openTab(1);
    done = keepTab();
    await tab.otherTabChooses(2);
    await tab.act(() => {
      tab.current().stay();
    });
    expect(browser.cookie).toBe(1);
    expect(FakeChannel.told).toEqual([1]);
    expect(tab.current().theirs).toBeUndefined();
    expect(tab.opened).toEqual([]);
    await tab.leave();
  });

  it('keeps asking when going on was refused, and says why', async () => {
    const tab = await openTab(1);
    done = keepTab();
    await tab.otherTabChooses(2);
    browser.refuse = true;
    await tab.act(() => {
      tab.current().stay();
    });
    expect(tab.current()).toMatchObject({
      theirs: { company: 2 },
      failure: { error: 'forbidden' },
    });
    expect(FakeChannel.told).toEqual([]);
    await tab.leave();
  });

  it('changes too when the person says so', async () => {
    const tab = await openTab(1);
    done = keepTab();
    await tab.otherTabChooses(2);
    const presses = () =>
      tab.act(() => {
        tab.current().follow();
      });
    happens('focusin');
    vi.advanceTimersByTime(FIRST_MOMENT_MS - 1);
    // Too soon to have been meant for the question.
    await presses();
    expect(tab.opened).toEqual([]);
    vi.advanceTimersByTime(1);
    await presses();
    expect(tab.opened).toEqual(['/leads?stage=new']);
    await tab.leave();
  });

  it('gives a key back that was pressed as the question came, and asks again later', async () => {
    const tab = await openTab(1);
    done = keepTab();
    const box = new FakePlace(false);
    Object.assign(document, { activeElement: box });
    await tab.otherTabChooses(2);
    expect(tab.current().theirs).toEqual({ company: 2 });
    happens('focusin');
    await tab.act(() => {
      window.dispatchEvent(new Event('keydown'));
      expect(happens('keydown')).toBe(true);
      // Before the key arrives.
      expect(box.focused).toBe(1);
      expect(tab.current().theirs).toBeUndefined();
    });
    expect(browser.cookie).toBe(2);
    await tab.act(() => {
      vi.advanceTimersByTime(PAUSE_MS);
    });
    expect(tab.current().theirs).toEqual({ company: 2 });
    // Later on the keys are the question's.
    happens('focusin');
    vi.advanceTimersByTime(FIRST_MOMENT_MS);
    await tab.act(() => {
      happens('keydown');
    });
    expect(box.focused).toBe(1);
    expect(tab.current().theirs).toEqual({ company: 2 });
    await tab.leave();
  });

  it('takes no hurried key where nothing had the focus, and no hurried Escape', async () => {
    const tab = await openTab(1);
    done = keepTab();
    await tab.otherTabChooses(2);
    happens('focusin');
    expect(happens('keydown')).toBe(false);
    expect(tab.current().theirs).toEqual({ company: 2 });
    await tab.otherTabChooses(1);

    const box = new FakePlace(false);
    Object.assign(document, { activeElement: box });
    await tab.otherTabChooses(2);
    happens('focusin');
    expect(happens('keydown', goOnHere, 'Escape')).toBe(false);
    expect(box.focused).toBe(0);
    expect(tab.current().theirs).toEqual({ company: 2 });
    await tab.leave();
  });

  it('asks only once it is at the front', async () => {
    const tab = await openTab(1);
    done = keepTab();
    Object.assign(document, { visibilityState: 'hidden' });
    await tab.otherTabChooses(2);
    expect(tab.current().theirs).toBeUndefined();
    Object.assign(document, { visibilityState: 'visible' });
    await tab.comesToTheFront();
    expect(tab.current().theirs).toEqual({ company: 2 });
    await tab.leave();
  });

  it('asks as well when the server drew the other company around the work', async () => {
    const tab = await openTab(1);
    done = keepTab();
    browser.cookie = 2;
    await tab.render({ shown: 2 });
    expect(tab.current()).toMatchObject({ mine: 1, theirs: { company: 2 } });
    await tab.act(() => {
      tab.current().stay();
    });
    // Its own company is drawn again.
    expect(browser.refreshed).toBe(1);
    await tab.leave();
  });

  it('looks again when a save was refused for the company', async () => {
    const tab = await openTab(1);
    done = keepTab();
    await tab.otherTabChooses(2, false);
    await tab.act(lookAgain);
    expect(tab.current().theirs).toEqual({ company: 2 });
    await tab.leave();
  });
});

it('takes the company the person chose in this tab, and tells the others', async () => {
  const tab = await openTab(1);
  done = keepTab();
  await tab.act(() => {
    chooseHere({ company: 2 });
    browser.cookie = 2;
  });
  await tab.render({ shown: 2 });
  expect(tab.current()).toMatchObject({ mine: 2, theirs: undefined });
  expect(FakeChannel.told).toEqual([2]);
  expect(tab.opened).toEqual([]);
  await tab.leave();
});
