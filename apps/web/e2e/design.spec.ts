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

/*
 * The shared parts of docs/08-design-system.md §6 on their view of the design preview: pictured,
 * checked for accessibility, worked by the keyboard alone, and drawn on the smallest phone with
 * text at twice its size.
 */
test.use(signedInAs('executive'));

/** The light panel, where each part stands once; the other three hold the same. */
const light = (page: Page) => page.getByRole('region', { name: 'Light', exact: true });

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
  const question = page.getByRole('alertdialog', { name: 'Cancel order SO-1184?' });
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

test('no part runs off the smallest phone, with text at twice its size too', async ({ page }) => {
  await openParts(page);
  await page.setViewportSize({ width: 320, height: 700 });
  // The page's own part of the screen: the bar above it is the shell's.
  const tooWide = () =>
    page.getByRole('main').evaluate((main) => main.scrollWidth - main.clientWidth);
  await expect.poll(tooWide).toBeLessThanOrEqual(0);
  await page.addStyleTag({ content: 'html { font-size: 200% }' });
  await expect.poll(tooWide).toBeLessThanOrEqual(0);
});

test('a small table sorts by its headings, and by the same choice on a phone', async ({ page }) => {
  await openParts(page);
  const rows = rowsHeld(light(page), 'Callers this week');
  await expect(rows.first()).toContainText('Dealer desk');
  const heading = light(page).getByRole('columnheader', { name: 'Late calls' });
  const chosen = light(page).getByRole('button', { name: 'Late calls, most first' });
  const phone = await chosen.isVisible();
  if (!phone) await expect(heading).toHaveAttribute('aria-sort', 'descending');
  else await expect(chosen).toHaveAttribute('aria-current', 'true');

  const late = phone ? chosen : heading.getByRole('button');
  await late.press('Enter');
  await expect(rows.first()).toContainText('South desk');
  if (!phone) await expect(heading).toHaveAttribute('aria-sort', 'ascending');
  const now = phone
    ? light(page).getByRole('button', { name: 'Late calls, fewest first' })
    : heading.getByRole('button');
  await expect(now).toBeFocused();
});

test('the search finds, chooses and says so, by the keyboard alone', async ({ page }) => {
  await openParts(page);
  const box = light(page).getByRole('combobox', { name: 'Add an item' });
  await expect(box).toHaveAccessibleDescription(/two letters or more/);
  await box.press('p');
  await expect(box).toHaveAttribute('aria-expanded', 'false');
  await box.pressSequentially('ump');
  const list = page.getByRole('listbox', { name: 'Items' });
  await expect(list.getByRole('option')).toHaveCount(5);
  await expect(light(page).getByRole('status').filter({ hasText: '5 items' })).toBeAttached();
  await expectNoAxeViolations(page, { include: '[role="listbox"]' });

  await box.press('ArrowDown');
  await box.press('ArrowDown');
  const second = list.getByRole('option', { name: /7\.5 HP/ });
  await expect(second).toHaveAttribute('aria-selected', 'true');
  await expect(box).toHaveAttribute(
    'aria-activedescendant',
    (await second.getAttribute('id')) ?? '',
  );
  await box.press('Enter');
  await expect(light(page).getByText('Added: Submersible pump, 7.5 HP')).toBeVisible();
  await expect(list).toBeHidden();
  await expect(box).toHaveValue('');
  await expect(box).toBeFocused();

  // The mouse or a finger chooses as well, and the focus stays in the box.
  await box.fill('panel');
  await list.getByRole('option', { name: /540 W/ }).click();
  await expect(light(page).getByText('Added: Solar panel, 540 W')).toBeVisible();
  await expect(box).toBeFocused();
});

test('the search shows the answer to the last words alone, and what to do without one', async ({
  page,
}) => {
  await openParts(page);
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
  await openParts(page);
  await light(page).getByRole('button', { name: 'Send another item' }).click();
  const question = page.getByRole('alertdialog', { name: 'Which item goes in its place?' });
  const box = question.getByRole('combobox', { name: 'The new item' });
  await expect(box).toBeFocused();
  // Without a choice it says what is missing.
  await box.press('Enter');
  await expect(box).toHaveAccessibleDescription(/Choose an item/);
  await box.fill('pump');
  const options = question.getByRole('option');
  await expect(options).toHaveCount(5);
  // The last one can be seen and pressed: the dialog cuts nothing off.
  await box.press('ArrowUp');
  await expect(options.last()).toBeInViewport({ ratio: 1 });
  await box.press('Escape');
  await expect(options.first()).toBeHidden();
  await expect(question).toBeVisible();
  await box.press('ArrowDown');
  await options.filter({ hasText: 'Surface pump' }).click();
  await expect(box).toHaveValue('Surface pump, 3 HP');
  await expect(box).not.toHaveAccessibleDescription(/Choose an item/);
  await box.press('Escape');
  await expect(question).toBeHidden();
});

test('a question takes the one thing it needs, and says all that is missing at once', async ({
  page,
}) => {
  await openParts(page);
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
  await page.goto('/design?view=parts');
  const wide = page.getByRole('region', { name: 'With the width of a page' });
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
  await openParts(page);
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

test('a fold opens by its name and for a link to what is inside', async ({ page }) => {
  await openParts(page);
  const panel = light(page);
  const july = panel.getByText('From 01-07-2025');
  await expect(july).toBeHidden();
  await panel.getByRole('link', { name: 'See July 2025' }).press('Enter');
  await expect(july).toBeInViewport();
  await panel.getByText('Earlier rates').press('Enter');
  await expect(july).toBeHidden();
});
