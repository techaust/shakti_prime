import type { Page } from '@playwright/test';

/**
 * The browser's own Back, and what its history holds. Playwright's `evaluate`, which its
 * assertions and `page.goBack()` use too, counts as a press on the page, and Chrome lets a page
 * hold one Back for each press. These go through the browser instead, so a journey can press Back
 * twice with nothing between, as a person does.
 */
export async function browserHistory(page: Page) {
  const session = await page.context().newCDPSession(page);
  const read = () => session.send('Page.getNavigationHistory');
  return {
    /** Presses Back, or goes back `by` pages at once, as a long press on Back offers. */
    back: async (by = 1): Promise<void> => {
      const { currentIndex, entries } = await read();
      const entry = entries[currentIndex - by];
      if (entry === undefined) throw new Error(`the history has no page ${String(by)} back`);
      await session.send('Page.navigateToHistoryEntry', { entryId: entry.id });
    },
    /** The addresses the history holds, and which of them the tab shows. */
    pages: async (): Promise<{ at: number; paths: string[] }> => {
      const { currentIndex, entries } = await read();
      return { at: currentIndex, paths: entries.map((e) => new URL(e.url).pathname) };
    },
  };
}
