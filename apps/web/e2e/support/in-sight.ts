import { expect, type Locator, type Page } from '@playwright/test';

/** The narrowest phone a page is drawn for. */
const SMALLEST_PHONE = 320;

/** What of a row's links, buttons and boxes stands past the row's own edge or the screen's. */
const cutOff = (row: Locator): Promise<string[]> =>
  row.evaluate((el) => {
    const right = Math.min(el.getBoundingClientRect().right, document.documentElement.clientWidth);
    return Array.from(el.querySelectorAll('a, button, select, input'))
      .filter((control) => control.checkVisibility() && control.getBoundingClientRect().width > 0)
      .filter((control) => control.getBoundingClientRect().right > right + 1)
      .map((control) => control.getAttribute('aria-label') ?? control.textContent);
  });

/**
 * Every control of a row of filters or tabs is in sight: a row that slides sideways gives no sign
 * that more follows. A phone is looked at as narrow as the smallest one too.
 */
export async function expectAllInSight(page: Page, row: Locator): Promise<void> {
  await expect(row).toBeVisible();
  await expect.poll(() => cutOff(row)).toEqual([]);
  const screen = page.viewportSize();
  if (screen === null || screen.width >= 768) return;
  await page.setViewportSize({ width: SMALLEST_PHONE, height: screen.height });
  try {
    await expect.poll(() => cutOff(row)).toEqual([]);
  } finally {
    await page.setViewportSize(screen);
  }
}
