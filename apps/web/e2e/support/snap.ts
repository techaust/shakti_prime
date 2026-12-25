import { join } from 'node:path';
import { expect, test, type Locator, type Page } from '@playwright/test';

/**
 * Regions whose content changes from run to run: anything the markup marks `data-dynamic`, times,
 * and frames (the bot check's own, and the print previews, which the print module checks). A
 * journey masks its changing rows and codes through `mask`.
 */
const DYNAMIC = ['main [data-dynamic]', '[role="dialog"] [data-dynamic]', 'time', 'iframe'];

/** Gives the masked values their fixed width (`data-snap-fixed`) while the picture is taken. */
const SNAP_CSS = join(import.meta.dirname, 'snap.css');

/**
 * Parts of every page masked whole, never resized:
 * - the main menu: its entries come from the principal's grants, which the `visibleNav` unit tests
 *   cover (apps/web/src/nav.test.ts, screens/palette.test.ts). In the Linux runs the Executive's menu
 *   showed Converting in some runs and not in others, with no change to its grants, so a picture
 *   of a screen never depends on the menu; and with it the bar at a phone's foot and the person's
 *   button, which differ by role as well;
 * - the top bar's notification bell and Agent Inbox, whose counts (shown, or not shown at none)
 *   move as other journeys file notices and suggestions (`snap.css` leaves the counts themselves out);
 * - the bot check's widget.
 */
function alwaysMasked(page: Page): Locator[] {
  return [
    page.getByRole('navigation', { name: /^Main (menu|screens)$/ }),
    page.getByRole('button', { name: /^Your account: / }),
    page.locator('header button[aria-haspopup="dialog"]'),
    page.locator('header a[href="/inbox"]'),
    page.locator('div[data-dynamic]'),
  ];
}

/**
 * The places of a mask that a picture shows: all of them on a whole page, and in a picture of one
 * element only those inside it. A mask is drawn over everything, so a time on the page behind a
 * dialog would otherwise stand as a block across the dialog's own words, and move with the page.
 * What a closed fold holds has a place in the page's layout and is not drawn: its mask would be a
 * stray strip.
 */
export function shownIn(element: Locator | undefined, places: Locator[]): Locator[] {
  return places
    .map((place) => (element === undefined ? place : place.and(element.locator('*'))))
    .map((place) => place.filter({ visible: true }));
}

/**
 * Marks the masked values that take their width from their own text: an inline element or a
 * text-only item of a flex row (`data-snap-fixed`), a table cell holding one (`data-snap-cell`)
 * and its table (`data-snap-table`), whose heads keep their columns' minimum widths
 * and the room of the row's button (`data-snap-width`, the width a head had before). A block, a form field or a region keeps its
 * own size.
 */
export async function markFixedWidths(masks: Locator[]): Promise<void> {
  for (const mask of masks) {
    await mask.evaluateAll((elements) => {
      for (const el of elements) {
        if (!(el instanceof HTMLElement) || el.closest('header, nav')) continue;
        // A table holding a changing value is laid out from its heads alone while the picture is
        // taken, so a longer value in any cell never moves its columns. A fixed layout ignores a
        // cell's minimum width, so each head is given the widest minimum its column's cells or their
        // contents set (a box of controls, `min-w-*`), as the browser's own layout keeps it.
        const table = el.closest('table');
        if (table !== null && !table.hasAttribute('data-snap-table')) {
          const heads = Array.from(table.rows.item(0)?.cells ?? []);
          // A column as narrow as its one button (`w-px`, the plain table's) keeps that width: in
          // equal columns it would be a pixel wide, and the button would hang over the edge.
          const narrow = heads.map((head) =>
            head.classList.contains('w-px') ? head.getBoundingClientRect().width : 0,
          );
          // A minimum in pixels only: `auto` sets none, and a share of the cell (`min-w-full`) none
          // of its own.
          const px = (value: string): number => (value.endsWith('px') ? parseFloat(value) : 0);
          heads.forEach((head, i) => {
            let least = narrow[i] ?? 0;
            for (const row of Array.from(table.rows)) {
              // Only rows laid out column for column; a cell spanning columns sets no minimum.
              const cell = row.cells.length === heads.length ? row.cells.item(i) : null;
              if (cell === null) continue;
              const style = getComputedStyle(cell);
              const inset =
                parseFloat(style.paddingLeft) +
                parseFloat(style.paddingRight) +
                parseFloat(style.borderLeftWidth) +
                parseFloat(style.borderRightWidth);
              least = Math.max(least, px(style.minWidth));
              for (const inner of Array.from(cell.querySelectorAll('*'))) {
                const min = px(getComputedStyle(inner).minWidth);
                if (min > 0) least = Math.max(least, min + inset);
              }
              // The row's button in the last column sets no minimum of its own: its head is as
              // narrow as may be, and a fixed layout would draw it over the column before.
              if (i !== heads.length - 1) continue;
              const buttons = Array.from(cell.querySelectorAll('button, a.inline-flex')).map(
                (button) => button.getBoundingClientRect(),
              );
              if (buttons.length === 0) continue;
              const left = Math.min(...buttons.map((box) => box.left));
              const right = Math.max(...buttons.map((box) => box.right));
              least = Math.max(least, right - left + inset);
            }
            if (least > 0) {
              head.setAttribute('data-snap-width', head.style.width);
              head.style.width = `${String(Math.ceil(least))}px`;
            }
          });
          table.setAttribute('data-snap-table', '');
        }
        // A phone's row ends its lines where its values end, so a longer figure makes it taller: a row
        // covered whole has one height.
        if (el.classList.contains('phone-row')) {
          el.setAttribute('data-snap-row', '');
          continue;
        }
        if (el.tagName === 'TD' || el.tagName === 'TH') {
          el.setAttribute('data-snap-cell', '');
          continue;
        }
        if (['INPUT', 'SELECT', 'TEXTAREA', 'BUTTON', 'TABLE', 'TR'].includes(el.tagName)) continue;
        const display = getComputedStyle(el).display;
        const parent = el.parentElement ? getComputedStyle(el.parentElement).display : '';
        // A moment holds its day in an element of its own, so that the day never breaks.
        const textOnlyFlexItem =
          parent.includes('flex') && (el.childElementCount === 0 || el.tagName === 'TIME');
        // So does a value covered whole in a phone's row: a wider hour sent it to the next line.
        const phoneValue = el.parentElement?.classList.contains('phone-value') === true;
        if (display.startsWith('inline') || textOnlyFlexItem || phoneValue)
          el.setAttribute('data-snap-fixed', '');
      }
    });
  }
}

/**
 * Compares the page with its baseline for the running project (desktop light, desktop dark,
 * phone). Baselines are made and compared only on Linux, inside the Playwright image
 * (`pnpm --filter web e2e:snap`), so fonts and anti-aliasing match CI; elsewhere the call returns
 * without comparing, and no baseline is ever written from another system. `element` pictures one
 * part of the page alone (a card that floats over a page whose content changes from run to run),
 * with only the masked places inside it.
 * `screenHeight` pictures it on a screen of that height: a centred dialog taller than the usual
 * screen otherwise sits on a screen as tall as the page behind it, whose length other journeys
 * change, and a top at half a pixel made the picture one pixel taller or shorter from run to run
 * (the visit dialogs, 21-12-2026).
 */
export async function snap(
  page: Page,
  name: string,
  options: {
    mask?: Locator[];
    fullPage?: boolean;
    element?: Locator;
    screenHeight?: number;
    /** For the picture of the menu itself, which every other picture masks. */
    unmasked?: boolean;
  } = {},
): Promise<void> {
  if (process.platform !== 'linux') return;
  await test.step(`screenshot ${name}`, async () => {
    const fullPage = options.element === undefined && (options.fullPage ?? true);
    if (fullPage) {
      // A full-page picture draws the fixed top bar where the page is scrolled to, and a run leaves
      // the page wherever its last action (or a reload) scrolled it, so the picture starts at the top.
      await page.evaluate(() => {
        window.scrollTo(0, 0);
      });
      await expect.poll(() => page.evaluate(() => window.scrollY)).toBe(0);
    }
    // Fonts are loaded before the picture, so a late font swap never shows as a difference.
    await page.evaluate(() => document.fonts.ready.then(() => undefined));
    const changing = [
      ...DYNAMIC.map((selector) => page.locator(selector)),
      ...(options.mask ?? []),
      // A day stands in an element of its own so that it never breaks (`keepDates()`), and a mask that
      // looks for a date finds that one alone: its hour, beside it, is covered with it.
      ...(options.mask ?? []).map((place) =>
        place.locator(
          'xpath=self::span[@class="whitespace-nowrap"][string-length(.)=10]/parent::*[text()[normalize-space()]]',
        ),
      ),
    ];
    // Every changing value on the page, those around an element too: a phone's page widens with a
    // long value on it, and a dialog over it with the page.
    await markFixedWidths(changing);
    // An element taller than the screen is pictured by scrolling, which draws the fixed top bar
    // across it and leaves the masks where its values were before the scroll (the phone's Co-pilot
    // panel showed its times unmasked, 19-11-2026). The screen is as tall as the page while the
    // picture is taken, so nothing scrolls.
    const original = page.viewportSize();
    if (options.screenHeight !== undefined && original !== null) {
      await page.setViewportSize({ width: original.width, height: options.screenHeight });
    }
    const screen = page.viewportSize();
    const box = options.element === undefined ? null : await options.element.boundingBox();
    const bar = await page.evaluate(
      () => document.querySelector('header')?.getBoundingClientRect().height ?? 0,
    );
    // An element pictured on a screen of a height of its own keeps it: the menu is as tall as any
    // screen, so a grown one made its picture as long as the page behind it.
    const grow =
      options.screenHeight === undefined &&
      screen !== null &&
      box !== null &&
      box.height > screen.height - bar;
    if (grow) {
      const height = await page.evaluate(() => document.documentElement.scrollHeight);
      await page.setViewportSize({ width: screen.width, height: Math.max(screen.height, height) });
    }
    try {
      // Soft: a changed picture fails the journey, which still goes on to its next picture, so one
      // run of CI shows every picture that changed and not only the first of each journey.
      await expect.soft(options.element ?? page).toHaveScreenshot(`${name}.png`, {
        ...(options.element === undefined ? { fullPage } : {}),
        // A long page (the design board) takes more than one quick capture to settle.
        timeout: 60_000,
        mask: shownIn(options.element, [
          ...(options.unmasked === true ? [] : alwaysMasked(page)),
          ...changing,
        ]),
        stylePath: SNAP_CSS,
      });
    } finally {
      if (original !== null && (grow || options.screenHeight !== undefined)) {
        await page.setViewportSize(original);
      }
      await page.evaluate(() => {
        for (const el of document.querySelectorAll(
          '[data-snap-fixed], [data-snap-cell], [data-snap-row], [data-snap-table]',
        )) {
          el.removeAttribute('data-snap-fixed');
          el.removeAttribute('data-snap-cell');
          el.removeAttribute('data-snap-row');
          el.removeAttribute('data-snap-table');
        }
        // The heads' widths go back to what they were.
        for (const head of document.querySelectorAll<HTMLElement>('[data-snap-width]')) {
          head.style.width = head.getAttribute('data-snap-width') ?? '';
          head.removeAttribute('data-snap-width');
        }
      });
    }
  });
}

/**
 * Waits until no saved message (a toast) stands on the page. A toast is drawn over everything, at a
 * phone's top and at a computer's bottom right, so a picture taken within its few seconds holds a
 * part of it in one run and not in the next. It stays while the pointer is over it, so the pointer
 * moves off first. In a picture of a dialog this comes before the press that opens it.
 */
export async function savedMessagesGone(page: Page): Promise<void> {
  await page.mouse.move(0, 0);
  await expect(page.locator('[data-sonner-toast]')).toHaveCount(0, { timeout: 30_000 });
}
