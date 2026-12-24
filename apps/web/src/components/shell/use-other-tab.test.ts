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

const { mountHook } = await import('../screens/mount-hook');
const { lookAgain } = await import('../screens/company-look');
const { chooseHere } = await import('../screens/company-tabs');
const { keepTab } = await import('../screens/work-in-hand');
const { useOtherTab } = await import('./use-other-tab');

async function openTab(shown: InView) {
  browser.cookie = shown;
  const tab = await mountHook(useOtherTab, { shown });
  const opened: string[] = [];
  Object.assign(document, { querySelector: () => null });
  Object.assign(window.location, {
    pathname: '/leads',
    search: '?stage=new&cursor=abc',
    replace: (address: string) => {
      opened.push(address);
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

let done: (() => void) | undefined;
beforeEach(() => {
  Object.assign(browser, { signedIn: true, refuse: false });
});
afterEach(() => {
  done?.();
  done = undefined;
  chooseHere(undefined);
});

describe('a tab with nothing in hand', () => {
  it('opens its page again in the company chosen in the other tab', async () => {
    const tab = await openTab(1);
    await tab.otherTabChooses(2);
    expect(tab.opened).toEqual(['/leads?stage=new']);
    expect(tab.current().theirs).toBeUndefined();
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
    await tab.act(() => {
      tab.current().follow();
    });
    expect(tab.opened).toEqual(['/leads?stage=new']);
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
