import { expect, type Locator, type Page } from '@playwright/test';

// What the journeys of Home share, whoever it is drawn for: that the page fits, also with large
// text, and that a finger and the keyboard find their way.

/** The name of the day line. */
export const DAY = 'Today, hour by hour';

const parts = (page: Page): Locator => page.getByRole('main').getByRole('region');

/** The page fits its screen: nothing scrolls sideways. */
export async function fits(page: Page): Promise<void> {
  expect(
    await page.evaluate(() => document.documentElement.scrollWidth - window.innerWidth),
  ).toBeLessThanOrEqual(0);
}

/** So it does with the text at twice its size, where every part still has the room to be read. */
export async function fitsWithLargeText(page: Page): Promise<void> {
  const size = (percent: string) =>
    page.evaluate((value) => {
      document.documentElement.style.fontSize = value;
    }, percent);
  await size('200%');
  await fits(page);
  const least = await parts(page).evaluateAll((all) =>
    Math.min(...all.map((p) => p.clientWidth / Math.min(window.innerWidth, 640))),
  );
  // Two columns become one before a part is too narrow for its words.
  expect(least).toBeGreaterThan(0.75);
  await size('');
}

/** On a phone each link of the parts is high enough for a finger. */
export async function roomForFingers(page: Page): Promise<void> {
  const small = await parts(page)
    .getByRole('link')
    .evaluateAll((all) =>
      all.flatMap((a) =>
        a.checkVisibility() && a.getBoundingClientRect().height < 44 ? [a.textContent] : [],
      ),
    );
  expect(small).toEqual([]);
}

/**
 * The parts of Home the Tab key goes through, in order, and how far it ever goes back up within
 * one column: 0 where the keyboard only goes down the page.
 */
export async function byKeyboard(page: Page): Promise<{ parts: string[]; backUp: number }> {
  const parts: string[] = [];
  let backUp = 0;
  let last: { x: number; y: number } | undefined;
  await page.getByRole('heading', { level: 1 }).click();
  for (let press = 0; press < 200; press += 1) {
    await page.keyboard.press('Tab');
    const at = await page.evaluate(() => {
      const on = document.activeElement;
      // The part itself, not a choice of a period that stands inside it.
      const part = [
        ...document.querySelectorAll('main [role="group"], main section[aria-labelledby]'),
      ].find((p) => p.contains(on));
      if (part === undefined) return null;
      const title = part.getAttribute('aria-labelledby');
      const { x, y } = part.getBoundingClientRect();
      return {
        name:
          part.getAttribute('aria-label') ??
          document.getElementById(title ?? '')?.textContent ??
          '',
        x,
        y: y + window.scrollY,
      };
    });
    if (at === null) {
      if (parts.length > 0) break;
      continue;
    }
    if (parts.at(-1) === at.name) continue;
    if (last !== undefined && Math.abs(last.x - at.x) < 40) {
      backUp = Math.max(backUp, last.y - at.y);
    }
    parts.push(at.name);
    last = { x: at.x, y: at.y };
  }
  return { parts, backUp };
}
