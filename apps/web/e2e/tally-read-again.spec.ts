import { expect, expectNoAxeViolations, hydrated, signedInAs, test } from './support/fixtures';
import { runLetters } from './support/run-letters';

// G5 Tally restored from a backup (docs/runs/phase5/g5-phase5-exit.md, question a; INCIDENTS §25):
// an Executive opens Read again from start beside a linked Tally company, reads what it does, must
// give a reason, and is told plainly when nothing was read from the company yet; Cancel closes the
// confirmation and changes nothing. The connector, its company and its key are this journey's own
// run, turned off at the end. Reading a company the connector has sent records for is covered on
// real Postgres in packages/domain/tests/commands/tally-read-again.test.ts.

test.describe('reading a Tally company again, as an Executive', () => {
  test.use(signedInAs('executive'));

  test('asks why, refuses a company nothing was read from, and cancels', async ({
    page,
  }, testInfo) => {
    test.skip(
      testInfo.project.name !== 'desktop-light',
      'the connectors are edited in one project',
    );
    await page.goto('/admin/integrations/tally');
    await expect(page.getByRole('heading', { name: 'Tally connector', level: 1 })).toBeVisible();
    const run = String(Date.now()).slice(-6);
    const name = `Restore check ${run}`;
    const tallyCompany = `Shakti Supreme ${runLetters(run)} restored`;
    await (await hydrated(page.getByLabel('Connector name'))).fill(name);
    await page.getByRole('button', { name: 'Set up connector' }).click();
    const shown = page.getByRole('status').filter({ hasText: `${name} is set up` });
    await shown.getByRole('button', { name: 'I have copied the key' }).click();

    const card = page.getByRole('listitem').filter({ has: page.getByRole('heading', { name }) });
    await card.getByLabel('Our company').selectOption({ label: 'Shakti Supreme' });
    await card.getByLabel('Tally company name').fill(tallyCompany);
    await card.getByRole('button', { name: 'Link', exact: true }).click();
    await expect(card.getByText(`${tallyCompany}, records go to Shakti Supreme`)).toBeVisible();

    const open = card.getByRole('button', {
      name: `Read ${tallyCompany} again from the start, for Shakti Supreme`,
    });
    await open.click();
    const dialog = page.getByRole('dialog', { name: `Read ${tallyCompany} again from the start` });
    await expect(
      dialog.getByText('Do this only after Tally was restored from a backup.'),
    ).toBeVisible();
    await expectNoAxeViolations(page);

    // No reason: the command asks for one, and nothing is read again.
    await dialog.getByRole('button', { name: 'Read from the start' }).click();
    await expect(dialog).toBeVisible();

    await dialog.getByLabel('Why it is read again').fill('The backup of 1 December was restored');
    await dialog.getByRole('button', { name: 'Read from the start' }).click();
    await expect(
      dialog.getByText(
        'Nothing has been read from this Tally company yet, so there is nothing to read again.',
      ),
    ).toBeVisible();

    await dialog.getByRole('button', { name: 'Cancel' }).click();
    await expect(dialog).toHaveCount(0);
    await expect(open).toBeFocused();

    await card.getByRole('button', { name: `Turn off ${name}` }).click();
    await expect(page.getByText(`${name} is turned off.`)).toBeVisible();
  });
});
