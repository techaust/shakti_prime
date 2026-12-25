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
// and the computer's card; Accounts open the daily check, where none waits; an Executive opens a held
// check, sees its records and marks them removed from there, which asks first; the connections'
// details list the Tally section. Each computer is this journey's own run.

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

test.describe('a daily check as an Executive', () => {
  test.use(signedInAs('executive'));

  test('is marked removed only from the page of its records, and asks first', async ({ page }) => {
    const company = J.tallyCompany[projectName()];
    await page.goto(`/tally-checks?company=${String(J.entityId)}`);
    await expect(page.getByRole('heading', { name: 'Tally work', level: 1 })).toBeVisible();
    const waiting = dataGrid(page, 'Daily checks waiting for you');
    const row = rowOf(waiting, company);
    await expect(row).toContainText(
      `${String(J.records)} of ${String(J.records)} records are gone`,
    );
    // The list only leads to the records: nothing on it marks them.
    await expect(page.getByRole('button', { name: /as removed/ })).toHaveCount(0);
    await expectNoAxeViolations(page);

    await row.getByRole('link', { name: `See the records of ${company}` }).click();
    await expect(
      page.getByRole('heading', {
        name: `${String(J.records)} records are gone from Tally`,
        level: 1,
      }),
    ).toBeVisible();
    await expect(page.getByText('Look for these records in Tally first')).toBeVisible();
    await expect(rowOf(dataGrid(page, 'Records that are gone'), 'JRN/CHECK/1')).toContainText(
      'No order was matched',
    );
    await expectNoAxeViolations(page);
    await snap(page, 'tally-daily-check');

    // It asks, saying what it does; Not now changes nothing and gives the button back its focus.
    const remove = page.getByRole('button', { name: `Mark ${String(J.records)} as removed` });
    await (await hydrated(remove)).click();
    const question = page.getByRole('alertdialog', {
      name: `Mark the records of ${company} as removed?`,
    });
    await expect(question).toContainText(
      `${String(J.records)} records will be marked removed. None of them pays an order, so no payment changes.`,
    );
    await expectNoAxeViolations(page);
    await snap(page, 'tally-check-confirm', { element: question });
    await question.getByRole('button', { name: 'Not now' }).click();
    await expect(question).toHaveCount(0);
    await expect(remove).toBeFocused();

    // From a page whose records were matched to other orders since, or that showed another number of
    // them, the office marks nothing and says what changed. The press is sent here as such a page
    // sends it.
    for (const { sent, instead, says } of [
      {
        sent: /"mark":"[\w-]{43}"/,
        instead: `"mark":"${'x'.repeat(43)}"`,
        says: 'These records are matched to other orders than this page shows. Nothing was marked.',
      },
      {
        sent: `"recordsMarked":${String(J.records)}`,
        instead: `"recordsMarked":${String(J.records + 1)}`,
        says: `It would now mark ${String(J.records)} records as removed. No payment would change. Nothing was marked.`,
      },
    ]) {
      await page.route('**/tally-checks/**', async (route) => {
        const body = route.request().postData();
        if (route.request().method() !== 'POST' || body === null) return route.continue();
        expect(body.replace(sent, instead)).not.toBe(body);
        return route.continue({ postData: body.replace(sent, instead) });
      });
      await remove.click();
      await question.getByRole('button', { name: 'Mark as removed' }).click();
      const changed = page.getByRole('alertdialog', {
        name: 'Something changed while this was open',
      });
      await expect(changed).toContainText(says);
      await page.unroute('**/tally-checks/**');
      await expectNoAxeViolations(page);
      await changed.getByRole('button', { name: 'See it now' }).click();
      await expect(changed).toHaveCount(0);
      await expect(remove).toBeVisible();
    }

    // Pressed twice, it is done once, and leads back to the checks, which no longer hold it.
    await remove.click();
    await question.getByRole('button', { name: 'Mark as removed' }).dblclick();
    await expect(page.getByText(`${String(J.records)} records are marked removed.`)).toBeVisible();
    await expect(page).toHaveURL(/\/tally-checks\?/);
    await expect(page.getByRole('group', { name: 'Daily checks waiting for you' })).toBeVisible();
    await expect(rowOf(waiting, company)).toHaveCount(0);
    await expectNoAxeViolations(page);
  });
});

test.describe('the daily check as Accounts', () => {
  test.use(signedInAs('accounts'));

  test('says that no check waits, none here', async ({ page }) => {
    await page.goto('/tally-checks');
    await expect(page.getByRole('heading', { name: 'Tally work', level: 1 })).toBeVisible();
    await expect(page.getByText('No daily check waits')).toBeVisible();
    await expectNoAxeViolations(page);
    await snap(page, 'tally-checks-empty', {
      // What the other journeys match moves the counts, and one figure more moves the tabs.
      mask: [
        page.getByRole('navigation', { name: 'Parts of Tally work' }),
        page.getByText(/^Read from Tally|^Nothing has been read/),
      ],
    });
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
