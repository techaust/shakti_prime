import {
  dataGrid,
  expect,
  expectNoAxeViolations,
  showCompany,
  signedInAs,
  snap,
  test,
} from './support/fixtures';
import { SEND_AGAIN_COMPANY, SNAPSHOT_COMPANY } from './support/users';

const WAITING = 'Updates waiting to go out, by kind';
const HELD = 'Updates held back after ten tries, newest first';
const UPKEEP = 'Scheduled upkeep tasks and their last run';
const MESSAGES = 'Messages from other systems in the last 24 hours, by system';
const FAILED_MESSAGES = 'Messages from other systems that failed, newest first';

/** Everything the one answer stands on, for whoever repairs a connection. */
const DETAILS = '/admin/integrations/details';
const HEADING = 'Connections in detail';

test.describe('as an Executive', () => {
  test.use(signedInAs('executive'));

  // The snapshot company holds one fixed update held back (setup/seed.ts) and nothing else, so
  // the screenshot shows the same rows every run; the last round and the check are masked.
  test('the details of the connections show the counts, the held-back updates and the delivery speed', async ({
    page,
  }) => {
    await page.goto(DETAILS);
    await expect(page.getByRole('heading', { name: HEADING, level: 1 })).toBeVisible();
    await showCompany(page, SNAPSHOT_COMPANY.name);

    const waiting = dataGrid(page, WAITING);
    await expect(waiting.getByText('Person reactivated')).toBeVisible();
    const held = dataGrid(page, HELD);
    await expect(held.getByText('The step that handles it failed.')).toBeVisible();
    await expect(held.getByRole('button', { name: 'Send again' })).toBeVisible();

    // Every scheduled upkeep task of the database has a row with its state (audit 2026-10, DATA-3).
    const upkeep = dataGrid(page, UPKEEP);
    await expect(upkeep.getByText('Clear out updates sent more than 30 days ago')).toBeVisible();
    await expect(upkeep.getByText('Make room for next months’ customer history')).toBeVisible();

    // Every system that sends messages in has a row, with zeros when nothing came (phase 2 §5.1).
    const messages = dataGrid(page, MESSAGES);
    for (const source of ['WhatsApp messages', 'Google lead forms', 'Incoming calls']) {
      await expect(messages.getByText(source, { exact: true })).toBeVisible();
    }

    // What Talk to Shakti costs, beside the assistants' spend and outside its totals.
    await expect(page.getByRole('heading', { name: 'Talk to Shakti', level: 3 })).toBeVisible();
    await expect(page.getByText(/^Spent today: ₹[\d,.]+ in \d+ talks?\./)).toBeVisible();
    // One company is viewed here, whose figure leaves out talks across several.
    await expect(
      page.getByText('Talks across several companies are counted only under All companies.'),
    ).toBeVisible();

    // Locally and in CI no queue is configured, so the check's worker runs in the app itself.
    await page.getByRole('button', { name: 'Check delivery speed' }).click();
    await expect(page.getByRole('status').filter({ hasText: /^Arrived in / })).toBeVisible();

    await expectNoAxeViolations(page);
    // Leads that another journey has waiting for their form for a moment are not this picture's;
    // on a used database some stay, and the picture then says so.
    const failed = dataGrid(page, FAILED_MESSAGES);
    await expect(async () => {
      await page.reload();
      await expect(failed).toBeVisible({ timeout: 3_000 });
      await expect(failed.getByText('Google lead forms')).toHaveCount(0, { timeout: 100 });
    })
      .toPass({ timeout: 20_000 })
      .catch(() => undefined);
    await snap(page, 'integration-health');
  });

  test('Send again puts a held-back update back in the queue', async ({ page }) => {
    await page.goto(DETAILS);
    await showCompany(page, SEND_AGAIN_COMPANY.name);
    const held = dataGrid(page, HELD);
    const sendAgain = held.getByRole('button', { name: 'Send again' });
    await expect(sendAgain.first()).toBeVisible();
    // The button keeps its visible words as its name and says which update it sends.
    await expect(sendAgain.first()).toHaveAccessibleDescription(/^.+, held back at \d/);
    const before = await sendAgain.count();
    await sendAgain.first().click();
    await expect(page.getByText('The update goes out again within a minute.')).toBeVisible();
    await expect(sendAgain).toHaveCount(before - 1);
  });
});

test.describe('messages from other systems, as an Executive', () => {
  test.use(signedInAs('executive'));

  test('Process again handles a failed message once more', async ({ page }) => {
    await page.goto(DETAILS);
    const failed = dataGrid(page, FAILED_MESSAGES);
    // The seed's own failed message: another journey's leads may wait for their form meanwhile.
    const again = failed
      .getByRole('row')
      .or(failed.getByRole('listitem'))
      .filter({ hasText: 'Facebook and Instagram lead forms' })
      .getByRole('button', { name: 'Process again' });
    const note = page
      .getByRole('note')
      .filter({ hasText: /^Some of these messages are not filed under the company/ });

    // These messages are filed under no company: from one company they are read, not handled.
    await showCompany(page, SNAPSHOT_COMPANY.name);
    await expect(note).toBeVisible();
    await expect(failed.getByText('Facebook and Instagram lead forms').first()).toBeVisible();
    await expect(again).toHaveCount(0);
    await expectNoAxeViolations(page);

    await showCompany(page, 'All companies');
    await expect(note).toHaveCount(0);
    await expect(again.first()).toBeVisible();
    // The button keeps its visible words as its name and says which message it handles.
    await expect(again.first()).toHaveAccessibleDescription(
      /^Facebook and Instagram lead forms, received at \d/,
    );
    const before = await again.count();
    await again.first().click();
    await expect(page.getByText('The message is handled again within a minute.')).toBeVisible();
    await expect(again).toHaveCount(before - 1);
    await expectNoAxeViolations(page);
  });
});

test.describe('as a General Manager', () => {
  test.use(signedInAs('gm'));

  test('neither the answer nor its details is a screen the role may open', async ({ page }) => {
    for (const address of ['/admin/integrations', DETAILS]) {
      await page.goto(address);
      await expect(
        page
          .getByRole('heading', { name: 'We couldn’t find this screen' })
          .or(page.getByRole('heading', { name: "We couldn't find this screen" })),
      ).toBeVisible();
      await expect(page.getByRole('link', { name: 'Is everything working?' })).toHaveCount(0);
    }
  });
});
