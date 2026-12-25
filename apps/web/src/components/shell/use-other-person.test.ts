import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

// A tab opened for one person, on a browser where another one signs in (docs/07-security.md §3.1).
// The server is what `browser.signedIn` says; `e2e/other-person.spec.ts` runs it in a browser.

const ASHA = 'asha';
const BIRJU = 'birju';

interface Browser {
  signedIn: string | undefined;
  answers: boolean;
  asked: number;
  refreshed: number;
  /** The server's clock. */
  now: number;
}
const browser = vi.hoisted((): Browser => ({
  signedIn: 'asha',
  answers: true,
  asked: 0,
  refreshed: 0,
  now: 1_000,
}));
const router = {
  refresh: () => {
    browser.refreshed += 1;
  },
};
vi.mock('next/navigation', () => ({ useRouter: () => router }));
vi.mock('../../actions/signed-in', () => ({
  signedInNow: () => {
    browser.asked += 1;
    if (!browser.answers) return Promise.reject(new TypeError('Failed to fetch'));
    const { signedIn: person } = browser;
    return Promise.resolve(
      person === undefined
        ? { ok: false, error: 'unauthorized' }
        : { ok: true, person, data: { name: person.toUpperCase(), at: browser.now } },
    );
  },
}));

const { mountHook } = await import('../screens/mount-hook');
const { LAST_PERSON, lastPerson } = await import('../screens/last-person');
const { settle } = await import('../screens/settle');
const { isCovered, showPage } = await import('../screens/this-page');
const { ASK_AGAIN_MS, useOtherPerson } = await import('./use-other-person');

/** The browser's storage, which every tab of it shares. */
const kept = new Map<string, string>();
let storageWorks = true;
const storage = {
  getItem: (key: string) => {
    if (!storageWorks) throw new Error('the browser keeps nothing');
    return kept.get(key) ?? null;
  },
  setItem: (key: string, value: string) => {
    if (!storageWorks) throw new Error('the browser keeps nothing');
    kept.set(key, value);
  },
  removeItem: (key: string) => {
    kept.delete(key);
  },
};

async function openTab(drawnAt = browser.now) {
  // `mountHook()` makes a window for each tab; the storage is the browser's, and there before it.
  Object.defineProperty(EventTarget.prototype, 'localStorage', {
    value: storage,
    configurable: true,
  });
  const tab = await mountHook(
    (drawn: { person: string; drawnAt: number }) => useOtherPerson(drawn),
    { person: ASHA, drawnAt },
  );
  return tab;
}
beforeEach(() => {
  Object.assign(browser, { signedIn: ASHA, answers: true, asked: 0, refreshed: 0, now: 1_000 });
  kept.clear();
  storageWorks = true;
  showPage({ person: ASHA, companies: [1] });
  vi.useFakeTimers({ toFake: ['setInterval', 'clearInterval'] });
});
afterEach(() => {
  showPage(undefined);
  vi.useRealTimers();
  Reflect.deleteProperty(EventTarget.prototype, 'localStorage');
  vi.unstubAllGlobals();
});
const says = (type: string, more: object = {}) => {
  const event = Object.assign(new Event(type), more);
  window.dispatchEvent(event);
};
/** Another tab of the browser: its page was drawn for this person. */
const othersPage = (person: string) => {
  browser.signedIn = person;
  browser.now += 1_000;
  kept.set(LAST_PERSON, JSON.stringify({ person, at: browser.now }));
};
const told = () => {
  says('storage', { key: LAST_PERSON });
};

describe('a tab whose person is signed in', () => {
  it('notes the person and the time, no name, and asks nothing', async () => {
    const tab = await openTab();
    expect(kept.get(LAST_PERSON)).toBe('{"person":"asha","at":1000}');
    await tab.act(() => {
      says('focus');
      document.dispatchEvent(new Event('visibilitychange'));
      told();
    });
    expect(tab.current().cover).toBeUndefined();
    expect(isCovered()).toBe(false);
    expect(browser.asked).toBe(0);
    await tab.leave();
  });

  it('is asked nothing when the same person signs in again, with a new session', async () => {
    const tab = await openTab();
    await tab.act(() => {
      othersPage(ASHA);
      told();
    });
    expect(tab.current().cover).toBeUndefined();
    expect(browser.asked).toBe(0);
    await tab.leave();
  });
});

describe('a tab whose browser another person signed in on', () => {
  it('is covered at once, before the server has said who it is', async () => {
    const tab = await openTab();
    othersPage(BIRJU);
    let covered: boolean | undefined;
    await tab.act(() => {
      told();
      covered = isCovered();
    });
    expect(covered).toBe(true);
    expect(tab.current().cover).toEqual({ is: 'other', name: 'BIRJU' });
    await tab.leave();
  });

  it.each([
    ['comes back to the front', () => document.dispatchEvent(new Event('visibilitychange'))],
    [
      'has the pointer in its window again',
      () => {
        says('focus');
      },
    ],
  ])('is covered when it %s, having heard nothing', async (_how, back) => {
    const tab = await openTab();
    othersPage(BIRJU);
    await tab.act(() => {
      back();
    });
    expect(isCovered()).toBe(true);
    expect(tab.current().cover).toEqual({ is: 'other', name: 'BIRJU' });
    await tab.leave();
  });

  it('is covered when its own scripts came after the other person had signed in', async () => {
    othersPage(BIRJU);
    const tab = await openTab(1_000);
    expect(tab.current().cover).toEqual({ is: 'other', name: 'BIRJU' });
    // And does not tell the other tabs that its older page is the newer one.
    expect(lastPerson()?.person).toBe(BIRJU);
    await tab.leave();
  });

  it('is covered when the server draws its frame for the other person, until it draws hers', async () => {
    const tab = await openTab();
    browser.signedIn = BIRJU;
    await tab.render({ person: BIRJU, drawnAt: 2_000 });
    expect(isCovered()).toBe(true);
    expect(tab.current().cover).toEqual({ is: 'other', name: 'BIRJU' });
    // The other tabs are told by it too.
    expect(lastPerson()).toEqual({ person: BIRJU, at: 2_000 });
    othersPage(ASHA);
    await tab.act(told);
    await tab.render({ person: ASHA, drawnAt: browser.now + 1 });
    expect(tab.current().cover).toBeUndefined();
    await tab.leave();
    expect(isCovered()).toBe(false);
  });

  it('is covered when an answer was for the other person, and drops it, where nothing is kept', async () => {
    storageWorks = false;
    const tab = await openTab();
    browser.signedIn = BIRJU;
    const leads = () => Promise.resolve({ ok: true as const, person: BIRJU, data: ['his lead'] });
    let shown: unknown;
    await tab.act(() => {
      void settle(leads).then((answer) => {
        shown = answer;
      });
    });
    expect(shown).toEqual({ ok: false, error: 'person_changed' });
    expect(isCovered()).toBe(true);
    expect(tab.current().cover).toEqual({ is: 'other', name: 'BIRJU' });
    await tab.leave();
  });

  it('is kept covered by the browser, so that Back shows nothing before it was asked', async () => {
    const tab = await openTab();
    says('pagehide', { persisted: true });
    expect(isCovered()).toBe(true);
    othersPage(BIRJU);
    await tab.act(() => {
      says('pageshow', { persisted: true });
    });
    expect(isCovered()).toBe(true);
    expect(tab.current().cover).toEqual({ is: 'other', name: 'BIRJU' });
    await tab.leave();
  });

  it('shows the page at once when Back brings it to its own person', async () => {
    const tab = await openTab();
    says('pagehide', { persisted: true });
    await tab.act(() => {
      says('pageshow', { persisted: true });
    });
    expect(isCovered()).toBe(false);
    expect(browser.asked).toBe(0);
    // A page the browser does not keep is only left.
    says('pagehide', { persisted: false });
    expect(isCovered()).toBe(false);
    await tab.leave();
  });

  it('stays covered while nobody is signed in, and does not go to sign-in', async () => {
    const tab = await openTab();
    othersPage(BIRJU);
    await tab.act(told);
    browser.signedIn = undefined;
    kept.clear();
    await tab.act(told);
    expect(tab.current().cover).toEqual({ is: 'nobody' });
    // What the page still asks for by itself answers as any other: it is not this page's.
    await expect(
      settle(() => Promise.resolve({ ok: false as const, error: 'unauthorized' as const })),
    ).resolves.toEqual({ ok: false, error: 'person_changed' });
    await tab.leave();
  });

  it('says when no answer comes, and asks again by itself', async () => {
    const tab = await openTab();
    othersPage(BIRJU);
    browser.answers = false;
    await tab.act(told);
    expect(tab.current().cover).toEqual({ is: 'asking', tried: true });
    browser.answers = true;
    await tab.act(() => {
      vi.advanceTimersByTime(ASK_AGAIN_MS);
    });
    expect(tab.current().cover).toEqual({ is: 'other', name: 'BIRJU' });
    // Once known, a lost answer does not take the name away.
    browser.answers = false;
    await tab.act(() => {
      vi.advanceTimersByTime(ASK_AGAIN_MS);
    });
    expect(tab.current().cover).toEqual({ is: 'other', name: 'BIRJU' });
    await tab.leave();
  });

  it('is as it was once its own person is back, drawn again for them', async () => {
    const tab = await openTab();
    othersPage(BIRJU);
    await tab.act(told);
    othersPage(ASHA);
    await tab.act(told);
    expect(tab.current().cover).toBeUndefined();
    expect(isCovered()).toBe(false);
    expect(browser.refreshed).toBeGreaterThan(0);
    expect(tab.visited).toEqual([]);
    await tab.leave();
  });

  it('opens afresh for the other person: the place alone, with nothing kept for the tab', async () => {
    const tab = await openTab();
    othersPage(BIRJU);
    await tab.act(told);
    const clear = vi.fn();
    Object.assign(window, { sessionStorage: { clear } });
    Object.assign(window.location, { pathname: '/leads', search: '?q=Mohan' });
    await tab.act(() => {
      tab.current().goOn();
    });
    expect(clear).toHaveBeenCalled();
    expect(tab.visited).toEqual(['/leads']);
    await tab.leave();
  });

  it('does not leave the page with no signal', async () => {
    const tab = await openTab();
    othersPage(BIRJU);
    await tab.act(told);
    Object.assign(window.navigator, { onLine: false });
    await tab.act(() => {
      tab.current().goOn();
    });
    expect(tab.visited).toEqual([]);
    expect(tab.current().cover).toEqual({ is: 'asking', tried: true });
    await tab.leave();
  });
});
