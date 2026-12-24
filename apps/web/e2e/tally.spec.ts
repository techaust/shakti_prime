import type { Locator, Page } from '@playwright/test';
import {
  dataGrid,
  expect,
  expectNoAxeViolations,
  hydrated,
  projectName,
  rowOf,
  signedInAs,
  tableOrCards,
  test,
} from './support/fixtures';
import { screenReads } from './support/reads';
import { runLetters } from './support/run-letters';
import { pickMore } from './support/more';
import { savedMessagesGone, snap } from './support/snap';
import { TALLY_CHECK_JOURNEY as J } from './support/tally-checks';
import {
  computerCard,
  leaveKey,
  linkCompany,
  setUpComputer,
  stopComputer,
  TALLY,
} from './support/tally-computers';

// TC2 Tally ingest (docs/03-roadmap-appendix/phase5.md §6.3; docs/runs/phase7/vs-settings-systems.md
// point 2): an Executive sets up an office computer step by step (its number and key shown once,
// each with Copy, and leaving asks), links a Tally company, makes a new key and turns the old one
// off, stops reading the company and stops the computer; every layout pictures the page of the key
// and the computer's card; Accounts open Tally checks, where no check waits; an Executive confirms
// a held check, which waits until its records were opened and then asks; the connections' details
// list the Tally section. Each computer is this journey's own run.

const ROW_TABLE = 'Companies it reads';

test.describe('the office computers that read Tally, as an Executive', () => {
  test.use(signedInAs('executive'));
  test.describe.configure({ mode: 'serial' });

  test('sets one up, links a company, changes its key and stops it', async ({ page }, testInfo) => {
    // One project changes the computers, so two browsers never edit them at once.
    test.skip(testInfo.project.name !== 'desktop-light', 'the computers are edited in one project');
    const run = String(Date.now()).slice(-6);
    const name = `Office computer ${run}`;
    // The run in letters: its digits beside the year's could make an Aadhaar number, stored masked.
    const tallyCompany = `RCREF ${runLetters(run)} 2026-27`;
    await setUpComputer(page, name);
    await expect(page.getByText('The key is shown only now.', { exact: false })).toBeVisible();
    await expect(page.getByText('Nothing heard yet.', { exact: false })).toBeVisible();
    // The key stands in the page alone, never in its address.
    const key = await page.getByLabel('Key', { exact: true }).inputValue();
    expect(key.length).toBeGreaterThan(20);
    expect(page.url()).not.toContain(key);
    // Leaving asks, and staying keeps the key in sight.
    await page.getByRole('link', { name: 'Tally', exact: true }).first().click();
    const leaving = page.getByRole('dialog');
    await leaving.getByRole('button', { name: 'Keep editing' }).click();
    await expect(page.getByLabel('Key', { exact: true })).toHaveValue(key);
    await leaveKey(page);

    const card = computerCard(page, name);
    await expect(card.getByText('Not heard yet')).toBeVisible();
    // The band names one or two computers; more of them share one that counts them.
    await expect(
      page
        .getByText(new RegExp(`^(${name} has|\\d+ office computers have) not answered yet$`))
        .first(),
    ).toBeVisible();
    await linkCompany(page, { computer: name, company: 'RCREF', tally: tallyCompany });
    const row = rowOf(tableOrCards(page, ROW_TABLE), tallyCompany);
    await expect(row).toContainText('RCREF');
    await expect(row).toContainText(name);
    await expect(card.getByText('1 Tally company')).toBeVisible();

    // A new key is made on a page of its own, and works beside the old one until that is off.
    await pickMore(page, `More for ${name}`, 'Make a new key');
    await (await hydrated(page.getByRole('button', { name: 'Make a new key' }))).click();
    await expect(
      page.getByRole('heading', { name: `New key for ${name}`, level: 1 }),
    ).toBeVisible();
    expect(await page.getByLabel('Key', { exact: true }).inputValue()).not.toBe(key);
    // What stops says so and asks first; saying no changes nothing.
    const question = page.getByRole('alertdialog');
    const retire = page.getByRole('button', { name: 'Turn old key off' });
    await retire.click();
    await expect(question.getByRole('heading', { name: 'Turn the old key off?' })).toBeVisible();
    await expect(question).toContainText('cannot be turned on again');
    await expectNoAxeViolations(page);
    await question.getByRole('button', { name: 'Keep both keys' }).click();
    await expect(question).toHaveCount(0);
    await expect(retire).toBeFocused();
    await retire.click();
    await question.getByRole('button', { name: 'Turn old key off' }).click();
    await expect(page.getByText('The old key is turned off.').first()).toBeVisible();
    // Nothing is left to lose, so leaving asks nothing.
    await page.getByRole('button', { name: 'Back to Tally' }).click();
    await expect(page.getByRole('heading', { name: 'Tally', level: 1 })).toBeVisible();
    await expect(card.getByText(/New key ends with/)).toHaveCount(0);

    await pickMore(page, `More for ${tallyCompany}, read into RCREF`, 'Stop reading it');
    await expect(question).toContainText('Its records stop coming in to RCREF.');
    await question.getByRole('button', { name: 'Stop reading it' }).click();
    await expect(page.getByText('The Tally company is no longer read.')).toBeVisible();
    await expect(row).toHaveCount(0);

    await pickMore(page, `More for ${name}`, 'Stop this computer');
    await expect(question).toContainText('It cannot be started again');
    await question.getByRole('button', { name: 'Keep it' }).click();
    await expect(card).toBeVisible();
    await pickMore(page, `More for ${name}`, 'Stop this computer');
    // Two presses in a row act once, and nothing is refused.
    await question.getByRole('button', { name: 'Stop this computer' }).dblclick();
    await expect(page.getByText(`${name} is stopped.`)).toHaveCount(1);
    await expect(card).toHaveCount(0);
    await expect(
      page.getByRole('region', { name: 'Stopped computers' }).getByText(name),
    ).toBeVisible();
    // Nothing was refused: neither the page nor a message at its corner says so.
    await expect(page.getByRole('main').getByRole('alert').filter({ hasText: /./ })).toHaveCount(0);
    await expect(page.locator('[data-sonner-toast][data-type="error"]')).toHaveCount(0);
  });

  test('shows a new key once, and the computer, in every layout', async ({ page }, testInfo) => {
    // Every project sets up a computer of its own, named for it, and stops it at the end.
    const name = `Office computer ${testInfo.project.name} ${String(Date.now()).slice(-6)}`;
    await setUpComputer(page, name);
    await expectNoAxeViolations(page);
    // The number and the key are marked as changing; the title naming the computer is masked.
    await snap(page, 'tally-computer-key', {
      element: page.locator('main'),
      mask: [page.getByRole('heading', { level: 1 })],
    });
    await leaveKey(page);
    const card = computerCard(page, name);
    await expect(card.getByText('Not heard yet')).toBeVisible();
    await expectNoAxeViolations(page);
    await savedMessagesGone(page);
    await snap(page, 'tally-computer-card', {
      element: card,
      mask: [card.getByRole('heading', { name }), card.getByText(/Key ends with/)],
    });
    await stopComputer(page, name);
  });

  test('a question is held while it runs, and an old key is turned off only as it was shown', async ({
    page,
    context,
  }, testInfo) => {
    // Every project has a computer of its own.
    const reads = await screenReads(page);
    const run = String(Date.now()).slice(-6);
    const name = `Office computer two ${testInfo.project.name} ${run}`;
    const books = `RCREF ${runLetters(run)} ${testInfo.project.name}`;
    await setUpComputer(page, name);
    await leaveKey(page);
    const card = computerCard(page, name);
    await linkCompany(page, { computer: name, company: 'RCREF', tally: books });
    const linked = rowOf(tableOrCards(page, ROW_TABLE), books);
    await expect(linked).toBeVisible();

    // The way out, Escape and the corner button wait for the answer: nothing says it was called off.
    const question = page.getByRole('alertdialog');
    await pickMore(page, `More for ${books}, read into RCREF`, 'Stop reading it');
    const answer = reads.hold();
    await question.getByRole('button', { name: 'Stop reading it' }).click();
    await page.keyboard.press('Escape');
    await expect(question).toBeVisible();
    answer();
    await expect(question).toHaveCount(0);
    await expect(linked).toHaveCount(0);

    // Two keys, and the question names both as the card does.
    const makeKey = async (at: Page) => {
      await pickMore(at, `More for ${name}`, 'Make a new key');
      await (await hydrated(at.getByRole('button', { name: 'Make a new key' }))).click();
      await expect(at.getByLabel('Key', { exact: true })).toBeVisible();
      await leaveKey(at);
    };
    /** The last characters of the key that is read there now, and of the new one beside it. */
    const hints = async (of: Locator) => {
      const line = (await of.getByText(/ey ends with/).textContent()) ?? '';
      return /ends with (\S+?)\.?(?:\s|$)/.exec(line)?.[1] ?? '';
    };
    const old = await hints(card);
    await makeKey(page);
    const fresh = await hints(card);
    expect(fresh).not.toBe(old);

    // A colleague turns the old key off, and makes another, on a page of their own.
    const colleague = await context.newPage();
    await colleague.goto(TALLY);
    const theirs = computerCard(colleague, name);
    const theirQuestion = colleague.getByRole('alertdialog');
    await pickMore(colleague, `More for ${name}`, 'Turn old key off');
    await theirQuestion.getByRole('button', { name: 'Turn old key off' }).click();
    await expect(theirs.getByText(/^New key ends with/)).toHaveCount(0);
    await makeKey(colleague);
    const third = await hints(theirs);

    // This page still shows the first two. The key it would turn off now is the one it says stays.
    await pickMore(page, `More for ${name}`, 'Turn old key off');
    await expect(question).toContainText(old);
    await expect(question).toContainText(fresh);
    await question.getByRole('button', { name: 'Turn old key off' }).click();
    await expect(question).toContainText('Someone else changed this');
    // The card behind has been read again, so the next try is about the keys as they are.
    await expect(card.getByText(new RegExp(`^New key ends with ${third}`))).toBeVisible();
    await question.getByRole('button', { name: 'Keep both keys' }).click();

    // A computer stopped meanwhile is refused from here, and the page then shows it stopped.
    await stopComputer(colleague, name);
    await pickMore(page, `More for ${name}`, 'Stop this computer');
    await question.getByRole('button', { name: 'Stop this computer' }).click();
    await expect(card).toHaveCount(0);
  });

  test('the details of the connections show the Tally section', async ({ page }) => {
    await page.goto('/admin/integrations/details');
    await expect(page.getByRole('heading', { name: 'Tally', level: 2 })).toBeVisible();
    await expectNoAxeViolations(page);
  });
});

test.describe('a held Tally check as an Executive', () => {
  test.use(signedInAs('executive'));

  test('is confirmed only once its records were opened, and asks first', async ({ page }) => {
    const company = J.tallyCompany[projectName()];
    await page.goto('/tally-checks');
    await expect(page.getByRole('heading', { name: 'Tally checks', level: 1 })).toBeVisible();
    const grid = dataGrid(page, 'Daily Tally checks waiting for you');
    const row = rowOf(grid, company);
    const confirm = row.getByRole('button', { name: `Confirm the check of ${company}` });
    await expect(confirm).toBeDisabled();
    await expectNoAxeViolations(page);

    await (
      await hydrated(
        row.getByRole('button', {
          name: `See records the check of ${company} would mark removed`,
        }),
      )
    ).click();
    await expect(
      dataGrid(page, `${String(J.records)} records the check would mark removed`).getByText(
        'JRN/CHECK/1',
      ),
    ).toBeVisible();
    await expect(confirm).toBeEnabled();

    // It asks, saying what it does; Cancel changes nothing and gives the button back its focus.
    await confirm.click();
    const dialog = page.getByRole('dialog', { name: `Confirm the check of ${company}` });
    await expect(
      dialog.getByText(
        `${String(J.records)} records will be marked removed. None of them pays an order, so no payment changes.`,
      ),
    ).toBeVisible();
    await expectNoAxeViolations(page);
    await snap(page, 'tally-check-confirm', { element: dialog });
    await dialog.getByRole('button', { name: 'Cancel' }).click();
    await expect(dialog).toHaveCount(0);
    await expect(confirm).toBeFocused();

    // What changed since the records were opened is counted: here a record read from Tally again and
    // a payment linked by hand, in the office's answer as Confirm is pressed.
    await page.route('**/tally-checks', async (route) => {
      if (route.request().method() !== 'POST') return route.continue();
      const response = await route.fetch();
      const answer = (await response.text())
        .replace(`"recordsMarked":${String(J.records)}`, `"recordsMarked":${String(J.records - 1)}`)
        .replace('"paymentsUndone":0', '"paymentsUndone":1');
      return route.fulfill({ response, body: answer });
    });
    await confirm.click();
    await expect(
      dialog.getByText(
        `${String(J.records - 1)} records will be marked removed. 1 payment made by them will be taken off its order.`,
      ),
    ).toBeVisible();
    await page.unroute('**/tally-checks');
    await dialog.getByRole('button', { name: 'Cancel' }).click();
    await expect(dialog).toHaveCount(0);

    // Pressed twice, it is confirmed once; the check leaves the list, which keeps the focus.
    await confirm.click();
    await dialog.getByRole('button', { name: 'Mark as removed' }).dblclick();
    await expect(
      page.getByText(`Confirmed. ${String(J.records)} records are marked removed.`),
    ).toBeVisible();
    await expect(dialog).toHaveCount(0);
    await expect(rowOf(grid, company)).toHaveCount(0);
    await expect(
      page.getByRole('group', { name: 'Daily Tally checks waiting for you' }),
    ).toBeFocused();
    await expectNoAxeViolations(page);
  });
});

test.describe('Tally checks as Accounts', () => {
  test.use(signedInAs('accounts'));

  test('lists the checks waiting, none here', async ({ page }) => {
    await page.goto('/tally-checks');
    await expect(page.getByRole('heading', { name: 'Tally checks', level: 1 })).toBeVisible();
    await expect(page.getByText('No check is waiting.')).toBeVisible();
    await expectNoAxeViolations(page);
    await snap(page, 'tally-checks-empty');
  });

  test("cannot open the office computers, an Executive's screens", async ({ page }) => {
    for (const address of [TALLY, `${TALLY}/new`, `${TALLY}/versions`]) {
      await page.goto(address);
      await expect(
        page.getByRole('heading', { name: /^We couldn[’']t find this screen$/ }),
      ).toBeVisible();
    }
  });
});
