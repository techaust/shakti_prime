import type { Locator, Page } from '@playwright/test';
import { expect, expectNoAxeViolations, hydrated, signedInAs, test } from './support/fixtures';
import { screenReads } from './support/reads';
import { runLetters } from './support/run-letters';
import { snap } from './support/snap';

// TC2 Tally ingest (docs/03-roadmap-appendix/phase5.md §6.3): an Executive sets up a Tally
// connector on Admin › Integrations › Tally (its number and key shown once), links a Tally
// company, makes a new key and turns the old one off, unlinks the company and turns the connector
// off; every layout pictures the key shown once and the connector's card; Accounts open Tally
// checks, where no check waits; Integration health lists the Tally section. Each connector is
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

test.describe('Tally checks as Accounts', () => {
  test.use(signedInAs('accounts'));

  test('lists the checks waiting, none here', async ({ page }) => {
    await page.goto('/tally-checks');
    await expect(page.getByRole('heading', { name: 'Tally checks', level: 1 })).toBeVisible();
    await expect(page.getByText('No check is waiting.')).toBeVisible();
    await expectNoAxeViolations(page);
    await snap(page, 'tally-checks-empty');
  });

  test("cannot open the connectors, an Executive's screen", async ({ page }) => {
    await page.goto('/admin/integrations/tally');
    await expect(page.getByRole('heading', { name: 'Tally connector', level: 1 })).toHaveCount(0);
  });
});
