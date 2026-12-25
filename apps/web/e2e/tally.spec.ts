import type { Locator, Page } from '@playwright/test';
import {
  dataGrid,
  expect,
  expectNoAxeViolations,
  hydrated,
  projectName,
  rowOf,
  signedInAs,
  test,
} from './support/fixtures';
import { screenReads } from './support/reads';
import { runLetters } from './support/run-letters';
import { snap } from './support/snap';
import { TALLY_CHECK_JOURNEY as J } from './support/tally-checks';

// TC2 Tally ingest (docs/03-roadmap-appendix/phase5.md §6.3): an Executive sets up a Tally
// connector on Admin › Integrations › Tally (its number and key shown once), links a Tally
// company, makes a new key and turns the old one off, unlinks the company and turns the connector
// off; every layout pictures the key shown once and the connector's card; Accounts open the daily
// check, where none waits; an Executive opens a held check, sees its records and marks them removed
// from there, which asks first; Integration health lists the Tally section. Each connector is
// this journey's own run.

test.describe('the Tally connector as an Executive', () => {
  test.use(signedInAs('executive'));
  test.describe.configure({ mode: 'serial' });

  test('sets up a connector, links a company, rotates its key and turns it off', async ({
    page,
  }, testInfo) => {
    // One project changes the connectors, so two browsers never edit them at once.
    test.skip(
      testInfo.project.name !== 'desktop-light',
      'the connectors are edited in one project',
    );
    await page.goto('/admin/integrations/tally');
    await expect(page.getByRole('heading', { name: 'Tally connector', level: 1 })).toBeVisible();
    const run = String(Date.now()).slice(-6);
    const name = `Office computer ${run}`;
    // The run in letters: its digits beside the year's could make an Aadhaar number, stored masked.
    const tallyCompany = `RCREF ${runLetters(run)} 2026-27`;
    await (await hydrated(page.getByLabel('Connector name'))).fill(name);
    await page.getByRole('button', { name: 'Set up connector' }).click();
    const shown = page.getByRole('status').filter({ hasText: `${name} is set up` });
    await expect(shown).toBeVisible();
    await expect(shown.getByText('This key is shown only once')).toBeVisible();
    await expectNoAxeViolations(page);
    await shown.getByRole('button', { name: 'I have copied the key' }).click();
    await expect(shown).toHaveCount(0);

    const card = page.getByRole('listitem').filter({ has: page.getByRole('heading', { name }) });
    await expect(card.getByText('Has not checked in yet')).toBeVisible();
    await card.getByLabel('Our company').selectOption({ label: 'RCREF' });
    await card.getByLabel('Tally company name').fill(tallyCompany);
    await card.getByRole('button', { name: 'Link', exact: true }).click();
    await expect(page.getByText('The Tally company is linked.')).toBeVisible();
    await expect(card.getByText(`${tallyCompany}, records go to RCREF`)).toBeVisible();

    await card.getByRole('button', { name: 'Make a new key' }).click();
    await expect(
      page.getByRole('status').filter({ hasText: `A new key for ${name}` }),
    ).toBeVisible();
    await expect(card.getByText(/New key ends with/)).toBeVisible();
    // What stops says so and asks first; saying no changes nothing.
    const question = page.getByRole('dialog');
    const retire = card.getByRole('button', { name: 'Turn old key off' });
    await retire.click();
    await expect(question.getByRole('heading', { name: 'Turn the old key off?' })).toBeVisible();
    await expect(question).toContainText('cannot be turned on again');
    await expectNoAxeViolations(page);
    await question.getByRole('button', { name: 'Cancel' }).click();
    await expect(question).toHaveCount(0);
    await expect(retire).toBeFocused();
    await expect(card.getByText(/New key ends with/)).toBeVisible();
    await retire.click();
    await question.getByRole('button', { name: 'Turn old key off' }).click();
    await expect(page.getByText('The old key is turned off.')).toBeVisible();
    await expect(card.getByText(/New key ends with/)).toHaveCount(0);

    await card.getByRole('button', { name: `Unlink ${tallyCompany} from RCREF` }).click();
    await expect(question).toContainText('Its records stop coming in to RCREF.');
    await question.getByRole('button', { name: 'Unlink' }).click();
    await expect(page.getByText('The Tally company is unlinked.')).toBeVisible();
    await expect(card.getByText(`${tallyCompany}, records go to RCREF`)).toHaveCount(0);
    await card.getByRole('button', { name: `Turn off ${name}` }).click();
    await expect(question).toContainText('It cannot be turned on again');
    await question.getByRole('button', { name: 'Cancel' }).click();
    await expect(card.getByText('Turned off', { exact: true })).toHaveCount(0);
    await card.getByRole('button', { name: `Turn off ${name}` }).click();
    // Two presses in a row act once, and nothing is refused.
    await question.getByRole('button', { name: 'Turn off' }).dblclick();
    await expect(page.getByText(`${name} is turned off.`)).toHaveCount(1);
    await expect(card.getByText('Turned off', { exact: true })).toBeVisible();
    await expect(card.getByRole('heading', { name })).toBeFocused();
    await expect(page.getByRole('alert').filter({ hasText: /./ })).toHaveCount(0);
  });

  test('shows a new key once, and the connector, in every layout', async ({ page }, testInfo) => {
    // Every project sets up a connector of its own, named for it, and turns it off at the end.
    await page.goto('/admin/integrations/tally');
    await expect(page.getByRole('heading', { name: 'Tally connector', level: 1 })).toBeVisible();
    const name = `Office computer ${testInfo.project.name} ${String(Date.now()).slice(-6)}`;
    await (await hydrated(page.getByLabel('Connector name'))).fill(name);
    await page.getByRole('button', { name: 'Set up connector' }).click();
    const shown = page.getByRole('status').filter({ hasText: `${name} is set up` });
    await expect(shown).toBeVisible();
    await expectNoAxeViolations(page);
    // The number and the key are marked as changing; the sentence naming the connector is masked.
    await snap(page, 'tally-connector-key', {
      element: shown,
      mask: [shown.getByText(`${name} is set up`)],
    });
    await shown.getByRole('button', { name: 'I have copied the key' }).click();
    const card = page.getByRole('listitem').filter({ has: page.getByRole('heading', { name }) });
    await expect(card.getByText('Has not checked in yet')).toBeVisible();
    await expectNoAxeViolations(page);
    await snap(page, 'tally-connector-card', {
      element: card,
      mask: [card.getByRole('heading', { name }), card.getByText(/Key ends with/)],
    });
    await card.getByRole('button', { name: `Turn off ${name}` }).click();
    await page.getByRole('dialog').getByRole('button', { name: 'Turn off' }).click();
    await expect(page.getByText(`${name} is turned off.`)).toBeVisible();
  });

  test('a question is held while it runs, and an old key is turned off only as it was shown', async ({
    page,
    context,
  }, testInfo) => {
    // Every project has a connector of its own.
    const reads = await screenReads(page);
    const run = String(Date.now()).slice(-6);
    const name = `Office computer two ${testInfo.project.name} ${run}`;
    const books = `RCREF ${runLetters(run)} ${testInfo.project.name}`;
    const setUp = async (at: Page) => {
      await at.goto('/admin/integrations/tally');
      await hydrated(at.getByLabel('Connector name'));
      // Found behind an open question too, where the page is hidden from a screen reader.
      return at
        .getByRole('listitem', { includeHidden: true })
        .filter({ has: at.getByRole('heading', { name, includeHidden: true }) });
    };
    const card = await setUp(page);
    await page.getByLabel('Connector name').fill(name);
    await page.getByRole('button', { name: 'Set up connector' }).click();
    await page.getByRole('button', { name: 'I have copied the key' }).click();
    await card.getByLabel('Our company').selectOption({ label: 'RCREF' });
    await card.getByLabel('Tally company name').fill(books);
    await card.getByRole('button', { name: 'Link', exact: true }).click();
    const linked = card.getByText(`${books}, records go to RCREF`);
    await expect(linked).toBeVisible();

    // Cancel, Escape and the corner button wait for the answer: nothing says it was called off.
    const question = page.getByRole('dialog');
    await card.getByRole('button', { name: `Unlink ${books} from RCREF` }).click();
    const answer = reads.hold();
    await question.getByRole('button', { name: 'Unlink' }).click();
    await expect(question.getByRole('button', { name: 'Cancel' })).toBeDisabled();
    await page.keyboard.press('Escape');
    await question.getByRole('button', { name: 'Close' }).click();
    await expect(question).toBeVisible();
    await expect(linked).toBeVisible();
    answer();
    await expect(question).toHaveCount(0);
    await expect(linked).toHaveCount(0);

    // Two keys, and the question names both as the card does.
    await card.getByRole('button', { name: 'Make a new key' }).click();
    await page.getByRole('button', { name: 'I have copied the key' }).click();
    const hint = async (of: Locator, words: string) => {
      const line = await of.getByText(new RegExp(`^${words} ends with`)).textContent();
      return (line ?? '').replace(`${words} ends with `, '').slice(0, 4);
    };
    const old = await hint(card, 'Key');
    const fresh = await hint(card, 'New key');

    // A colleague turns the old key off, and makes another, on a page of their own.
    const colleague = await context.newPage();
    const theirs = await setUp(colleague);
    const theirQuestion = colleague.getByRole('dialog');
    await theirs.getByRole('button', { name: 'Turn old key off' }).click();
    await theirQuestion.getByRole('button', { name: 'Turn old key off' }).click();
    await expect(theirs.getByText(/^New key ends with/)).toHaveCount(0);
    await theirs.getByRole('button', { name: 'Make a new key' }).click();
    await expect(theirs.getByText(/^New key ends with/)).toBeVisible();
    const third = await hint(theirs, 'New key');

    // This page still shows the first two. The key it would turn off now is the one it says stays.
    await card.getByRole('button', { name: 'Turn old key off' }).click();
    await expect(question).toContainText(old);
    await expect(question).toContainText(fresh);
    await question.getByRole('button', { name: 'Turn old key off' }).click();
    await expect(question.getByRole('alert')).toContainText('Someone else changed this');
    // The card behind has been read again, so the next try is about the keys as they are.
    await expect(card.getByText(`Key ends with ${fresh}`, { exact: true })).toBeVisible();
    await expect(card.getByText(new RegExp(`^New key ends with ${third}`))).toBeVisible();
    await question.getByRole('button', { name: 'Cancel' }).click();

    // A change a colleague made first is refused, and the card stops offering it.
    await theirs.getByRole('button', { name: 'Turn old key off' }).click();
    await theirQuestion.getByRole('button', { name: 'Turn old key off' }).click();
    await expect(theirs.getByText(/^New key ends with/)).toHaveCount(0);
    await card.getByRole('button', { name: 'Turn old key off' }).click();
    await question.getByRole('button', { name: 'Turn old key off' }).click();
    await expect(question.getByRole('alert')).toBeVisible();
    await expect(card.getByRole('button', { name: 'Turn old key off' })).toHaveCount(0);
    await question.getByRole('button', { name: 'Cancel' }).click();
    await expect(card.getByRole('heading', { name })).toBeFocused();

    // The same for a connector turned off meanwhile, from the button that asks nothing.
    await theirs.getByRole('button', { name: `Turn off ${name}` }).click();
    await theirQuestion.getByRole('button', { name: 'Turn off' }).click();
    await expect(theirs.getByText('Turned off', { exact: true })).toBeVisible();
    await card.getByRole('button', { name: 'Make a new key' }).click();
    await expect(card.getByText('Turned off', { exact: true })).toBeVisible();
    await expect(card.getByRole('button', { name: 'Make a new key' })).toHaveCount(0);
  });

  test('Integration health shows the Tally section', async ({ page }) => {
    await page.goto('/admin/integrations');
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

  test("cannot open the connectors, an Executive's screen", async ({ page }) => {
    await page.goto('/admin/integrations/tally');
    await expect(page.getByRole('heading', { name: 'Tally connector', level: 1 })).toHaveCount(0);
  });
});
