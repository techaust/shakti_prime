import type { Page } from '@playwright/test';
import { converterKey } from './converting-fixtures';
import { SOLD_ORDER_JOURNEY as j } from './sold-orders-fixtures';
import {
  expect,
  expectNoAxeViolations,
  hydrated,
  projectName,
  snap,
  test,
} from './support/fixtures';
import { signInThroughScreens } from './support/sign-in';
import { emailFor } from './support/users';

// Whoever sold an order answers its customer (docs/runs/phase7/fu-seller-sees.md): stories 1 and 2 of
// the walk from the Lead Converter's chair. The farmer rings about the pump whose project is
// finished, then about the one still going on, and the pump that stopped; the home rings about its
// rooftop. The converter, named on none of the projects, reads on each order where its project
// stands and what it waits for, raises the claim and sees it with the stores. The seed gives each
// project its own three orders and starts every run with no claim (`e2e/setup/sold-orders.ts`).

test.describe.configure({ retries: 0 });

async function openOrder(page: Page, order: keyof typeof j.orders): Promise<void> {
  const project = projectName();
  await page.goto(`/orders/${String(j.entityId)}/${j.orders[order].id[project]}`);
  await expect(
    page.getByRole('heading', { name: new RegExp(j.orders[order].no[project]), level: 1 }),
  ).toBeVisible();
}

/** The customer the converter is rung by: their page opens on what is open. */
async function openCustomer(page: Page, who: 'farm' | 'home'): Promise<void> {
  const project = projectName();
  await page.goto(`/customers/${j[who].account[project]}?company=${String(j.entityId)}`);
  await expect(
    page.getByRole('heading', { name: j[who].customer[project], level: 1 }),
  ).toBeVisible();
}

const part = (page: Page, name: 'Project' | 'Warranty') =>
  page.getByRole('region', { name, exact: true });

/** The whole menu: beside the page on a wide screen, behind the Menu button on a phone. */
async function menuOf(page: Page) {
  const beside = page.getByRole('navigation', { name: 'Main menu' });
  const button = page
    .getByRole('navigation', { name: 'Main screens' })
    .getByRole('button', { name: 'Menu' });
  await expect(beside.or(button).first()).toBeVisible();
  if (await button.isVisible()) {
    await (await hydrated(button)).click();
    return page.getByRole('dialog');
  }
  return beside;
}

test.describe('as the Lead Converter who sold it', () => {
  test.beforeEach(async ({ page }) => {
    await signInThroughScreens(page, emailFor(converterKey(projectName())));
  });

  test('answers the farmer: the finished pump, the one going on, and a claim for the pump that stopped', async ({
    page,
  }) => {
    test.setTimeout(180_000);
    await openOrder(page, 'finished');
    await expect(part(page, 'Project')).toContainText('Completed');
    await expect(part(page, 'Project').getByRole('link', { name: 'Open the project' })).toHaveCount(
      0,
    );

    await openOrder(page, 'going');
    const project = part(page, 'Project');
    await expect(project).toContainText('In progress');
    await expect(project).toContainText('3 of 5: Installation');
    await expect(project).toContainText('The visit, which is booked');
    await expect(project).toContainText(/Next visit\s*\d\d-\d\d-\d{4}/);

    const warranty = part(page, 'Warranty');
    await expect(warranty).toContainText('No claim is raised yet.');
    await expectNoAxeViolations(page);
    await (await hydrated(warranty.getByRole('button', { name: 'Raise a claim' }))).click();
    const dialog = page.getByRole('dialog', { name: 'Raise a warranty claim' });
    await expect(dialog.getByLabel('Product')).toContainText(j.item[projectName()].name);
    // Too short a word of the fault is asked for again, in its place.
    await dialog.getByLabel('Fault reported').fill('no');
    await dialog.getByRole('button', { name: 'Raise the claim' }).click();
    await expect(dialog.getByText('Describe the fault in 3 to 1,000 characters.')).toBeVisible();
    await dialog.getByLabel('Fault reported').fill('No water since Monday');
    await snap(page, 'sold-claim-dialog', { element: dialog });
    await expectNoAxeViolations(page);
    await dialog.getByRole('button', { name: 'Raise the claim' }).click();
    await expect(page.getByText(/^Claim .+ raised\. The stores are told\.$/)).toBeVisible();

    await expect(dialog).toBeHidden();
    await expect(warranty).toContainText('With the stores');
    await expect(warranty).toContainText('No water since Monday');
    await expect(warranty.getByRole('button', { name: 'Raise a claim' })).toHaveCount(0);
    await expect(warranty).toContainText('A claim for every product is with the stores.');
    // The same after the page is read again, and nothing of the stores' own pages opens from it.
    await page.reload();
    await expect(warranty).toContainText('With the stores');
    await expect(warranty.locator('a[href*="/inventory"]')).toHaveCount(0);
    // The other order of the same pump has its own claim to raise.
    await openOrder(page, 'finished');
    await expect(warranty.getByRole('button', { name: 'Raise a claim' })).toBeVisible();

    // The customer's page tells the same: what is open leads to both projects and the claim.
    await openCustomer(page, 'farm');
    const going = page.getByRole('link', {
      name: `Project of order ${j.orders.going.no[projectName()]}`,
    });
    await expect(page.getByText('No lead, order or project of theirs waits now.')).toHaveCount(0);
    await expectNoAxeViolations(page);
    await going.click();
    await expect(project).toContainText('3 of 5: Installation');
    await expect(project).toContainText('Completed');
    await expect(warranty).toContainText('No water since Monday');
    await expect(warranty.getByRole('button', { name: 'Raise a claim' })).toBeVisible();
    await expect(page.getByText('No projects with this company yet')).toHaveCount(0);
    await expectNoAxeViolations(page);
  });

  test('answers the home: where the rooftop stands, and none of its papers', async ({ page }) => {
    await openCustomer(page, 'home');
    await expect(
      page.getByRole('link', { name: `Project of order ${j.orders.rooftop.no[projectName()]}` }),
    ).toBeVisible();
    await expect(page.getByText('An answer from the electricity company')).toBeVisible();
    const customer = await page.content();
    for (const hidden of Object.values(j.hidden)) expect(customer).not.toContain(hidden);
    await openOrder(page, 'rooftop');
    const project = part(page, 'Project');
    await expect(project).toContainText('4 of 10: Feasibility');
    await expect(project).toContainText('An answer from the electricity company');
    await expect(project).toContainText('No visit is confirmed yet');
    await expectNoAxeViolations(page);
    await snap(page, 'sold-order-project', { element: project });
    const source = await page.content();
    for (const hidden of Object.values(j.hidden)) expect(source).not.toContain(hidden);
  });

  test('has no empty Projects in the menu, and its address never says there are none', async ({
    page,
  }) => {
    await page.goto('/orders');
    const menu = await menuOf(page);
    await expect(menu.getByRole('link', { name: 'Orders', exact: true }).first()).toBeVisible();
    await expect(menu.getByRole('link', { name: 'Projects', exact: true })).toHaveCount(0);
    await page.goto('/projects');
    await expect(page.getByRole('heading', { name: 'Projects', level: 1 })).toBeVisible();
    await expect(page.getByText('No projects going on')).toHaveCount(0);
  });
});
