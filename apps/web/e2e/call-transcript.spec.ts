import { TRANSCRIPT_LEADS } from './copilot-fixtures';
import {
  expect,
  expectNoAxeViolations,
  hydrated,
  projectName,
  signedInAs,
  test,
} from './support/fixtures';

// A call whose recording has no transcript (docs/runs/phase7/fu-voice-fallbacks.md, point 4): the
// customer's page says why on the call, and the person who reads the call asks for it again. The
// failure is the seed's (`e2e/setup/copilot.ts`); asking again runs the real command.

test.describe('a failed call transcript, as the Lead Converter', () => {
  test.use(signedInAs('converter'));
  // The journey asks again once for its seeded call, so a retry can only fail.
  test.describe.configure({ retries: 0 });

  test('says why on the call, and Try again asks for it again', async ({ page }) => {
    await page.goto('/calling');
    const search = await hydrated(page.getByRole('searchbox', { name: /Find a lead/ }));
    const name = TRANSCRIPT_LEADS[projectName()];
    await search.fill(name);
    await search.press('Enter');
    await page
      .getByRole('list', { name: 'Leads found' })
      .getByRole('button', { name: new RegExp(name) })
      .click();
    await expect(page.getByRole('heading', { name, level: 2 })).toBeVisible();
    const customer = page.getByRole('link', { name: 'Open customer' });
    await expect(customer).toBeVisible();
    await page.goto((await customer.getAttribute('href')) ?? '/customers');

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
