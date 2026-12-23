import type { Page } from '@playwright/test';
import {
  expect,
  expectNoAxeViolations,
  hydrated,
  projectName,
  signedInAs,
  snap,
  test,
} from './support/fixtures';

/*
 * The shared parts of docs/08-design-system.md §6 on their view of the design preview: pictured,
 * checked for accessibility, worked by the keyboard alone, and drawn on the smallest phone with
 * text at twice its size.
 */
test.use(signedInAs('executive'));

/** The light panel, where each part stands once; the other three hold the same. */
const light = (page: Page) => page.getByRole('region', { name: 'Light', exact: true });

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
  await expect(page.getByRole('link', { name: 'Shared parts' })).toHaveAttribute(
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
  // Past the end of the range it comes back when the box is left.
  await pumps.fill('50');
  await pumps.press('Tab');
  await expect(pumps).toHaveValue('20');
});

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

test('a number goes with its form only once it is allowed', async ({ page }) => {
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
  await expect(sent).toHaveAttribute('data-sent', '20');
  await expect(pumps).toHaveValue('20');
  await pumps.fill('2.5');
  await pumps.press('Enter');
  await expect(sent).toHaveAttribute('data-sent', '3');
  // What is no number is dropped, and the one before it stays.
  await pumps.fill('many');
  await pumps.press('Tab');
  await expect(pumps).toHaveValue('3');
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
  await panel.getByRole('button', { name: 'Cancel the order' }).press('Enter');
  const question = page.getByRole('alertdialog', { name: /Khatu Shyamji/ });
  await expect(question).toBeVisible();
  expect(await question.evaluate((el) => el.scrollWidth - el.clientWidth)).toBeLessThanOrEqual(0);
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
