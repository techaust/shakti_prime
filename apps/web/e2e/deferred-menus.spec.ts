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
// not notice: the keyboard and the focus.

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
});
