import {
  expect,
  expectNoAxeViolations,
  hydrated,
  signedInAs,
  snap,
  test,
} from './support/fixtures';

test.describe('as an Executive', () => {
  test.use(signedInAs('executive'));

  test('opens the price lists', async ({ page }) => {
    await page.goto('/price-master');
    await expect(page.getByRole('heading', { name: 'Price lists', level: 1 })).toBeVisible();
    await expectNoAxeViolations(page);
    await snap(page, 'price-master-executive');
  });
});

test.describe('as a tele-caller, who reads prices only', () => {
  test.use(signedInAs('teleCaller'));

  test('opens the price lists without the price action', async ({ page }) => {
    await page.goto('/price-master');
    await expect(page.getByRole('heading', { name: 'Price lists', level: 1 })).toBeVisible();
    await expect(page.getByRole('button', { name: /^Set price/ })).toHaveCount(0);
    await expectNoAxeViolations(page);
    await snap(page, 'price-master-read-only');
  });
});

// Last in the file, after its pictures: it leaves a draft list, which no quote uses.
test.describe('as an Executive approving a list', () => {
  test.use(signedInAs('executive'));

  test('reads how many items and kits have no price before approving', async ({ page }) => {
    await page.goto('/price-master');
    await (await hydrated(page.getByRole('button', { name: 'New price list' }))).click();
    const start = page.getByRole('dialog');
    await start.getByRole('button', { name: 'Start list' }).click();
    await expect(start).toBeHidden();
    await (await hydrated(page.getByRole('button', { name: 'Approve', exact: true }))).click();
    const approve = page.getByRole('dialog');
    await expect(
      approve.getByText(/no price on this list|Every item and kit has a price on this list/),
    ).toBeVisible();
    await expect(approve.getByRole('button', { name: 'Approve list' })).toBeEnabled();
    await expectNoAxeViolations(page, { include: '[role="dialog"]' });
    await approve.getByRole('button', { name: 'Cancel' }).click();
    await expect(approve).toBeHidden();
  });
});
