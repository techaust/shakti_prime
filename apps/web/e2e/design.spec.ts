import AxeBuilder from '@axe-core/playwright';
import type { Locator, Page } from '@playwright/test';
import {
  expect,
  expectNoAxeViolations,
  hydrated,
  projectName,
  signedInAs,
  snap,
  test,
} from './support/fixtures';
import { markFixedWidths, shownIn } from './support/snap';

/*
 * The shared parts of docs/08-design-system.md §6 on their view of the design preview: pictured,
 * checked for accessibility, worked by the keyboard alone, and drawn on the smallest phone with
 * text at twice its size.
 */
test.use(signedInAs('executive'));

/** The light panel, where each part stands once; the other three hold the same. */
const light = (page: Page) => page.getByRole('region', { name: 'Light', exact: true });

const THEMES = ['Light', 'Dark', 'Light, higher contrast', 'Dark, higher contrast'] as const;

/** The rows of a small table, or its cards on a phone, whichever the screen shows. */
const rowsHeld = (panel: Locator, caption: string) =>
  panel
    .getByRole('table', { name: caption })
    .locator('tbody tr')
    .or(panel.getByRole('list', { name: caption }).getByRole('listitem'))
    .filter({ visible: true });

/** Opens the page and waits until its parts answer: their code comes after the page itself. */
async function openParts(page: Page): Promise<void> {
  await page.goto('/design?view=parts');
  const mine = light(page).getByRole('button', { name: 'Mine' });
  await expect(async () => {
    await mine.press('Enter');
    await expect(mine).toHaveAttribute('aria-pressed', 'true', { timeout: 500 });
  }).toPass();
}

test('the shared parts in the four themes', async ({ page }) => {
  // Every part in four themes gives axe much to read, as the design preview does.
  test.slow();
  await page.goto('/design?view=parts');
  await expect(page.getByRole('link', { name: 'Shared parts', exact: true })).toHaveAttribute(
    'aria-current',
    'page',
  );
  await snap(page, 'design-parts');
  await expectNoAxeViolations(page);
});

test('a question is asked, answered and left by the keyboard', async ({ page }) => {
  await openParts(page);
  const cancel = light(page).getByRole('button', { name: 'Cancel the order' });
  await cancel.focus();
  await page.keyboard.press('Enter');
  const question = page.getByRole('alertdialog', { name: /^Cancel order SO-1184/ });
  await expect(question).toHaveAccessibleDescription(/pumps go back to stock/);
  // The way out has the focus, so a hurried Enter changes nothing.
  await expect(question.getByRole('button', { name: 'Keep the order' })).toBeFocused();
  // Without the reason it asks for it, and puts the person in the box.
  await question.getByRole('button', { name: 'Cancel the order' }).press('Enter');
  const reason = question.getByRole('textbox', { name: 'Reason' });
  await expect(reason).toBeFocused();
  await expect(reason).toHaveAccessibleDescription(/Write the reason first/);
  await reason.fill('The customer chose another size');
  await question.getByRole('button', { name: 'Cancel the order' }).press('Enter');
  await expect(question.getByRole('alert')).toContainText('no longer be cancelled');
  await page.keyboard.press('Escape');
  await expect(question).toBeHidden();
  await expect(cancel).toBeFocused();
});

test('More opens by the keyboard, says why an action is not there, and gives the focus back', async ({
  page,
}) => {
  await openParts(page);
  const more = light(page).getByRole('button', { name: 'More actions for SO-1184' });
  await more.focus();
  await page.keyboard.press('ArrowDown');
  const menu = page.getByRole('menu');
  await expect(menu.getByRole('menuitem', { name: 'Print the order' })).toBeFocused();
  await page.keyboard.press('ArrowDown');
  const release = menu.getByRole('menuitem', { name: /Release the order/ });
  await expect(release).toBeFocused();
  await expect(release).toContainText('An Executive releases it');
  // It cannot be done, so Enter leaves the menu as it is.
  await page.keyboard.press('Enter');
  await expect(menu).toBeVisible();
  // The serious one is last, and opens the question instead of acting.
  await page.keyboard.press('End');
  await expect(menu.getByRole('menuitem', { name: 'Cancel the order' })).toBeFocused();
  await page.keyboard.press('Enter');
  const question = page.getByRole('alertdialog');
  await question.getByRole('button', { name: 'Keep the order' }).press('Enter');
  await expect(question).toBeHidden();
  await expect(more).toBeFocused();
});

test('the choices answer to the keys the browser gives them', async ({ page }) => {
  await openParts(page);
  const panel = light(page);
  const leads = panel.getByRole('switch', { name: 'Taking new leads' });
  await leads.press('Space');
  await expect(leads).not.toBeChecked();
  const week = panel.getByRole('radio', { name: 'Week' });
  await week.press('ArrowRight');
  await expect(panel.getByRole('radio', { name: 'Month' })).toBeChecked();
  const mine = panel.getByRole('button', { name: 'Mine' });
  await mine.press('Space');
  await expect(mine).toHaveAttribute('aria-pressed', 'false');

  const pumps = panel.getByRole('textbox', { name: 'Pumps' });
  const less = panel.getByRole('button', { name: 'One less' });
  await expect(less).toHaveAttribute('aria-disabled', 'true');
  await panel.getByRole('button', { name: 'One more' }).press('Enter');
  await expect(pumps).toHaveValue('2');
  await pumps.press('ArrowUp');
  await expect(pumps).toHaveValue('3');
  // What is typed stays as it is typed; what cannot be is refused in words.
  for (const typed of ['50', '2.5']) {
    await pumps.fill(typed);
    await pumps.press('Tab');
    await expect(pumps).toHaveValue(typed);
    await expect(panel.getByText('Enter a whole number from 1 to 20.')).toBeVisible();
  }
  // A button goes on from there, to the next whole one.
  await less.press('Enter');
  await expect(pumps).toHaveValue('2');
  await expect(panel.getByText('Enter a whole number from 1 to 20.')).toHaveCount(0);
});

/** The view with the parts for lists, searching, waiting and limits, once they answer. */
async function openMore(page: Page): Promise<void> {
  await page.goto('/design?view=more');
  await hydrated(light(page).getByRole('button', { name: 'Send the reply' }));
}

/** The parts drawn at a page's width, above the panels. */
const atPageWidth = (page: Page) => page.getByRole('region', { name: 'With the width of a page' });

/** A finger's press on the phone, the mouse's elsewhere. */
const press = (target: Locator) => (projectName() === 'phone' ? target.tap() : target.click());

/** The app's own code from now on waits until the answer is called, as on a weak signal. */
async function holdDownloads(page: Page): Promise<() => void> {
  await page.waitForLoadState('networkidle');
  let release: () => void = () => undefined;
  const released = new Promise<void>((resolve) => (release = resolve));
  await page.route('**/_next/static/**', async (route) => {
    await released;
    await route.continue();
  });
  return release;
}

test('a question is fetched before anybody asks it, so it opens with no connection', async ({
  page,
}) => {
  await openParts(page);
  await page.waitForLoadState('networkidle');
  await page.route('**/_next/static/**', (route) => route.abort('internetdisconnected'));
  await light(page).getByRole('button', { name: 'Cancel the order' }).press('Enter');
  await expect(page.getByRole('alertdialog')).toBeVisible();
});

test('a question still on its way says that it is coming, and Escape calls it off', async ({
  page,
}) => {
  // The page never comes to rest, so nothing is fetched before it is asked.
  await page.addInitScript(() => {
    window.requestIdleCallback = () => 0;
  });
  await openParts(page);
  const arrive = await holdDownloads(page);
  const cancel = light(page).getByRole('button', { name: 'Cancel the order' });
  await cancel.press('Enter');
  const coming = page.getByRole('status').filter({ hasText: /^Cancel order SO-1184/ });
  await expect(coming).toBeVisible();
  await page.keyboard.press('Escape');
  await expect(coming).toBeHidden();
  await cancel.press('Enter');
  await expect(coming).toBeVisible();
  arrive();
  await expect(page.getByRole('button', { name: 'Keep the order' })).toBeFocused();
  await page.keyboard.press('Escape');
  await expect(cancel).toBeFocused();
});

test('a number stays as it is typed, and one that cannot be is refused in words', async ({
  page,
}) => {
  await openParts(page);
  const pumps = light(page).getByRole('textbox', { name: 'Pumps' });
  // The preview has no form, so the box is given one, which keeps what Enter sends.
  await pumps.evaluate((box) => {
    const form = document.createElement('form');
    form.id = 'journey-order';
    form.addEventListener('submit', (event) => {
      event.preventDefault();
      form.dataset.sent = (box as HTMLInputElement).value;
    });
    document.body.append(form);
    box.setAttribute('form', form.id);
  });
  const sent = page.locator('#journey-order');
  await pumps.fill('50');
  await pumps.press('Enter');
  await expect(sent).toHaveAttribute('data-sent', '50');
  await expect(pumps).toHaveValue('50');
  await expect(pumps).toHaveAttribute('aria-invalid', 'true');
  for (const typed of ['2.5', 'many']) {
    await pumps.fill(typed);
    await pumps.press('Tab');
    await expect(pumps).toHaveValue(typed);
    await expect(pumps).toHaveAttribute('aria-invalid', 'true');
  }
  // The steps are the buttons'.
  await pumps.fill('19');
  await expect(pumps).not.toHaveAttribute('aria-invalid', 'true');
  await light(page).getByRole('button', { name: 'One more' }).click();
  await expect(pumps).toHaveValue('20');
});

test('the links of the parts are high enough for a finger', async ({ page }) => {
  await page.setViewportSize({ width: 400, height: 860 });
  await openParts(page);
  const panel = light(page);
  for (const link of [
    panel.getByRole('link', { name: /Pumps for Dudu/ }),
    panel.getByRole('link', { name: 'See all' }),
    panel.getByRole('link', { name: 'Set the prices' }),
  ]) {
    expect((await link.boundingBox())?.height ?? 0).toBeGreaterThanOrEqual(44);
  }
});

test('a contrast theme of the system keeps the side of a switch and the bars', async ({ page }) => {
  await page.emulateMedia({ forcedColors: 'active' });
  await openParts(page);
  const panel = light(page);
  const thumb = panel.getByRole('switch', { name: 'Taking new leads' }).locator('~ span').last();
  await expect(thumb).toHaveCSS('border-top-width', '1px');
  await expect(thumb).not.toHaveCSS('border-top-color', 'rgba(0, 0, 0, 0)');
  const ground = await panel.evaluate((el) => getComputedStyle(el).backgroundColor);
  const bar = panel.getByRole('table', { name: 'Past due by village' }).locator('.bg-chart-1');
  await expect(bar.first()).not.toHaveCSS('background-color', ground);
  await expect(panel.locator('.bg-accent.rounded-full').first()).not.toHaveCSS(
    'background-color',
    ground,
  );
});

/** What stands past the edge of the light panel, but for what slides inside its own box. */
function pastTheEdge(page: Page): Promise<string[]> {
  return light(page).evaluate((panel) => {
    const edge = panel.getBoundingClientRect().right;
    const slides = (el: Element | null): boolean =>
      el !== null &&
      el !== panel &&
      (getComputedStyle(el).overflowX !== 'visible' || slides(el.parentElement));
    return [...panel.querySelectorAll('*')]
      .filter((el) => el.getBoundingClientRect().right > edge + 1 && !slides(el.parentElement))
      .map((el) => `${el.tagName} ${el.textContent.slice(0, 60)}`);
  });
}

/** The amounts of the figures that take more than one line or more room than they have. */
function brokenAmounts(page: Page): Promise<string[]> {
  return light(page)
    .locator('dd.text-figure')
    .evaluateAll((values) =>
      values
        .filter((value) => {
          const text = document.createRange();
          text.selectNodeContents(value);
          const lines = new Set([...text.getClientRects()].map((line) => Math.round(line.top)));
          return lines.size > 1 || value.scrollWidth > value.clientWidth;
        })
        .map((value) => value.textContent),
    );
}

/** Nothing runs past the edge and no amount breaks, from 320 to 430 px and with large text. */
async function holdsOnEveryPhone(page: Page): Promise<void> {
  // The page's own part of the screen: the bar above it is the shell's.
  const tooWide = () =>
    page.getByRole('main').evaluate((main) => main.scrollWidth - main.clientWidth);
  for (const text of ['100%', '200%']) {
    await page.addStyleTag({ content: `html { font-size: ${text} }` });
    for (const width of [320, 360, 400, 430]) {
      await page.setViewportSize({ width, height: 700 });
      await expect.poll(tooWide, `${String(width)} px, text at ${text}`).toBeLessThanOrEqual(0);
      expect(await pastTheEdge(page), `${String(width)} px, text at ${text}`).toEqual([]);
      expect(await brokenAmounts(page), `${String(width)} px, text at ${text}`).toEqual([]);
    }
  }
}

test('long names, an email and crores hold on every phone, with large text too', async ({
  page,
}) => {
  await page.setViewportSize({ width: 320, height: 700 });
  await openParts(page);
  // They are what this journey is about, so it says when one of them leaves the preview.
  const panel = light(page);
  await expect(panel.getByText('solar.pump.installations.rajasthan@').first()).toBeVisible();
  await expect(panel.getByText('₹21,40,00,000')).toBeVisible();
  await expect(panel.getByText('Shri Ramdev Ji Ki Dhani, Khatu Shyamji').first()).toBeVisible();
  await holdsOnEveryPhone(page);
  await panel.getByRole('button', { name: 'Cancel the order' }).press('Enter');
  const question = page.getByRole('alertdialog', { name: /Khatu Shyamji/ });
  await expect(question).toBeVisible();
  expect(await question.evaluate((el) => el.scrollWidth - el.clientWidth)).toBeLessThanOrEqual(0);
});

test('a long question opens at its title, with the focus where it always is', async ({ page }) => {
  for (const [width, text] of [
    [320, '100%'],
    [320, '200%'],
    [1280, '200%'],
  ] as const) {
    await page.setViewportSize({ width, height: 400 });
    await openParts(page);
    await page.addStyleTag({ content: `html { font-size: ${text} !important; }` });
    await light(page).getByRole('button', { name: 'Cancel the order' }).press('Enter');
    const question = page.getByRole('alertdialog', { name: /^Cancel order SO-1184/ });
    await expect(question.getByRole('button', { name: 'Keep the order' })).toBeFocused();
    const at = `${String(width)} px, text at ${text}`;
    // It is longer than its box, or this proves nothing.
    expect(await question.evaluate((el) => el.scrollHeight - el.clientHeight), at).toBeGreaterThan(
      40,
    );
    expect(await question.evaluate((el) => el.scrollTop), at).toBe(0);
    await expect(question.getByRole('heading').first(), at).toBeInViewport();
    // The keyboard goes through all of it from there: Tab brings its next place into sight.
    await page.keyboard.press('Shift+Tab');
    await expect(question.getByRole('textbox', { name: 'Reason' }), at).toBeFocused();
    await expect(question.getByRole('textbox', { name: 'Reason' }), at).toBeInViewport();
    await page.keyboard.press('Escape');
    await expect(question).toBeHidden();
  }
});

test('the further shared parts in the four themes', async ({ page }) => {
  test.slow();
  await openMore(page);
  await expect(page.getByRole('link', { name: 'More shared parts' })).toHaveAttribute(
    'aria-current',
    'page',
  );
  await snap(page, 'design-more');
  await expectNoAxeViolations(page);
  // A screen reader lists the regions by name, so no two of them share one.
  const { violations } = await new AxeBuilder({ page }).withRules(['landmark-unique']).analyze();
  expect(violations.flatMap((v) => v.nodes.map((node) => node.html))).toEqual([]);
});

/** How far the words of a link or a button stand from the middle of its box. */
const offTheMiddle = (part: Locator) =>
  part.evaluate((el) => {
    const words = document.createRange();
    words.selectNodeContents(el);
    const [inner, box] = [words.getBoundingClientRect(), el.getBoundingClientRect()];
    return Math.abs((inner.top + inner.bottom - box.top - box.bottom) / 2);
  });

/** The headings of the callers' table that sort stand level with the one that does not. */
async function headingsLevel(wide: Locator): Promise<void> {
  const middle = async (words: string) => {
    const place = await wide.locator('thead').getByText(words, { exact: true }).boundingBox();
    return (place?.y ?? 0) + (place?.height ?? 0) / 2;
  };
  const plain = await middle('Calls made');
  expect(Math.abs((await middle('Late calls')) - plain)).toBeLessThanOrEqual(1.5);
  expect(Math.abs((await middle('Caller')) - plain)).toBeLessThanOrEqual(1.5);
}

test('a small table sorts by its headings, and by the same choice above its cards', async ({
  page,
}) => {
  await openMore(page);
  // Half a page has room for the cards alone, a whole page for the table too.
  const cards = light(page);
  const rows = rowsHeld(cards, 'Callers this week');
  await expect(rows.first()).toContainText('Dealer desk');
  const chosen = cards.getByRole('button', { name: 'Late calls, most first' });
  await expect(chosen).toHaveAttribute('aria-current', 'true');
  await chosen.press('Enter');
  await expect(rows.first()).toContainText('South desk');
  await expect(cards.getByRole('button', { name: 'Late calls, fewest first' })).toBeFocused();
  await cards.getByRole('button', { name: 'Caller', exact: true }).click();
  await expect(cards.getByRole('button', { name: 'Caller, Z to A' })).toBeVisible();
  await expect(rows.first()).toContainText('South desk');

  const wide = atPageWidth(page);
  if (projectName() === 'phone') {
    await expect(wide.getByRole('table', { name: 'Callers this week' })).toBeHidden();
    // The orders above the cards are links here and buttons in the panels, and each holds its
    // words in the middle.
    for (const order of [
      wide.getByRole('link', { name: 'Late calls, most first' }),
      wide.getByRole('link', { name: 'Caller', exact: true }),
      cards.getByRole('button', { name: 'Caller, Z to A' }),
    ]) {
      expect(await offTheMiddle(order)).toBeLessThanOrEqual(1.5);
    }
    return;
  }
  const heading = wide.getByRole('columnheader', { name: 'Late calls' });
  await headingsLevel(wide);
  await expect(heading).toHaveAttribute('aria-sort', 'descending');
  await expect(wide.getByRole('columnheader', { name: 'Caller' })).toHaveAttribute(
    'aria-sort',
    'none',
  );
  await heading.getByRole('link').press('Enter');
  await expect(heading).toHaveAttribute('aria-sort', 'ascending');
  await expect(heading.getByRole('link')).toBeFocused();
  await expect(rowsHeld(wide, 'Callers this week').first()).toContainText('South desk');
});

test('the sign of an order stands at its words, on one line or two', async ({ page }) => {
  await page.setViewportSize({ width: 600, height: 700 });
  await openMore(page);
  const wide = atPageWidth(page);
  for (const room of ['none', '3.5rem']) {
    // A column with room for one word breaks its heading, as large text does.
    await page.addStyleTag({
      content: `[aria-labelledby="design-wide"] th > a { max-width: ${room}; }`,
    });
    for (const name of ['Late calls', 'Caller']) {
      const link = wide.getByRole('columnheader', { name }).getByRole('link');
      await link.scrollIntoViewIfNeeded();
      const { gap, lines, inside } = await link.evaluate((el) => {
        const words = document.createRange();
        const walker = document.createTreeWalker(el, NodeFilter.SHOW_TEXT);
        words.selectNodeContents(walker.nextNode() ?? el);
        const sign = el.querySelector('svg')?.getBoundingClientRect() ?? new DOMRect();
        const middle = (sign.top + sign.bottom) / 2;
        const rects = [...words.getClientRects()];
        const beside = rects.filter((r) => r.top <= middle && r.bottom >= middle);
        const box = el.getBoundingClientRect();
        return {
          lines: rects.length,
          gap: Math.min(...beside.map((r) => Math.max(sign.left - r.right, r.left - sign.right))),
          inside: sign.left >= box.left - 1 && sign.right <= box.right + 1,
        };
      });
      const at = `${name}, room ${room}`;
      expect(gap, at).toBeGreaterThanOrEqual(0);
      expect(gap, at).toBeLessThanOrEqual(6);
      expect(inside, at).toBe(true);
      if (name === 'Late calls') expect(lines, at).toBe(room === 'none' ? 1 : 2);
    }
  }
});

test('a heading that sorts is high enough for a finger on a phone held sideways', async ({
  page,
}) => {
  await page.setViewportSize({ width: 600, height: 400 });
  await openMore(page);
  const wide = atPageWidth(page);
  for (const name of ['Late calls', 'Caller']) {
    const link = wide.getByRole('columnheader', { name }).getByRole('link');
    await link.scrollIntoViewIfNeeded();
    expect((await link.boundingBox())?.height ?? 0, name).toBeGreaterThanOrEqual(44);
    // All of it can be pressed: neither the table's edge nor the first row covers a part.
    expect(
      await link.evaluate((el) => {
        const { left, width, top, bottom } = el.getBoundingClientRect();
        return [top + 1, bottom - 1].every((y) =>
          el.contains(document.elementFromPoint(left + width / 2, y)),
        );
      }),
      name,
    ).toBe(true);
  }
  await headingsLevel(wide);
});

test('the search finds, chooses and says so, by the keyboard alone', async ({ page }) => {
  await openMore(page);
  const box = light(page).getByRole('combobox', { name: 'Add an item' });
  await expect(box).toHaveAccessibleDescription(/two letters or more/);
  await box.press('p');
  await expect(box).toHaveAttribute('aria-expanded', 'false');
  await box.pressSequentially('ump');
  const list = page.getByRole('listbox', { name: 'Items' });
  await expect(list.getByRole('option')).toHaveCount(6);
  await expect(light(page).getByRole('status').filter({ hasText: '6 items' })).toBeAttached();
  await expectNoAxeViolations(page, { include: '[role="listbox"]' });

  await box.press('ArrowDown');
  await box.press('ArrowDown');
  const second = list.getByRole('option', { name: /7\.5 HP/ });
  await expect(second).toHaveAttribute('aria-selected', 'true');
  await expect(box).toHaveAttribute(
    'aria-activedescendant',
    (await second.getAttribute('id')) ?? '',
  );
  // A space more is the same word: the list stays, and so does the mark.
  await box.press('Space');
  await expect(box).toHaveValue('pump ');
  await expect(second).toHaveAttribute('aria-selected', 'true');
  await box.press('Enter');
  await expect(light(page).getByText('Added: Submersible pump, 7.5 HP')).toBeVisible();
  await expect(list).toBeHidden();
  await expect(box).toHaveValue('');
  await expect(box).toBeFocused();

  // The mouse or a finger chooses as well, and the focus stays in the box.
  await box.fill('panel');
  await press(list.getByRole('option', { name: /540 W/ }));
  await expect(light(page).getByText('Added: Solar panel, 540 W')).toBeVisible();
  await expect(box).toBeFocused();
});

for (const [height, scrolls] of [
  [290, 'the list alone scrolls'],
  [230, 'its last line scrolls with it'],
] as const) {
  test(`Tab goes on from the search to the next field where ${scrolls}`, async ({ page }) => {
    await page.setViewportSize({ width: 1280, height });
    await openMore(page);
    const panel = light(page);
    const box = panel.getByRole('combobox', { name: 'Add an item' });
    await box.fill('pump');
    const list = page.getByRole('listbox', { name: 'Items' });
    await expect(list.getByRole('option')).toHaveCount(6);
    await box.press('ArrowDown');
    expect(
      await list.evaluate((el) =>
        [el, el.closest('[popover]')].some((part) => part && part.scrollHeight > part.clientHeight),
      ),
    ).toBe(true);
    await page.keyboard.press('Tab');
    await expect(panel.getByRole('button', { name: /^Chomu/ })).toBeFocused();
    await expect(list).toBeHidden();
  });
}

test('with large text and little room the first suggestion can still be read', async ({ page }) => {
  await page.setViewportSize({ width: 320, height: 380 });
  await openMore(page);
  await page.addStyleTag({ content: 'html { font-size: 200% }' });
  const panel = light(page);
  const box = panel.getByRole('combobox', { name: 'Add an item' });
  // In the middle, so that there is little room on either side.
  await box.evaluate((el) => {
    el.scrollIntoView({ block: 'center' });
  });
  await box.pressSequentially('pump');
  const options = page.getByRole('listbox', { name: 'Items' }).getByRole('option');
  await expect(options).toHaveCount(6);
  // Two lines of the name at least, of what the list and the screen show of it.
  const seen = await options.first().evaluate((el) => {
    const own = el.getBoundingClientRect();
    const list = el.closest('[popover]')?.getBoundingClientRect() ?? own;
    const screen = window.visualViewport;
    const top = screen?.offsetTop ?? 0;
    const foot = Math.min(own.bottom, list.bottom, top + (screen?.height ?? 0));
    return foot - Math.max(own.top, list.top, top);
  });
  expect(seen).toBeGreaterThanOrEqual(120);
  // The line under the list is still there to scroll to, and the keys bring each row in sight.
  await box.press('ArrowUp');
  await expect(options.last()).toBeInViewport();
  await panel.locator('[popover]').getByText('6 items').scrollIntoViewIfNeeded();
  await expect(panel.locator('[popover]').getByText('6 items')).toBeInViewport({ ratio: 1 });
});

test('the marked suggestion can be read in each of the four themes', async ({ page }) => {
  await openMore(page);
  for (const name of THEMES) {
    const panel = page.getByRole('region', { name, exact: true });
    const box = panel.getByRole('combobox', { name: 'Add an item' });
    await box.fill('pump');
    await expect(panel.getByRole('option')).toHaveCount(6);
    await box.press('ArrowDown');
    await expect(panel.getByRole('option', { selected: true })).toBeVisible();
    await expectNoAxeViolations(page, { include: '[role="listbox"]' });
    await box.press('Escape');
  }
});

test('the search shows the answer to the last words alone, and what to do without one', async ({
  page,
}) => {
  await openMore(page);
  const box = light(page).getByRole('combobox', { name: 'Add an item' });
  const list = page.getByRole('listbox', { name: 'Items' });
  await box.fill('slow');
  await expect(page.getByText('Looking for items').filter({ visible: true }).first()).toBeVisible();
  // Past the pause, so that the slow answer is on its way when the words change.
  await page.waitForTimeout(500);
  await box.fill('panel');
  await expect(list.getByRole('option')).toHaveText([/Solar panel/]);
  await page.waitForTimeout(2600);
  await expect(list.getByRole('option')).toHaveText([/Solar panel/]);

  await box.fill('tank');
  await expect(list).toBeHidden();
  await expect(
    page.getByText('Try a shorter word').filter({ visible: true }).first(),
  ).toBeVisible();
  await box.fill('lost');
  const again = light(page).locator('[popover]').getByRole('button', { name: 'Try again' });
  await expect(again).toBeVisible();
  await box.press('Tab');
  await expect(again).toBeFocused();
  await again.press('Enter');
  await expect(box).toBeFocused();
  await expect(again).toBeVisible();
  await box.press('Escape');
  await expect(again).toBeHidden();
  await expect(box).toHaveValue('lost');
});

test('in a question the search stays whole, and Escape closes the list before the question', async ({
  page,
}) => {
  await openMore(page);
  await light(page).getByRole('button', { name: 'Send another item' }).click();
  const question = page.getByRole('alertdialog', { name: 'Which item goes in its place?' });
  const box = question.getByRole('combobox', { name: 'The new item' });
  await expect(box).toBeFocused();
  // Without a choice it says what is missing.
  await box.press('Enter');
  await expect(box).toHaveAccessibleDescription(/Choose an item/);
  await box.fill('pump');
  const options = question.getByRole('option');
  await expect(options).toHaveCount(6);
  // The last one can be seen and pressed: the dialog cuts nothing off.
  await box.press('ArrowUp');
  await expect(options.last()).toBeInViewport({ ratio: 1 });
  await box.press('Escape');
  await expect(options.first()).toBeHidden();
  await expect(question).toBeVisible();
  await box.press('ArrowDown');
  await press(options.filter({ hasText: 'Surface pump' }));
  await expect(box).toHaveValue('Surface pump, 3 HP');
  await expect(box).not.toHaveAccessibleDescription(/Choose an item/);
  await box.press('Escape');
  await expect(question).toBeHidden();
});

test('a question about something that changed says what is new, and keeps what was typed', async ({
  page,
}) => {
  await page.setViewportSize({ width: 320, height: 700 });
  await openMore(page);
  const send = light(page).getByRole('button', { name: 'Send the pumps' });
  await send.press('Enter');
  const question = page.getByRole('alertdialog', { name: 'Send the pumps of SO-1184?' });
  const reason = question.getByRole('textbox', { name: 'Reason' });
  await reason.fill('Before the rain');
  const yes = question.getByRole('button', { name: 'Send the pumps' });
  await yes.press('Enter');
  const changed = question.getByRole('group', { name: 'This changed while it was open' });
  await expect(changed).toBeFocused();
  await expect(changed).toHaveAccessibleDescription(
    /^Last changed 24-12-2026 16:50 by Meera Shekhawat\. .*Pumps What you read 10 Now 60 Goes to/,
  );
  await expect(changed).toBeInViewport();
  // The question's own words say the figure that the notice says, and that is sent.
  await expect(question.getByText('The store is told to load 60 pumps today.')).toBeVisible();
  await expect(reason).toHaveValue('Before the rain');
  // A hurried second Enter agrees to nothing that was not read.
  await page.keyboard.press('Enter');
  await expect(question).toBeVisible();
  await expectNoAxeViolations(page, { include: '[role="alertdialog"]' });
  for (const text of ['100%', '200%']) {
    await page.addStyleTag({ content: `html { font-size: ${text} }` });
    for (const width of [320, 430]) {
      await page.setViewportSize({ width, height: 700 });
      const sizes = `${String(width)} px, text at ${text}`;
      for (const part of [question, changed]) {
        const over = () => part.evaluate((el) => el.scrollWidth - el.clientWidth);
        await expect.poll(over, sizes).toBeLessThanOrEqual(0);
      }
      await yes.scrollIntoViewIfNeeded();
      await expect(yes, sizes).toBeInViewport({ ratio: 1 });
    }
  }
  await yes.press('Enter');
  await expect(question).toBeHidden();
  await expect(light(page).getByText('The store has the order for 60 pumps.')).toBeVisible();
  await expect(send).toBeFocused();
});

test('a question never agrees to what it can only name: the page is opened again', async ({
  page,
}) => {
  await page.setViewportSize({ width: 320, height: 700 });
  await openMore(page);
  await light(page).getByRole('button', { name: 'Start the new prices' }).press('Enter');
  const question = page.getByRole('alertdialog', { name: 'Start the new prices for dealers?' });
  const yes = question.getByRole('button', { name: 'Start the new prices' });
  const changed = question.getByRole('group', { name: 'This changed while it was open' });
  const again = changed.getByRole('button', { name: 'Open this page again' });
  // The press after the notice is refused as the first was, and it is read out anew.
  for (const press of [1, 2]) {
    await yes.press('Enter');
    await expect(changed, `press ${String(press)}`).toBeFocused();
    await expect(changed).toHaveAccessibleDescription(/Open this page again to read what is new/);
  }
  await expectNoAxeViolations(page, { include: '[role="alertdialog"]' });
  for (const text of ['100%', '200%']) {
    await page.addStyleTag({ content: `html { font-size: ${text} }` });
    const over = () => changed.evaluate((el) => el.scrollWidth - el.clientWidth);
    await expect.poll(over, `text at ${text}`).toBeLessThanOrEqual(0);
    await again.scrollIntoViewIfNeeded();
    await expect(again, `text at ${text}`).toBeInViewport({ ratio: 1 });
  }
  await changed.focus();
  await page.keyboard.press('Tab');
  await expect(again).toBeFocused();
  const loaded = page.waitForEvent('load');
  await page.keyboard.press('Enter');
  await loaded;
  await expect(question).toBeHidden();
});

test('a question takes the one thing it needs, and says all that is missing at once', async ({
  page,
}) => {
  await openMore(page);
  const ready = light(page).getByRole('button', { name: 'Mark it ready' });
  await ready.press('Enter');
  const question = page.getByRole('alertdialog', { name: 'Is dispatch D-0451 ready?' });
  const weight = question.getByRole('textbox', { name: 'Weight of the packages' });
  const reason = question.getByRole('textbox', { name: 'Reason' });
  await expect(weight).toBeFocused();
  await expect(question.getByText('Write the weight first.')).toBeHidden();
  await weight.press('Enter');
  await expect(weight).toBeFocused();
  await expect(weight).toHaveAccessibleDescription(/Write the weight first/);
  await expect(reason).toHaveAccessibleDescription(/Write the reason first/);
  // The focus was in the box already, so the sentences are read out by themselves, at each try.
  const said = question.getByRole('alert');
  await expect(said).toHaveText(['Write the weight first.', 'Write the reason first.']);
  const first = await said.first().elementHandle();
  await weight.press('Enter');
  await expect(said).toHaveText(['Write the weight first.', 'Write the reason first.']);
  expect(await first.evaluate((el) => el.isConnected)).toBe(false);
  await weight.fill('42');
  await expect(question.getByText('Write the weight first.')).toBeHidden();
  await weight.press('Enter');
  await expect(reason).toBeFocused();
  await reason.fill('Both boxes are packed');
  await question.getByRole('button', { name: 'Mark it ready' }).press('Enter');
  await expect(question).toBeHidden();
  await expect(ready).toBeFocused();
});

test('an item opens beside its list, and the way back keeps the place and the focus', async ({
  page,
}) => {
  await page.goto('/design?view=more');
  const wide = atPageWidth(page);
  const row = wide.getByRole('link', { name: /^Bassi/ });
  await hydrated(row);
  await row.scrollIntoViewIfNeeded();
  const place = await page.evaluate(() => window.scrollY);
  await row.press('Enter');
  const reply = wide.getByRole('region', { name: 'Reply for Bassi' });
  await expect(reply).toBeFocused();
  await expect(page).toHaveURL(/reply=bassi/);
  await expect(reply).toBeInViewport();
  const list = wide.getByRole('region', { name: 'Replies to decide' });
  const alone = projectName() === 'phone';
  if (alone) await expect(list).toBeHidden();
  else await expect(row).toHaveAttribute('aria-current', 'true');

  // From the item, the next stop of the Tab key is the way back, on a wide screen too.
  await page.keyboard.press('Tab');
  await expect(reply.getByRole('link', { name: 'All replies' })).toBeFocused();
  await page.keyboard.press('Enter');
  await expect(row).toBeFocused();
  await expect(page).not.toHaveURL(/reply=/);
  if (alone) expect(await page.evaluate(() => window.scrollY)).toBeCloseTo(place, -1);

  // The browser's own Back closes an item just as well.
  await row.press('Enter');
  await expect(reply).toBeFocused();
  await page.goBack();
  await expect(row).toBeFocused();
});

test('what waits can be taken back, and its clock stands still for the person', async ({
  page,
}) => {
  await openMore(page);
  const panel = light(page);
  const undo = panel.getByRole('button', { name: 'Undo' });
  await undo.press('Enter');
  await expect(undo).toBeHidden();
  const send = panel.getByRole('button', { name: 'Send the reply' });
  await expect(send).toBeFocused();

  await page.clock.install();
  await send.press('Enter');
  const said = panel.getByRole('status').filter({ hasText: 'The reply goes in' });
  await expect(said).toHaveText('The reply goes in 10 seconds. Undo');
  await page.clock.runFor(3000);
  await expect(undo).toHaveAccessibleDescription('The reply goes in 7 seconds');
  // It was read out once: the words for a screen reader have not moved with the seconds.
  await expect(said).toHaveText('The reply goes in 10 seconds. Undo');

  await undo.focus();
  await page.clock.runFor(60_000);
  await expect(undo).toHaveAccessibleDescription('The reply goes in 7 seconds');
  await send.focus();
  await page.clock.runFor(6500);
  await expect(undo).toHaveAccessibleDescription('The reply goes in 1 second');
  await page.clock.runFor(1000);
  await expect(undo).toBeHidden();
  await expect(panel.getByText('The reply is on its way.')).toBeVisible();
});

for (const how of ['the keyboard', 'the pointer'] as const) {
  test(`after Undo by ${how} nothing is said to be sent, and the next press goes in its time`, async ({
    page,
  }) => {
    await openMore(page);
    const panel = light(page);
    const undo = panel.getByRole('button', { name: 'Undo' });
    const send = panel.getByRole('button', { name: 'Send the reply' });
    const sent = panel.getByText('The reply is on its way.');
    await page.clock.install();
    await send.press('Enter');
    await page.clock.runFor(2000);
    if (how === 'the keyboard') await undo.press('Enter');
    else await press(undo);
    await expect(undo).toBeHidden();
    await page.mouse.move(5, 5);
    // Longer than a press waits: the one taken back is never sent.
    await page.clock.runFor(12_000);
    await expect(sent).toBeHidden();

    await send.press('Enter');
    await expect(undo).toHaveAccessibleDescription('The reply goes in 10 seconds');
    await page.clock.runFor(9500);
    await expect(undo).toHaveAccessibleDescription('The reply goes in 1 second');
    await page.clock.runFor(1000);
    await expect(undo).toBeHidden();
    await expect(sent).toBeVisible();
  });
}

test('the clock goes on only when the pointer and the focus have both left the notice', async ({
  page,
}) => {
  await openMore(page);
  const panel = light(page);
  const undo = panel.getByRole('button', { name: 'Undo' });
  await page.clock.install();
  const send = panel.getByRole('button', { name: 'Send the reply' });
  await send.press('Enter');
  await page.clock.runFor(3000);
  await undo.focus();
  await undo.hover();
  await page.mouse.move(5, 5);
  await page.clock.runFor(60_000);
  await expect(undo).toHaveAccessibleDescription('The reply goes in 7 seconds');
  // The other way about: the focus leaves first.
  await undo.hover();
  await send.focus();
  await page.clock.runFor(60_000);
  await expect(undo).toHaveAccessibleDescription('The reply goes in 7 seconds');
  await page.mouse.move(5, 5);
  await page.clock.runFor(7500);
  await expect(undo).toBeHidden();
});

test('the notice says that its clock waits only where a pointer can rest on it', async ({
  page,
}) => {
  await openMore(page);
  const hint = light(page).getByText('The clock stands still while you are here.');
  if (projectName() === 'phone') await expect(hint).toBeHidden();
  else await expect(hint).toBeVisible();
});

test('a fold opens by its name and for a link to what is inside', async ({ page }) => {
  await openMore(page);
  const panel = light(page);
  const july = panel.getByText('From 01-07-2025');
  await expect(july).toBeHidden();
  await panel.getByRole('link', { name: 'See July 2025' }).press('Enter');
  await expect(july).toBeInViewport();
  await panel.locator('summary', { hasText: 'Earlier rates' }).press('Enter');
  await expect(july).toBeHidden();
});

test('the list stays in sight above a phone keyboard, in a question too', async ({ page }) => {
  await openMore(page);
  // What an open keyboard leaves of the screen.
  await page.setViewportSize({ width: 400, height: 380 });
  const inSight = async (options: Locator) => {
    await expect(options).toHaveCount(6);
    await expect(options.first()).toBeInViewport({ ratio: 1 });
    const list = await options.first().locator('xpath=..').boundingBox();
    expect(list?.height ?? 0).toBeGreaterThanOrEqual(90);
    expect((list?.y ?? 0) + (list?.height ?? 0)).toBeLessThanOrEqual(380);
  };
  const box = light(page).getByRole('combobox', { name: 'Add an item' });
  // At the foot of the screen, where the list has to go above it.
  await box.evaluate((el) => {
    el.scrollIntoView({ block: 'end' });
  });
  await box.pressSequentially('pump');
  await inSight(page.getByRole('listbox', { name: 'Items' }).getByRole('option'));
  await expect(box).toBeInViewport({ ratio: 1 });
  await box.press('Escape');

  await press(light(page).getByRole('button', { name: 'Send another item' }));
  const question = page.getByRole('alertdialog');
  await question.getByRole('combobox').pressSequentially('pump');
  await inSight(question.getByRole('option'));
});

test('what a finger presses in the further parts is 44 px high', async ({ page }) => {
  await page.setViewportSize({ width: 400, height: 860 });
  await openMore(page);
  const panel = light(page);
  const tall = async (part: Locator, what: string) => {
    expect((await part.boundingBox())?.height ?? 0, what).toBeGreaterThanOrEqual(44);
  };
  await tall(panel.getByRole('button', { name: 'Late calls, most first' }), 'an order');
  await tall(panel.getByRole('button', { name: 'Undo' }), 'Undo');
  await tall(panel.locator('summary').first(), 'a fold');
  await tall(panel.getByRole('button', { name: /^Bassi/ }), 'a row');
  await press(panel.getByRole('button', { name: /^Bassi/ }));
  await tall(panel.getByRole('button', { name: 'All replies' }), 'the way back');
  await panel.getByRole('combobox', { name: 'Add an item' }).pressSequentially('pump');
  await tall(page.getByRole('option').first(), 'a suggestion');
});

test('a contrast theme keeps the bars and the chosen row', async ({ page }) => {
  await page.emulateMedia({ forcedColors: 'active' });
  await openMore(page);
  const panel = light(page);
  const ground = await panel.evaluate((el) => getComputedStyle(el).backgroundColor);
  await expect(panel.locator('.bg-chart-1').first()).not.toHaveCSS('background-color', ground);
  await expect(panel.locator('.bg-danger').first()).not.toHaveCSS('background-color', ground);
  const wide = atPageWidth(page);
  await wide.getByRole('link', { name: /^Bassi/ }).click();
  const row = wide.locator('[data-beside-row="bassi"]');
  await expect(row).toHaveAttribute('aria-current', 'true');
  await expect(row).toHaveCSS('border-left-width', '2px');
  await expect(wide.locator('[data-beside-row="chomu"]')).toHaveCSS('border-left-width', '0px');
});

test('the further parts hold on every phone, with large text too', async ({ page }) => {
  await page.setViewportSize({ width: 320, height: 700 });
  await openMore(page);
  const panel = light(page);
  // The open item holds the long email, and its place has the long name.
  await panel.getByRole('button', { name: /^Shri Ramdev/ }).press('Enter');
  await expect(panel.getByText('solar.pump.installations.rajasthan@')).toBeVisible();
  await expect(panel.getByText('₹21,40,00,000')).toBeVisible();
  await holdsOnEveryPhone(page);
  await panel.getByRole('button', { name: 'All replies' }).press('Enter');
  await holdsOnEveryPhone(page);
});

/** The view of a list's rows on a phone, the boxes with their units and the bigger choices. */
async function openRows(page: Page): Promise<void> {
  await page.goto('/design?view=rows');
  await hydrated(light(page).getByRole('radio', { name: 'This week' }));
}

const heightOf = async (part: Locator) => (await part.boundingBox())?.height ?? 0;

test('the rows, the units and the bigger choices in the four themes', async ({ page }) => {
  test.slow();
  await openRows(page);
  await expect(page.getByRole('link', { name: 'Lists and boxes' })).toHaveAttribute(
    'aria-current',
    'page',
  );
  await snap(page, 'design-rows');
  await expectNoAxeViolations(page);
  const { violations } = await new AxeBuilder({ page }).withRules(['landmark-unique']).analyze();
  expect(violations.flatMap((v) => v.nodes.map((node) => node.html))).toEqual([]);
});

test('a row on a phone says each value with its name, and can be pressed by a finger', async ({
  page,
}) => {
  await page.setViewportSize({ width: 400, height: 860 });
  await openRows(page);
  const panel = light(page);
  const orders = panel.getByRole('list', { name: 'Orders and what they wait for' });
  await expect(orders.getByRole('listitem')).toHaveCount(3);
  const first = orders.getByRole('listitem').first();
  // What shows no name there is still said with its column's own.
  await expect(first.getByRole('term')).toHaveText(['Order', 'Waits for', 'Waits since', 'Total']);
  await expect(first.getByRole('definition')).toHaveText([
    'SO-1184',
    'Credit decision',
    '21-12-2026',
    '₹2,40,000',
  ]);
  await expect(first.getByRole('link')).toHaveCount(1);
  expect(await heightOf(first.getByRole('link'))).toBeGreaterThanOrEqual(44);
  const name = await first.getByRole('link').boundingBox();
  const total = await first.getByText('₹2,40,000').boundingBox();
  expect(total?.x ?? 0).toBeGreaterThan((name?.x ?? 0) + (name?.width ?? 0));

  // A button stands at the right, one with a long name under the row at its full width, and so
  // does one in a row with a figure.
  const returns = panel.getByRole('list', { name: 'Returns, oldest first' });
  const box = async (part: Locator) => {
    const found = await part.boundingBox();
    if (found === null) throw new Error('It is not on the screen.');
    return found;
  };
  const row = await box(returns.getByRole('listitem').first());
  const decide = await box(returns.getByRole('link', { name: 'Decide' }));
  expect(decide.height).toBeGreaterThanOrEqual(44);
  expect(decide.x + decide.width).toBeCloseTo(row.x + row.width, 0);
  expect(decide.width).toBeLessThan(row.width / 2);
  const send = await box(returns.getByRole('link', { name: 'Send it back to vendor' }));
  expect(send.width).toBeCloseTo(row.width, 0);
  const call = panel.getByRole('list', { name: 'What each village owes' }).getByRole('link', {
    name: 'Call',
  });
  expect((await box(call.first())).width).toBeCloseTo(row.width, 0);
});

test('a list draws its table or its rows, and both once the screen has been both', async ({
  page,
}) => {
  await page.setViewportSize({ width: 400, height: 860 });
  await openRows(page);
  const name = 'Orders on their way, Light';
  const table = page
    .getByRole('region', { name, exact: true, includeHidden: true })
    .locator('table');
  const rows = page.locator(`ul[aria-label="${name}"]`);
  await expect(rows).toBeVisible();
  await expect(table).toHaveCount(0);
  // Turned on its side the phone shows the table; what was in the rows stays behind it.
  await page.setViewportSize({ width: 860, height: 400 });
  await expect(table).toBeVisible();
  await expect(rows).toHaveCount(1);
  await expect(rows).toBeHidden();
  await page.setViewportSize({ width: 400, height: 860 });
  await expect(rows).toBeVisible();
  await expect(table).toBeHidden();
});

test('a switch and cards are one choice for the keyboard, and a unit is part of the name', async ({
  page,
}) => {
  await openRows(page);
  const panel = light(page);
  const today = panel.getByRole('radio', { name: 'Today' });
  await today.focus();
  await page.keyboard.press('ArrowRight');
  const week = panel.getByRole('radio', { name: 'This week' });
  await expect(week).toBeChecked();
  await expect(week).toBeFocused();
  await expect(week.locator('..')).toHaveCSS('outline-style', 'solid');
  // The whole switch is one stop, and so are the cards.
  await page.keyboard.press('Tab');
  await expect(panel.getByRole('radio', { name: 'Mine' })).toBeFocused();
  await page.keyboard.press('Tab');
  const shelf = panel.getByRole('radio', { name: 'Back on the shelf' });
  await expect(shelf).toBeFocused();
  await page.keyboard.press('ArrowDown');
  await expect(panel.getByRole('radio', { name: 'Back to the vendor' })).toBeChecked();
  // One that cannot be chosen is passed over, and says why.
  await page.keyboard.press('ArrowDown');
  await expect(shelf).toBeChecked();
  await expect(panel.getByRole('radio', { name: 'Written off' })).toHaveAccessibleDescription(
    'Only an Executive can choose this',
  );

  const price = panel.getByLabel('Price', { exact: true });
  await expect(price).toHaveAccessibleName('Price ₹');
  await price.focus();
  await expect(price).toHaveCSS('outline-style', 'none');
  await expect(price.locator('..')).toHaveCSS('outline-style', 'solid');
  await expect(panel.getByLabel('Depth of the borewell')).toHaveAccessibleDescription(
    /Write the depth first/,
  );
});

test('a contrast theme keeps the chosen part of a switch', async ({ page }) => {
  await page.emulateMedia({ forcedColors: 'active' });
  await openRows(page);
  const part = (name: string) =>
    light(page).getByRole('radio', { name, exact: true }).locator('..');
  await expect(part('Today')).toHaveCSS('border-top-width', '1px');
  await expect(part('This week')).toHaveCSS('border-top-width', '0px');
});

test('the main button stands before More, and the way back near the title', async ({ page }) => {
  await openRows(page);
  const main = await page.getByRole('link', { name: 'Open a form' }).boundingBox();
  const more = await page.getByRole('button', { name: 'More on the shared parts' }).boundingBox();
  expect(main?.y).toBeCloseTo(more?.y ?? 0, 0);
  expect((main?.x ?? 0) + (main?.width ?? 0)).toBeLessThan(more?.x ?? 0);
  const back = page.getByRole('link', { name: 'Shared parts', exact: true }).first();
  // From the words of the way back to the title's box, whatever the link's own height is.
  const gap = await back.evaluate((link) => {
    const words = document.createRange();
    words.selectNodeContents(link);
    const title = document.querySelector('h1')?.getBoundingClientRect().top ?? 0;
    return title - words.getBoundingClientRect().bottom;
  });
  expect(gap).toBeLessThanOrEqual(8);
  expect(gap).toBeGreaterThanOrEqual(0);
  if (projectName() !== 'phone') return;
  expect(await heightOf(back)).toBeGreaterThanOrEqual(44);
  // Its whole height can be pressed: neither the bar above it nor the title lies over it.
  const pressed = await back.evaluate((link) => {
    const { left, top, bottom } = link.getBoundingClientRect();
    return [top + 1, bottom - 1].every((y) =>
      link.contains(document.elementFromPoint(left + 20, y)),
    );
  });
  expect(pressed).toBe(true);
});

test('the rows hold on every phone, with large text too, and break no amount', async ({ page }) => {
  await page.setViewportSize({ width: 320, height: 700 });
  await openRows(page);
  const panel = light(page);
  await expect(panel.getByText('₹12,45,67,890').filter({ visible: true }).first()).toBeVisible();
  await holdsOnEveryPhone(page);
  // The smallest phone and the largest text, as the last look left them, and once more at 320 px.
  await page.setViewportSize({ width: 320, height: 700 });
  const broken = await panel.locator('li dd.tabular-nums').evaluateAll((values) =>
    values
      .filter((value) => value.textContent.startsWith('₹') && value.checkVisibility())
      .filter((value) => {
        const text = document.createRange();
        text.selectNodeContents(value);
        return new Set([...text.getClientRects()].map((line) => Math.round(line.top))).size > 1;
      })
      .map((value) => value.textContent),
  );
  expect(broken).toEqual([]);
});

test('a picture keeps the room of the button in the last column', async ({ page }) => {
  await page.setViewportSize({ width: 1200, height: 800 });
  await openParts(page);
  // The column's heading is as narrow as may be, and its button is the widest thing in it.
  const table = light(page).getByRole('table', { name: 'Orders by village' });
  // As `snap()` does for a value that changes from run to run.
  await markFixedWidths([table.locator('tbody td').first()]);
  await table.evaluate((el) => {
    el.style.tableLayout = 'fixed';
  });
  const outside = await table.locator('tbody tr').evaluateAll((rows) =>
    rows.filter((row) => {
      const cell = row.lastElementChild?.getBoundingClientRect();
      const button = row.lastElementChild?.querySelector('a')?.getBoundingClientRect();
      return (
        cell === undefined ||
        button === undefined ||
        button.left < cell.left - 1 ||
        button.right > cell.right + 1
      );
    }),
  );
  expect(outside).toHaveLength(0);
});

test('a picture masks nothing that a closed fold holds', async ({ page }) => {
  await openMore(page);
  const fold = light(page).locator('details', { hasText: 'Earlier rates' }).first();
  await fold.evaluate((el) => {
    const moment = document.createElement('time');
    moment.textContent = '24-12-2026 10:42';
    el.append(moment);
  });
  const [masked] = shownIn(undefined, [fold.locator('time')]);
  if (masked === undefined) throw new Error('One place was given, so one is masked.');
  await expect(fold).not.toHaveAttribute('open');
  await expect(masked).toHaveCount(0);
  await fold.locator('summary').press('Enter');
  await expect(masked).toHaveCount(1);
});

test('a date keeps to one line however little room it has', async ({ page }) => {
  await page.setViewportSize({ width: 320, height: 700 });
  await openRows(page);
  const day = light(page).getByText('21-12-2026').filter({ visible: true }).first();
  const lines = await day.evaluate((el) => {
    // As little room as a narrow column gives.
    const box = el.closest('dd') ?? el;
    box.style.maxWidth = '3rem';
    const text = document.createRange();
    text.selectNodeContents(el);
    return new Set([...text.getClientRects()].map((line) => Math.round(line.top))).size;
  });
  expect(lines).toBe(1);
});

test('a row with a link among its values is as high as the others', async ({ page }) => {
  test.skip(projectName() !== 'phone', 'Only a phone has the rows.');
  await openMore(page);
  const rows = rowsHeld(light(page), 'Callers this week');
  const heights = () =>
    rows.evaluateAll((all) => all.map((row) => Math.round(row.getBoundingClientRect().height)));
  const before = await heights();
  expect(new Set(before).size).toBe(1);
  // A caller with late calls: their number opens them, and the others' opens nothing.
  await rows.first().evaluate((row) => {
    const value = row.querySelector('.phone-value dd');
    const link = document.createElement('a');
    link.href = '#';
    link.textContent = value?.textContent ?? '';
    value?.replaceChildren(link);
  });
  const link = rows.first().getByRole('link');
  expect(await heightOf(link)).toBeGreaterThanOrEqual(44);
  const after = await heights();
  expect(after[0]).toBeGreaterThan(before[0] ?? 0);
  expect(new Set(after).size, after.join(', ')).toBe(1);
});

test('the words of two buttons stay in them in the bar of a phone, with large text too', async ({
  page,
}) => {
  test.skip(projectName() !== 'phone', 'Only a phone has the bar.');
  for (const [width, text] of [
    [320, '100%'],
    [320, '200%'],
    [360, '200%'],
    [400, '200%'],
  ] as const) {
    await page.setViewportSize({ width, height: 700 });
    await openRows(page);
    await page.addStyleTag({ content: `html { font-size: ${text} !important; }` });
    const bar = page.locator('[data-action-bar]');
    // Home's two of a Sales Team Lead: their longest words do not fit beside each other.
    await bar.locator('[data-action-row]').evaluate((row) => {
      const place = row.querySelector('[data-action]');
      if (place === null) return;
      const second = place.cloneNode(true) as HTMLElement;
      place.before(second);
      for (const [at, words] of [
        [second, 'Set targets'],
        [place, 'Open the calling list'],
      ] as const) {
        at.firstElementChild?.replaceChildren(words);
      }
    });
    const at = `${String(width)} px, text at ${text}`;
    for (const words of ['Set targets', 'Open the calling list']) {
      const past = await bar.getByText(words).evaluate((button) => {
        const range = document.createRange();
        range.selectNodeContents(button);
        const [text, box] = [range.getBoundingClientRect(), button.getBoundingClientRect()];
        return Math.max(box.left - text.left, text.right - box.right, box.right - innerWidth);
      });
      expect(past, `${words}, ${at}`).toBeLessThanOrEqual(0);
    }
  }
});

test('More never stands alone in the bar of a phone', async ({ page }) => {
  test.skip(projectName() !== 'phone', 'Only a phone has the bar.');
  await page.setViewportSize({ width: 320, height: 700 });
  await openRows(page);
  const bar = page.locator('[data-action-bar]');
  await expect(bar).toHaveCSS('position', 'fixed');
  // A button that this person does not get draws nothing in its place.
  await bar.locator('[data-action]').evaluate((place) => {
    place.replaceChildren();
  });
  await expect(bar).toHaveCSS('position', 'static');
});

test('the list beside an item is as wide as drawn', async ({ page }) => {
  test.skip(projectName() === 'phone', 'A phone shows one of the two at a time.');
  await openMore(page);
  const list = atPageWidth(page).getByRole('region', { name: 'Replies to decide' });
  expect((await list.boundingBox())?.width).toBeCloseTo(300, 0);
});

/** Whether what holds the focus is in sight: neither its top nor its foot is under another part. */
const focusInSight = (page: Page) =>
  page.evaluate(() => {
    const held = document.activeElement;
    if (held === null) return false;
    const at = held.getBoundingClientRect();
    const middle = at.left + at.width / 2;
    return [at.top + 2, at.bottom - 2].every((y) => {
      const top = document.elementFromPoint(middle, y);
      return top !== null && (held.contains(top) || top.contains(held));
    });
  });

test.describe('the page of a form', () => {
  const count = (page: Page) => page.getByRole('status').filter({ visible: true });

  test('keeps Save in sight and counts what is not saved', async ({ page }) => {
    await page.goto('/design?view=form');
    const name = await hydrated(page.getByLabel('Name of the hub'));
    const phone = page.getByLabel('Phone number of the hub');
    const save = page.getByRole('button', { name: 'Save changes' });
    const undo = page.getByRole('button', { name: 'Undo changes' });
    await expect(page.getByText('Open today')).toBeVisible();
    await expect(page.getByText(/not saved$/).filter({ visible: true })).toHaveCount(0);
    await expect(save).toBeDisabled();
    await snap(page, 'design-form');

    const before = await name.boundingBox();
    await name.fill('Bikaner hub');
    await expect(count(page).getByText('1 change not saved')).toBeVisible();
    // The box being typed in stays where it is.
    expect(await name.boundingBox()).toEqual(before);
    await phone.fill('98290 00000');
    await expect(count(page).getByText('2 changes not saved')).toBeVisible();
    await expectNoAxeViolations(page);

    // At the end of the form the count and the buttons are still there.
    await page.getByLabel('Closes at').last().scrollIntoViewIfNeeded();
    await expect(count(page).getByText('2 changes not saved')).toBeInViewport({ ratio: 1 });
    await expect(save).toBeInViewport({ ratio: 1 });
    await expect(undo).toBeInViewport({ ratio: 1 });
    // On a phone they stand together in the bar at the foot, above the bar of screens.
    if (projectName() === 'phone') {
      const bar = await page.locator('[data-action-bar]').boundingBox();
      const screens = await page.getByRole('navigation', { name: 'Main screens' }).boundingBox();
      if (bar === null || screens === null) throw new Error('a bar is not drawn');
      expect(bar.y).toBeGreaterThan(480);
      expect(bar.y + bar.height).toBeLessThanOrEqual(screens.y + 1);
      await expect(page.locator('[data-action-bar]').getByRole('status')).toBeVisible();
    }

    // Typed back as it was, a box counts no more.
    await phone.fill('');
    await expect(count(page).getByText('1 change not saved')).toBeVisible();
    await undo.click();
    await expect(name).toHaveValue('Central hub');
    await expect(page.getByText(/not saved$/).filter({ visible: true })).toHaveCount(0);

    await name.fill('Bikaner hub');
    await save.click();
    await expect(page.getByText(/not saved$/).filter({ visible: true })).toHaveCount(0);
    await expect(name).toHaveValue('Bikaner hub');
  });

  test('is asked about before it is left', async ({ page }) => {
    await page.goto('/design?view=form');
    const name = await hydrated(page.getByLabel('Name of the hub'));
    await name.fill('Bikaner hub');
    await page.getByRole('link', { name: 'Colours, sizes and controls' }).click();
    const question = page.getByRole('dialog', { name: 'Leave without saving?' });
    await question.getByRole('button', { name: 'Keep editing' }).click();
    await expect(name).toHaveValue('Bikaner hub');
    await page.getByRole('link', { name: 'Colours, sizes and controls' }).click();
    await question.getByRole('button', { name: 'Leave', exact: true }).click();
    await expect(page).toHaveURL(/\/design$/);
  });

  test('hides no box behind its header or its bar, however long the title is', async ({ page }) => {
    test.slow();
    await page.goto('/design?view=form');
    const first = await hydrated(page.getByLabel('Name of the hub'));
    const last = page.getByLabel('Closes at').last();
    for (const title of [
      undefined,
      'Opening hours of a hub that opens early in the season, breaks at noon and closes late. '.repeat(
        3,
      ),
    ]) {
      if (title !== undefined) {
        await page.getByRole('heading', { level: 1 }).evaluate((heading, words) => {
          heading.textContent = words;
        }, title);
      }
      for (const [start, key] of [
        [last, 'Shift+Tab'],
        [first, 'Tab'],
      ] as const) {
        await start.focus();
        const hidden: string[] = [];
        for (let i = 1; i < 30; i += 1) {
          await page.keyboard.press(key);
          const box = await page.evaluate(() => document.activeElement?.id ?? '');
          expect(box).toMatch(/^form-/);
          if (!(await focusInSight(page))) hidden.push(`${key} ${box}`);
        }
        expect(hidden).toEqual([]);
      }
    }
  });
});
