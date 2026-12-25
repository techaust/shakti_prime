import { expect, expectNoAxeViolations, hydrated, signedInAs, test } from './support/fixtures';
import { runLetters } from './support/run-letters';
import { savedMessagesGone, snap } from './support/snap';

// G5 Tally restored from a backup (docs/runs/phase5/g5-phase5-exit.md, question a; INCIDENTS §40):
// an Executive opens Read again from start beside a linked Tally company, reads what it does, must
// give a reason, and is told plainly when nothing was read from the company yet; Cancel closes the
// confirmation and changes nothing; every layout pictures the linked company's row and the
// confirmation with the reason's error. The connector, its company and its key are this project's
// own run, turned off at the end. Reading a company the connector has sent records for is covered
// on real Postgres in packages/domain/tests/commands/tally-read-again.test.ts.

test.describe('reading a Tally company again, as an Executive', () => {
  test.use(signedInAs('executive'));

  test('asks why, refuses a company nothing was read from, and cancels', async ({
    page,
  }, testInfo) => {
    // Every project sets up a connector and a Tally company of its own, named for it.
    await page.goto('/admin/integrations/tally');
    await expect(page.getByRole('heading', { name: 'Tally connector', level: 1 })).toBeVisible();
    const run = String(Date.now()).slice(-6);
    const project = testInfo.project.name;
    const name = `Restore check ${project} ${run}`;
    const tallyCompany = `Shakti Supreme ${runLetters(run)} ${project} restored`;
    await (await hydrated(page.getByLabel('Connector name'))).fill(name);
    await page.getByRole('button', { name: 'Set up connector' }).click();
    const shown = page.getByRole('status').filter({ hasText: `${name} is set up` });
    await shown.getByRole('button', { name: 'I have copied the key' }).click();

    const card = page.getByRole('listitem').filter({ has: page.getByRole('heading', { name }) });
    await card.getByLabel('Our company').selectOption({ label: 'Shakti Supreme' });
    await card.getByLabel('Tally company name').fill(tallyCompany);
    await card.getByRole('button', { name: 'Link', exact: true }).click();
    const linked = card.getByText(`${tallyCompany}, records go to Shakti Supreme`);
    await expect(linked).toBeVisible();
    // The company's own row inside the card's list (a `has` locator is relative to the row, so the
    // row is found by its text, not by `linked`, which starts from the card).
    const row = card
      .getByRole('listitem')
      .filter({ hasText: `${tallyCompany}, records go to Shakti Supreme` });
    await expectNoAxeViolations(page);
    await savedMessagesGone(page);
    // The company's name is this run's own; the buttons beside it are pictured.
    await snap(page, 'tally-read-again-row', { element: row, mask: [linked] });

    const open = card.getByRole('button', {
      name: `Read again from start: ${tallyCompany}, for Shakti Supreme`,
    });
    await open.click();
    const dialog = page.getByRole('dialog', { name: `Read ${tallyCompany} again from the start` });
    await expect(
      dialog.getByText('Do this only after Tally was restored from a backup.'),
    ).toBeVisible();
    await expectNoAxeViolations(page);

    // No reason: the command asks for one under its field, and nothing is read again.
    await dialog.getByRole('button', { name: 'Read from the start' }).click();
    await expect(dialog).toBeVisible();
    const reason = dialog.getByLabel('Why it is read again');
    await expect(reason).toHaveAttribute('aria-invalid', 'true');
    await expect(reason).toHaveAccessibleDescription(
      /Some details are missing or incorrect\. Please check and try again\./,
    );
    await expectNoAxeViolations(page);
    await snap(page, 'tally-read-again-dialog', {
      element: dialog,
      mask: [dialog.getByRole('heading', { name: `Read ${tallyCompany} again from the start` })],
    });

    await reason.fill('The backup of 1 December was restored');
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
    await page.getByRole('dialog').getByRole('button', { name: 'Turn off' }).click();
    await expect(page.getByText(`${name} is turned off.`)).toBeVisible();
  });
});
