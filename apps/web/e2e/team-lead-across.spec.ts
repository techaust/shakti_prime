import type { Page } from '@playwright/test';
import {
  dataGrid,
  expect,
  expectNoAxeViolations,
  rowOf,
  tableOrCards,
  test,
} from './support/fixtures';
import { signInThroughScreens } from './support/sign-in';
import { emailFor } from './support/users';
import {
  ACROSS_CALLERS,
  ACROSS_COMPANIES,
  ACROSS_CUSTOMERS,
  ACROSS_LEAD,
  ACROSS_PAIRS,
  acrossCustomer,
} from './team-lead-across-fixtures';

// A Sales Team Lead with a team in each of two companies, viewing All companies: the customers,
// queues and possible duplicates of both teams, each read in its own company. The seed makes the
// person, two callers and their customers (`e2e/setup/team-lead-across.ts`); the journey changes
// none of them.

const PAGE = 50;
const [mine, second] = ACROSS_PAIRS.theirs;
const [theirs, shared] = ACROSS_PAIRS.managers;
const ASK_MANAGER =
  'One of these customers is with more than one company, or someone outside your team looks after it. Ask a General Manager or an Executive to merge them.';

test.beforeEach(async ({ page }) => {
  await signInThroughScreens(page, emailFor(ACROSS_LEAD.key));
  await expect(
    page.getByRole('button', { name: 'Showing All companies. Choose a company' }),
  ).toBeVisible();
});

test('sees the customers of both teams, loads more and opens one', async ({ page }) => {
  await page.goto('/customers');
  const customers = dataGrid(page, 'Customers');
  await expect(rowOf(customers, acrossCustomer(1))).toContainText(ACROSS_COMPANIES.one.name);
  await expect(rowOf(customers, acrossCustomer(2))).toContainText(ACROSS_COMPANIES.two.name);
  // The customer both companies serve is a row of each.
  await expect(rowOf(customers, acrossCustomer(shared))).toHaveCount(2);
  const links = customers.getByRole('link', { name: /^Yuvraj farm \d\d$/ });
  await expect(links).toHaveCount(PAGE);
  await expectNoAxeViolations(page);

  // The rest, each once, in the order of the names and from both companies.
  await page.getByRole('button', { name: 'Load more' }).click();
  await expect(links).toHaveCount(ACROSS_CUSTOMERS + 1);
  const names = Array.from({ length: ACROSS_CUSTOMERS }, (_, i) => acrossCustomer(i + 1));
  names.splice(shared, 0, acrossCustomer(shared));
  expect(await links.allTextContents()).toEqual(names);
  await expect(rowOf(customers, acrossCustomer(57))).toContainText(ACROSS_COMPANIES.one.name);
  await expect(page.getByRole('button', { name: 'Load more' })).toHaveCount(0);

  await customers.getByRole('link', { name: acrossCustomer(60) }).click();
  await expect(page.getByRole('heading', { name: acrossCustomer(60), level: 1 })).toBeVisible();
  await expect(page.getByText(ACROSS_CALLERS.two.name).first()).toBeVisible();
  await expectNoAxeViolations(page);
});

/** The number of leads the queue says it shows. */
const queueCount = (page: Page, count: number) =>
  expect(
    page
      .getByRole('region', { name: 'Queue' })
      .getByText(`${String(count)} leads to call`, { exact: false }),
  ).toBeVisible();

test('opens a caller’s queue from the team, loads more of it and refreshes it', async ({
  page,
}) => {
  await page.goto('/calling?view=team');
  const team = tableOrCards(page, 'Team queues');
  await expect(rowOf(team, ACROSS_CALLERS.one.name)).toContainText(ACROSS_COMPANIES.one.name);
  await expect(rowOf(team, ACROSS_CALLERS.two.name)).toContainText(ACROSS_COMPANIES.two.name);
  await expect(rowOf(team, ACROSS_CALLERS.two.name)).toContainText('53');
  await expectNoAxeViolations(page);

  await team.getByRole('link', { name: `Open queue of ${ACROSS_CALLERS.two.name}` }).click();
  await expect(
    page.getByRole('heading', {
      name: `${ACROSS_CALLERS.two.name}'s queue in ${ACROSS_COMPANIES.two.name}`,
      level: 1,
    }),
  ).toBeVisible();
  await queueCount(page, PAGE);
  const queue = page.getByRole('region', { name: 'Queue' });
  await queue.getByRole('button', { name: 'Load more' }).click();
  await queueCount(page, 53);
  // Read again it is the first page of the same queue, not an empty one.
  await queue.getByRole('button', { name: 'Refresh' }).click();
  await queueCount(page, PAGE);
  await expect(queue.getByRole('button', { name: /Yuvraj farm/ })).toHaveCount(PAGE);
  await expectNoAxeViolations(page);
});

for (const workspace of [
  { name: 'Calling', address: '/calling' },
  { name: 'Converting', address: '/converting' },
]) {
  test(`tells the leads of a shared customer apart in the search of ${workspace.name}`, async ({
    page,
  }) => {
    await page.goto(workspace.address);
    const name = acrossCustomer(shared);
    const search = async () => {
      await page.getByRole('searchbox', { name: 'Find a lead' }).fill(name);
      await page.keyboard.press('Enter');
    };
    for (const { name: company } of Object.values(ACROSS_COMPANIES)) {
      await search();
      // The search is by likeness, so other customers of the like name stand below these two.
      const hits = page.getByRole('list', { name: 'Leads found' }).getByRole('button', { name });
      await expect(hits).toHaveCount(2);
      await expectNoAxeViolations(page);
      await hits.filter({ hasText: company }).click();
      // The lead that opens says whose it is, before a number is asked for or a call saved.
      const lead = page.getByRole('region', { name });
      await expect(lead).toContainText(company);
      const others = Object.values(ACROSS_COMPANIES).filter((c) => c.name !== company);
      for (const other of others) await expect(lead).not.toContainText(other.name);
    }
    await expectNoAxeViolations(page);
  });
}

test('may merge a pair of their team, and reads whose work it is for a shared customer', async ({
  page,
}) => {
  await page.goto('/duplicates');
  const card = (n: number) => page.getByRole('article').filter({ hasText: acrossCustomer(n) });
  await expect(page.getByRole('article')).toHaveCount(2);

  // A customer who is with both companies: the sentence stands where Merge would be, and the pair
  // can still be set aside.
  await expect(card(shared).getByRole('link', { name: acrossCustomer(theirs) })).toBeVisible();
  await expect(card(shared).getByText(ASK_MANAGER)).toBeVisible();
  await expect(card(shared).getByRole('button', { name: 'Not the same' })).toBeVisible();
  await expect(card(shared).getByRole('button', { name: 'Merge', exact: true })).toHaveCount(0);

  // The other pair is only with the first company: Merge is offered, and counts what would move.
  await expect(card(mine).getByText(ASK_MANAGER)).toHaveCount(0);
  await expectNoAxeViolations(page);
  await card(mine).getByRole('button', { name: 'Merge', exact: true }).click();
  const dialog = page.getByRole('dialog', { name: 'Merge customers' });
  await expect(dialog.getByRole('group', { name: 'Which one to keep' })).toContainText(
    acrossCustomer(second),
  );
  for (const what of ['Leads', 'Contacts', 'Sites']) {
    const count = dialog.locator('dl > div').filter({ has: page.getByText(what, { exact: true }) });
    await expect(count.locator('dd')).toHaveText('1');
  }
  await dialog.getByRole('button', { name: 'Cancel' }).click();
  await expect(dialog).toHaveCount(0);

  // The customer's own page says the same of the pair.
  await card(shared)
    .getByRole('link', { name: acrossCustomer(theirs) })
    .click();
  await expect(page.getByRole('heading', { name: acrossCustomer(theirs), level: 1 })).toBeVisible();
  const section = page.getByRole('region', { name: 'Possible duplicates' });
  await expect(section.getByText(ASK_MANAGER)).toBeVisible();
  await expect(section.getByRole('button', { name: 'Merge', exact: true })).toHaveCount(0);
  await expectNoAxeViolations(page);
});
