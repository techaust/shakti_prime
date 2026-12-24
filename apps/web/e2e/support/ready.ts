import type { Browser, BrowserContext, Page } from '@playwright/test';

// A page a journey opens by its address is on the screen before React has taken it over, and
// seconds before on a machine short of processors. A shortcut pressed then has nobody listening
// (the Calling page's `/` was lost every time), and a press may be lost too. `hydrated()` waits
// for one element, and a journey that forgot it can fail now and then. So `goto` and `reload`
// answer, in every browser the journeys open, once the page is ready for the person.

/** How long a page may take to be ready after its load. */
const READY_MS = 30_000;

/** What stays of the page's boxes and buttons that React has not taken over yet, for the message. */
async function untaken(limitMs: number): Promise<string[]> {
  const end = Date.now() + limitMs;
  // The app's own pages, never a PDF, a data answer or a letter.
  if (document.querySelector('script[src*="/_next/"]') === null) return [];
  const taken = (el: Element) => Object.keys(el).some((key) => key.startsWith('__reactProps$'));
  const waiting = () =>
    [
      document.documentElement,
      // A hidden field is the form's own or the bot check's, which React leaves as it is.
      ...document.querySelectorAll('button, input:not([type="hidden"]), select, textarea'),
    ].filter((el) => !taken(el));
  while (waiting().length > 0) {
    if (Date.now() > end) return waiting().map((el) => el.outerHTML.slice(0, 160));
    await new Promise((resolve) => setTimeout(resolve, 25));
  }
  // The listeners of the page's shortcuts are added just after: once the browser has nothing left
  // to do, they are there. A page that never comes to rest is waited for two seconds: by a timer,
  // since a journey may have taken the page's own word for rest away.
  await new Promise<void>((resolve) => {
    requestIdleCallback(() => {
      resolve();
    });
    setTimeout(resolve, 2_000);
  });
  return [];
}

/** Waits until React has taken over every box and button of the page. */
async function ready(page: Page): Promise<void> {
  const end = Date.now() + READY_MS;
  for (;;) {
    let left: string[];
    try {
      left = await page.evaluate(untaken, Math.max(0, end - Date.now()));
    } catch (e) {
      // The page went on to another address by itself: that one is waited for in its place.
      const moved = /context was destroyed|because of a navigation/.test(String(e));
      if (!moved || Date.now() > end) throw e;
      await page.waitForLoadState();
      continue;
    }
    if (left.length === 0) return;
    throw new Error(`${page.url()} was not ready for a person after its load: ${left.join(' ')}`);
  }
}

/** The contexts whose pages have no scripts, so nothing to wait for. */
const scriptless = new WeakSet<BrowserContext>();

/** `test.use({ javaScriptEnabled: false })`: the pages of this context are ready as they open. */
export function pagesHaveNoScripts(context: BrowserContext): void {
  scriptless.add(context);
}

/** Makes a page's `goto` and `reload` answer once it is ready, unless told to wait for less. */
function readyWhenOpened(page: Page): void {
  const goto = page.goto.bind(page);
  const reload = page.reload.bind(page);
  page.goto = async (url, options) => {
    const answer = await goto(url, options);
    if (options?.waitUntil === undefined && !scriptless.has(page.context())) await ready(page);
    return answer;
  };
  page.reload = async (options) => {
    const answer = await reload(options);
    if (options?.waitUntil === undefined && !scriptless.has(page.context())) await ready(page);
    return answer;
  };
}

/** Every page of every context the browser opens from now on. */
export function pagesReadyWhenOpened(browser: Browser): void {
  const newContext = browser.newContext.bind(browser);
  browser.newContext = async (options): Promise<BrowserContext> => {
    const context = await newContext(options);
    if (options?.javaScriptEnabled === false) pagesHaveNoScripts(context);
    context.on('page', readyWhenOpened);
    return context;
  };
}
