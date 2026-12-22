import type { Locator, Page } from '@playwright/test';
import {
  dataGrid,
  expect,
  expectNoAxeViolations,
  hydrated,
  signedInAs,
  test,
} from './support/fixtures';

// The menus beside and inside the grids load their code on first use (`DeferredMenu` in
// packages/ui), so they stay out of the page's first load. These journeys hold what a person must
// not notice: the keyboard, the focus, and a download that fails.

const FAILED = 'This did not open. Check your connection and try again.';

/** The app's own code from now on cannot be fetched, as on a lost connection; answers the undo. */
async function blockDownloads(page: Page): Promise<() => Promise<void>> {
  // The toast's own code comes once the page is idle: a person who presses a button has it.
  await page.waitForLoadState('networkidle');
  const code = '**/_next/static/**';
  await page.route(code, (route) => route.abort('internetdisconnected'));
  return () => page.unroute(code);
}

/** Presses `button` with the download blocked, then again once it works. */
async function failsThenOpens(page: Page, button: Locator): Promise<Locator> {
  await hydrated(button);
  const unblock = await blockDownloads(page);
  await button.click();
  await expect(page.getByText(FAILED)).toBeVisible();
  await expect(page.getByRole('menu')).toHaveCount(0);
  await expect(button).toBeEnabled();
  await expect(button).not.toHaveAttribute('aria-busy', 'true');
  await unblock();
  await button.click();
  const menu = page.getByRole('menu');
  await expect(menu).toBeVisible();
  return menu;
}

test.describe('the menus of a grid', () => {
  test.use(signedInAs('executive'));

  test('Columns opens from the keyboard on its first item and gives the focus back', async ({
    page,
  }) => {
    await page.goto('/customers');
    await expect(dataGrid(page, 'Customers')).toBeVisible();
    const columns = await hydrated(page.getByRole('button', { name: 'Columns' }));
    await expect(columns).toHaveAttribute('aria-haspopup', 'menu');
    await expect(columns).toHaveAttribute('aria-expanded', 'false');
    await columns.focus();
    await page.keyboard.press('Enter');
    const menu = page.getByRole('menu', { name: 'Columns' });
    await expect(menu).toBeVisible();
    // The name column is never hidden, so its item is off and the focus starts after it.
    await expect(menu.getByRole('menuitemcheckbox', { disabled: false }).first()).toBeFocused();
    await expectNoAxeViolations(page, { include: '[role="menu"]' });
    await page.keyboard.press('Escape');
    await expect(menu).toBeHidden();
    await expect(page.getByRole('button', { name: 'Columns' })).toBeFocused();
  });

  test('Columns says so when its menu cannot be fetched, and opens on the next press', async ({
    page,
  }) => {
    await page.goto('/customers');
    const menu = await failsThenOpens(page, page.getByRole('button', { name: 'Columns' }));
    await expect(menu.getByRole('menuitemradio', { name: 'Comfortable' })).toBeVisible();
  });

  test('Views says so when its menu cannot be fetched, and opens on the next press', async ({
    page,
  }) => {
    await page.goto('/customers');
    const menu = await failsThenOpens(page, page.getByRole('button', { name: 'Views' }));
    await expect(menu.getByRole('menuitem', { name: 'Save as a new view' })).toBeVisible();
    await expectNoAxeViolations(page, { include: '[role="menu"]' });
  });

  test('a Views dialog says so when it cannot be fetched, then opens and gives the focus back', async ({
    page,
  }) => {
    await page.goto('/customers');
    const views = await hydrated(page.getByRole('button', { name: 'Views' }));
    // Reaching the button fetches the menu, so only the dialogs' code is still to come.
    await views.focus();
    const unblock = await blockDownloads(page);
    const save = page.getByRole('menuitem', { name: 'Save as a new view' });
    await views.click();
    await save.click();
    await expect(page.getByText(FAILED)).toBeVisible();
    await expect(page.getByRole('dialog')).toHaveCount(0);
    await unblock();
    await views.click();
    await save.click();
    const dialog = page.getByRole('dialog', { name: 'Save this view' });
    await expect(dialog).toBeVisible();
    await expect(dialog.getByLabel('View name')).toBeVisible();
    await page.keyboard.press('Escape');
    await expect(dialog).toBeHidden();
    await expect(views).toBeFocused();
  });

  test("a row's Actions says so when its menu cannot be fetched, and opens on the next press", async ({
    page,
  }) => {
    await page.goto('/admin/users');
    const actions = page.getByRole('button', { name: /^Actions for / }).first();
    const menu = await failsThenOpens(page, actions);
    await menu.getByRole('menuitem', { name: 'Sign-ins' }).click();
    const dialog = page.getByRole('dialog');
    await expect(dialog).toBeVisible();
    await page.keyboard.press('Escape');
    await expect(dialog).toBeHidden();
    await expect(actions).toBeFocused();
  });
});
