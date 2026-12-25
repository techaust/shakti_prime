import type { Page } from '@playwright/test';
import { dataGrid, expect, hydrated, rowOf } from './fixtures';

/** The connections of the page, a row each, with three values that follow what was sent. */
const ROWS = 8;
const CHANGING = 3;

/**
 * Readies "Is everything working?" for its picture. How each connection stands, since when, what
 * it had in a day, the answer and the lines of "What to do" all follow what the other journeys sent
 * before this one, so each such value gives its place to a cover of one size, whether it had words,
 * a time or nothing, and only the two lines of the seed stay (`kept`, by their words). `snap()`
 * masks the covers, as it does everything marked `data-dynamic`. The page is of no use after it.
 */
export async function readyConnectionsPicture(page: Page, kept: readonly RegExp[]): Promise<void> {
  const table = dataGrid(page, 'All connections');
  // React would put back what is changed before it has taken the page over.
  await hydrated(rowOf(table, 'Nightly upkeep'));
  const covered = await page.locator('main').evaluate(
    (main, { lines, changing }) => {
      const cover = (width: string, height: string) => {
        const block = document.createElement('span');
        block.setAttribute('data-dynamic', '');
        block.className = 'covered';
        Object.assign(block.style, {
          display: 'inline-block',
          inlineSize: width,
          blockSize: height,
          verticalAlign: 'top',
        });
        return block;
      };
      // The answer, on one line whatever it names.
      main.querySelector('[role="status"]')?.replaceChildren(cover('8.5rem', '1.25rem'));

      const todo = main.querySelector('ul[aria-label="What to do"]');
      todo?.closest('section')?.querySelector('h2 + p')?.replaceChildren(cover('1rem', '1rem'));
      for (const line of Array.from(todo?.children ?? [])) {
        if (!lines.some((w) => new RegExp(w).test(line.textContent))) {
          line.remove();
          continue;
        }
        // Since when it waits, and how many: one that is handled again is away until it fails again.
        line.querySelector('[data-dynamic]')?.replaceChildren(cover('8.5rem', '1rem'));
        const title = line.querySelector('p');
        const words = title?.textContent.replace(/^\d+/, '') ?? '';
        title?.replaceChildren(cover('1rem', '1rem'), words);
      }

      // The computer's table and the phone's rows both stand in the page; one of them is shown.
      let shown = 0;
      const tables = [
        ...Array.from(main.querySelectorAll('table tbody tr'), (row) =>
          Array.from(row.querySelectorAll('td')),
        ),
        ...Array.from(main.querySelectorAll('ul[aria-label="All connections"] > li'), (row) =>
          Array.from(row.querySelectorAll('dd')),
        ),
      ];
      for (const cells of tables) {
        if (cells.length !== changing) throw new Error(`A row has ${String(cells.length)} values`);
        cells.forEach((cell, i) => {
          // How it stands is a badge over its words.
          cell.replaceChildren(cover('8.5rem', i === 0 ? '3rem' : '1.25rem'));
          if (cell.checkVisibility()) shown += 1;
        });
      }
      return shown;
    },
    { lines: kept.map((k) => k.source), changing: CHANGING },
  );
  expect(covered, 'the values covered').toBe(ROWS * CHANGING);
}
