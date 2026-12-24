import {
  expect,
  expectNoAxeViolations,
  rowOf,
  signedInAs,
  tableOrCards,
  test,
} from './support/fixtures';
import { runLetters } from './support/run-letters';
import { pickMore } from './support/more';
import { savedMessagesGone, snap } from './support/snap';
import { leaveKey, linkCompany, setUpComputer, stopComputer } from './support/tally-computers';

// G5 Tally restored from a backup (docs/runs/phase5/g5-phase5-exit.md, question a; INCIDENTS §40):
// an Executive opens Read again from the start under a linked Tally company's More, reads what it does, must
// give a reason, and is told plainly when nothing was read from the company yet; Cancel closes the
// confirmation and changes nothing; every layout pictures the linked company's row and the
// confirmation with the reason's error. The computer, its company and its key are this project's
// own run, stopped at the end. Reading a company the computer has sent records for is covered
// on real Postgres in packages/domain/tests/commands/tally-read-again.test.ts.

test.describe('reading a Tally company again, as an Executive', () => {
  test.use(signedInAs('executive'));

  test('asks why, refuses a company nothing was read from, and cancels', async ({
    page,
  }, testInfo) => {
    // Every project sets up a computer and a Tally company of its own, named for it.
    const run = String(Date.now()).slice(-6);
    const project = testInfo.project.name;
    const name = `Restore check ${project} ${run}`;
    const tallyCompany = `Shakti Supreme ${runLetters(run)} ${project} restored`;
    await setUpComputer(page, name);
    await leaveKey(page);
    await linkCompany(page, { computer: name, company: 'Shakti Supreme', tally: tallyCompany });
    const row = rowOf(tableOrCards(page, 'Companies it reads'), tallyCompany);
    await expect(row).toBeVisible();
    await expectNoAxeViolations(page);
    await savedMessagesGone(page);
    // The names are this run's own; the row's place for its state and its More are pictured.
    await snap(page, 'tally-read-again-row', {
      element: row,
      mask: [row.getByText(tallyCompany), row.getByText(name)],
    });

    const more = `More for ${tallyCompany}, read into Shakti Supreme`;
    await pickMore(page, more, 'Read again from the start');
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
    await expect(page.getByRole('button', { name: more })).toBeFocused();

    await stopComputer(page, name);
  });
});
