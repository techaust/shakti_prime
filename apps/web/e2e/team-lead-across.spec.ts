import {
  dataGrid,
  expect,
  expectNoAxeViolations,
  hydrated,
  rowOf,
  tableOrCards,
  test,
} from './support/fixtures';
import { leadHeading, searchFor, unfoldList } from './support/lead-work';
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

/** The customers of a page, and the leads of a caller's list. */
const PAGE = 25;
const CALLS = 50;
const [mine, second] = ACROSS_PAIRS.theirs;
const [theirs, shared] = ACROSS_PAIRS.managers;
const ASK_MANAGER =
  'One of these customers is with more than one company, or someone outside your team looks after it. Ask a General Manager or an Executive to join them.';

test.beforeEach(async ({ page }) => {
  await signInThroughScreens(page, emailFor(ACROSS_LEAD.key));
  await expect(
    page.getByRole('button', { name: 'Showing All companies. Choose a company' }),
  ).toBeVisible();
});

test('sees the customers of both teams, loads more and opens one', async ({ page }) => {
  await page.goto('/customers?view=all&q=Yuvraj');
  const customers = dataGrid(page, 'Customers');
  await expect(rowOf(customers, acrossCustomer(1))).toContainText(ACROSS_COMPANIES.one.name);
  await expect(rowOf(customers, acrossCustomer(2))).toContainText(ACROSS_COMPANIES.two.name);
  const links = customers.getByRole('link', { name: /^Yuvraj farm \d\d$/ });
  await expect(links).toHaveCount(PAGE);
  await expectNoAxeViolations(page);

  // The rest, each once, in the order of the names and from both companies.
  for (const shown of [2 * PAGE, ACROSS_CUSTOMERS + 1]) {
    await page.getByRole('button', { name: 'Show more' }).click();
    await expect(links).toHaveCount(shown);
  }
  // The customer both companies serve is a row of each.
  await expect(rowOf(customers, acrossCustomer(shared))).toHaveCount(2);
  const names = Array.from({ length: ACROSS_CUSTOMERS }, (_, i) => acrossCustomer(i + 1));
  names.splice(shared, 0, acrossCustomer(shared));
  expect(await links.allTextContents()).toEqual(names);
  await expect(rowOf(customers, acrossCustomer(57))).toContainText(ACROSS_COMPANIES.one.name);
  await expect(page.getByRole('button', { name: 'Show more' })).toHaveCount(0);

  await customers.getByRole('link', { name: acrossCustomer(60), exact: true }).click();
  await expect(page.getByRole('heading', { name: acrossCustomer(60), level: 1 })).toBeVisible();
  await expect(page.getByText(ACROSS_CALLERS.two.name).first()).toBeVisible();
  await expectNoAxeViolations(page);
});

test('opens a caller’s calls from the team, loads more of them and keeps them', async ({
  page,
}) => {
  await page.goto('/calling');
  const team = tableOrCards(page, "Your team's calls");
  await expect(rowOf(team, ACROSS_CALLERS.one.name)).toContainText(ACROSS_COMPANIES.one.name);
  const theirs = rowOf(team, ACROSS_CALLERS.two.name);
  await expect(theirs).toContainText(ACROSS_COMPANIES.two.name);
  await expect(theirs).toContainText('53');
  await expectNoAxeViolations(page);

  await theirs.getByRole('link', { name: ACROSS_CALLERS.two.name }).click();
  const whose = `${ACROSS_CALLERS.two.name} in ${ACROSS_COMPANIES.two.name}: 53 calls to make`;
  await expect(page.getByRole('heading', { name: whose, level: 2 })).toBeVisible();
  await unfoldList(page);
  const leads = page.getByRole('listitem').getByRole('button', { name: /Yuvraj farm/ });
  await expect(leads).toHaveCount(CALLS);
  await page.getByRole('button', { name: 'Show more leads' }).click();
  await expect(leads).toHaveCount(53);
  // The list is read again when the page comes back to the front, and nothing is lost of it.
  await page.evaluate(() => document.dispatchEvent(new Event('visibilitychange')));
  await expect(leads).toHaveCount(53);
  await expectNoAxeViolations(page);
});

for (const workspace of [
  { name: 'Calling', address: '/calling?view=mine' },
  { name: 'Converting', address: '/converting?view=mine' },
]) {
  test(`tells the leads of a shared customer apart in the search of ${workspace.name}`, async ({
    page,
  }) => {
    await page.goto(workspace.address);
    const name = acrossCustomer(shared);
    for (const { name: company } of Object.values(ACROSS_COMPANIES)) {
      await searchFor(page, name);
      // The search is by likeness, so other customers of the like name stand below these two.
      const hits = page.getByRole('list', { name: 'Leads found' }).getByRole('button', { name });
      await expect(hits).toHaveCount(2);
      await expectNoAxeViolations(page);
      await hits.filter({ hasText: company }).click();
      // The lead that opens says whose it is, before a number is asked for or a call saved.
      const header = leadHeading(page, name).locator('xpath=../../..');
      await expect(header).toContainText(company);
      const others = Object.values(ACROSS_COMPANIES).filter((c) => c.name !== company);
      for (const other of others) await expect(header).not.toContainText(other.name);
    }
    await expectNoAxeViolations(page);
  });
}

test('may join a pair of their team, and reads whose work it is for a shared customer', async ({
  page,
}) => {
  await page.goto('/customers?view=may_be_same');
  const pairs = tableOrCards(page, 'Pairs that may be one');
  // The list names the same customers as the pair's page, so that page is waited for before anything
  // is looked for on it.
  const compare = async (n: number) => {
    await rowOf(pairs, acrossCustomer(n))
      .getByRole('link', { name: /^Compare/ })
      .click();
    await expect(
      page.getByRole('heading', { name: 'Is this one customer?', level: 1 }),
    ).toBeVisible();
  };
  await expect(pairs.getByRole('link', { name: /^Compare/ })).toHaveCount(2);
  await expectNoAxeViolations(page);

  // A customer who is with both companies: the sentence stands where Join them would be, and the
  // pair can still be told apart.
  await compare(shared);
  await expect(page.getByText(ASK_MANAGER)).toBeVisible();
  await expect(page.getByRole('button', { name: 'Not the same' })).toBeVisible();
  await expect(page.getByRole('button', { name: 'Join them' })).toHaveCount(0);
  await expectNoAxeViolations(page);

  // The other pair is only with the first company: Join them is offered, and counts what moves.
  await page.goBack();
  await compare(mine);
  await expect(page.getByText(ASK_MANAGER)).toHaveCount(0);
  await expect(page.getByRole('link', { name: acrossCustomer(second) })).toBeVisible();
  await (await hydrated(page.getByRole('button', { name: 'Join them' }))).click();
  const question = page.getByRole('alertdialog', { name: 'Join these two customers?' });
  for (const what of ['1 lead', '1 person', '1 place']) await expect(question).toContainText(what);
  await question.getByRole('button', { name: 'Cancel' }).click();
  await expect(question).toHaveCount(0);

  // The customer's own page asks the same, and leads to the pair.
  await page.goBack();
  await compare(shared);
  await page.getByRole('link', { name: acrossCustomer(theirs) }).click();
  await expect(page.getByRole('heading', { name: acrossCustomer(theirs), level: 1 })).toBeVisible();
  await expect(page.getByText(/^This may be the same as Yuvraj farm/)).toBeVisible();
  await expectNoAxeViolations(page);
  await page.getByRole('link', { name: 'Compare' }).click();
  await expect(page.getByText(ASK_MANAGER)).toBeVisible();
});
