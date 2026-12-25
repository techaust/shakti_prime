import { TRANSCRIPT_LEADS } from './copilot-fixtures';
import {
  expect,
  expectNoAxeViolations,
  hydrated,
  projectName,
  signedInAs,
  test,
} from './support/fixtures';
import { leadHeading, searchFor } from './support/lead-work';
import { historyOf } from './support/customers';

// A call whose recording has no transcript (docs/runs/phase7/fu-voice-fallbacks.md, point 4): the
// customer's page says why on the call, and the person who reads the call asks for it again. The
// failure is the seed's (`e2e/setup/copilot.ts`); asking again runs the real command.

test.describe('a failed call transcript, as the Lead Converter', () => {
  test.use(signedInAs('converter'));
  // The journey asks again once for its seeded call, so a retry can only fail.
  test.describe.configure({ retries: 0 });

  test('says why on the call, and Try again asks for it again', async ({ page }) => {
    await page.goto('/calling');
    const name = TRANSCRIPT_LEADS[projectName()];
    await (await searchFor(page, name)).click();
    await expect(leadHeading(page, name)).toBeVisible();
    const customer = page.getByRole('link', { name: 'Everything so far' });
    await page.goto(historyOf(await customer.getAttribute('href')));

    const failed = page.getByText('No transcript yet: the speech service did not answer.');
    await expect(failed).toBeVisible();
    await expectNoAxeViolations(page);
    const again = page.getByRole('button', { name: 'Try again', exact: true });
    await (await hydrated(again)).click();
    await expect(
      page.getByText('The transcript is being made again.', { exact: false }),
    ).toBeVisible();
    await expect(failed).toHaveCount(0);
    await expect(again).toHaveCount(0);
  });
});
