import type { Page } from '@playwright/test';
import { openCustomer, openView } from './support/customers';
import {
  expect,
  expectNoAxeViolations,
  hydrated,
  rowOf,
  showCompany,
  signedInAs,
  snap,
  tableOrCards,
  test,
} from './support/fixtures';
import { fillLead, freshMobile, saveButton, saveNewLead } from './support/new-lead';
import { SNAPSHOT_COMPANY } from './support/users';

// Two records that may be one (CRM-03, docs/03-roadmap-appendix/phase1.md §7.4, and
// docs/runs/phase7/vs-customers.md, point 14): a customer typed in twice is found by the lead form,
// compared on a page of its own, joined and taken apart again; a repeat enquiry for the same work
// within 30 days goes to the open lead; and a pair somebody says is two people is not asked about
// again.

/** Two customers of one name and number: the second asks about a rooftop. */
async function addTwice(page: Page, first: string): Promise<{ name: string; mobile: string }> {
  const name = `${first} ${String(Date.now()).slice(-6)}`;
  const mobile = freshMobile();
  await saveNewLead(page, { name, mobile, wants: 'Farmer Pumps' });
  await saveNewLead(page, { name, mobile, wants: 'Residential Rooftop' });
  return { name, mobile };
}

/** Opens the pair of these two from the list of pairs. */
async function openPair(page: Page, name: string): Promise<void> {
  await page.goto('/customers?view=may_be_same');
  const pair = `${name} and ${name}`;
  await rowOf(tableOrCards(page, 'Pairs that may be one'), pair)
    .getByRole('link', { name: `Compare ${pair}` })
    .click();
  await expect(
    page.getByRole('heading', { name: 'Is this one customer?', level: 1 }),
  ).toBeVisible();
}

test.describe('two records that may be one, as a sales team lead', () => {
  test.use(signedInAs('teamLead'));

  test('are compared, joined and taken apart again', async ({ page }) => {
    // Three lead forms, a joining, its undoing and the accessibility checks: a long journey.
    test.slow();
    const { name, mobile } = await addTwice(page, 'Kishan Lal');

    // Asked again about pumps within 30 days: the enquiry goes to the open pumps lead.
    await page.goto('/leads/new');
    await fillLead(page, { name, mobile, wants: 'Farmer Pumps' });
    await saveButton(page).click();
    await expect(
      page.getByText(`${name} already has an open lead for this. The enquiry was added to it.`),
    ).toBeVisible();

    await page.goto('/customers?view=may_be_same');
    const pair = `${name} and ${name}`;
    const row = rowOf(tableOrCards(page, 'Pairs that may be one'), pair);
    await expect(row).toHaveCount(1);
    await expect(row).toContainText('Very likely');
    await expect(row).toContainText('the same phone number');
    await expectNoAxeViolations(page);
    await openPair(page, name);

    // Two customers of one name are told apart by when each was added, and what each holds.
    const sides = page.getByRole('table', { name: 'The two records, side by side' });
    await expect(sides.getByText('Added first')).toBeVisible();
    await expect(sides.getByText('Added later')).toBeVisible();
    const keep = sides.getByRole('radio', { name: /^Keep this one/ });
    await expect(keep.first()).toBeChecked();
    await expect(page.getByText(`When you join them, ${name} stays. 1 lead`)).toBeVisible();
    await expectNoAxeViolations(page);

    await page.getByRole('button', { name: 'Join them' }).click();
    const question = page.getByRole('alertdialog', { name: 'Join these two customers?' });
    // What moves is counted before anyone agrees: the other customer's one lead.
    await expect(question).toContainText('1 lead');
    await expectNoAxeViolations(page, { include: '[role="alertdialog"]' });
    await question.getByRole('button', { name: 'Join them' }).click();
    await expect(page.getByText('The two customers are one now.')).toBeVisible();

    // The kept customer shows the other, with the button that takes it back.
    await openCustomer(page, name);
    await openView(page, 'People and places');
    const joined = page.getByRole('region', { name: 'Joined with this customer' });
    await expect(joined.getByText(`${name} was joined with this customer on`)).toBeVisible();
    await expectNoAxeViolations(page);
    await (await hydrated(joined.getByRole('button', { name: 'Separate them' }))).click();
    await expect(page.getByText('They are two customers again.', { exact: false })).toBeVisible();
    await expect(joined).toHaveCount(0);
    // The question stands again, on the customer's page and among the pairs.
    await openView(page, 'Open now');
    await expect(page.getByText(`This may be the same as ${name}`)).toBeVisible();
    await openPair(page, name);
  });

  test('stay two when somebody says so, and are not asked about again', async ({ page }) => {
    test.slow();
    const { name } = await addTwice(page, 'Ghanshyam Sen');
    await openPair(page, name);
    // The names and the days are this run's own.
    await snap(page, 'duplicate-pair', {
      mask: [page.getByText(name), page.getByText(/\b20\d\d\b/), page.getByText(/\d\d:\d\d/)],
    });
    await (await hydrated(page.getByRole('button', { name: 'Not the same' }))).click();
    const question = page.getByRole('alertdialog', { name: 'Are these two different customers?' });
    // Cancel leaves the pair as it is.
    await question.getByRole('button', { name: 'Cancel' }).click();
    await expect(question).toHaveCount(0);
    await page.getByRole('button', { name: 'Not the same' }).click();
    await question.getByRole('button', { name: 'They are different' }).click();
    // The question speaks of the same, so the answer is told by the question's going.
    await expect(question).toHaveCount(0);
    await expect(page.getByText(/^We do not ask about this pair again\./)).toBeVisible();
    await page.goto('/customers?view=may_be_same');
    await expect(page.getByText(`${name} and ${name}`)).toHaveCount(0);
  });
});

test.describe('the pairs as a tele-caller', () => {
  test.use(signedInAs('teleCaller'));

  test('are no view of hers', async ({ page }) => {
    await page.goto('/customers?view=may_be_same');
    const views = page.getByRole('navigation', { name: 'Views of the customers' });
    await expect(views.locator('[aria-current="page"]')).toHaveText(/^With open work/);
    await expect(views.getByRole('link', { name: /May be the same/ })).toHaveCount(0);
  });
});

// The screenshot: the snapshot company, where only the seed writes and no pair is ever found, so
// the screen shows the same every run.
test.describe('the pairs of the snapshot company', () => {
  test.use(signedInAs('executive'));

  test('are none, at the old address too', async ({ page }) => {
    await page.goto('/duplicates');
    await expect(page).toHaveURL(/\/customers\?view=may_be_same$/);
    await showCompany(page, SNAPSHOT_COMPANY.name);
    await expect(page.getByText('No two records look like one now.')).toBeVisible();
    await expectNoAxeViolations(page);
    await snap(page, 'duplicates');
  });
});
