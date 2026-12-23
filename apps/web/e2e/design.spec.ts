import type { Page } from '@playwright/test';
import { expect, expectNoAxeViolations, signedInAs, snap, test } from './support/fixtures';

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
