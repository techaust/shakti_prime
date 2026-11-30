import { expect, expectNoAxeViolations, hydrated, signedInAs, test } from './support/fixtures';
import { snap } from './support/snap';

// TC4 the connector's versions (docs/03-roadmap-appendix/phase5.md §9.2): an Executive publishes
// a new connector version on Admin › Integrations › Tally from the four values of its release
// page, sees it listed as the latest, and is refused the same version again and an address that is
// not the release page. Releases are append-only, so each run publishes a version newer than any
// before it, made from the run's time.

const SHA256 = 'ab'.repeat(32);
const SIGNATURE = `${'Q'.repeat(86)}==`;

function newVersion(): string {
  const seconds = Math.floor(Date.now() / 1000);
  return `1.${String(Math.floor(seconds / 1_000_000))}.${String(seconds % 1_000_000)}`;
}

const releaseUrl = (version: string) =>
  `https://github.com/techaust/shakti_prime/releases/download/tally-connector-v${version}/shakti-tally-connector.exe`;

test.describe('connector versions as an Executive', () => {
  test.use(signedInAs('executive'));
  test.describe.configure({ mode: 'serial' });

  test('publishes a version, listed as the latest, and refuses it again', async ({
    page,
  }, testInfo) => {
    // One project publishes, so two browsers never race for the newest version.
    test.skip(testInfo.project.name !== 'desktop-light', 'versions are published in one project');
    await page.goto('/admin/integrations/tally');
    await expect(page.getByRole('heading', { name: 'Connector versions', level: 2 })).toBeVisible();
    const version = newVersion();
    const form = page.locator('form').filter({
      has: page.getByRole('heading', { name: 'Publish a new version' }),
    });
    await (await hydrated(form.getByLabel('Version', { exact: true }))).fill(version);
    await form.getByLabel('Download address').fill(releaseUrl(version));
    await form.getByLabel('Check code').fill(SHA256);
    await form.getByLabel('Signature').fill(SIGNATURE);
    await form.getByRole('button', { name: 'Publish version' }).click();
    await expect(page.getByText(`Version ${version} is published.`)).toBeVisible();
    const list = page.getByRole('list', { name: 'Versions published' });
    const latest = list.getByRole('listitem').first();
    await expect(latest.getByText(`Version ${version}`, { exact: true })).toBeVisible();
    await expect(latest.getByText('Latest', { exact: true })).toBeVisible();
    await expectNoAxeViolations(page);

    // The same version again: not newer than the one just published.
    await form.getByLabel('Version', { exact: true }).fill(version);
    await form.getByLabel('Download address').fill(releaseUrl(version));
    await form.getByLabel('Check code').fill(SHA256);
    await form.getByLabel('Signature').fill(SIGNATURE);
    await form.getByRole('button', { name: 'Publish version' }).click();
    await expect(
      page.getByText('A version as new as this one, or newer, is already published.'),
    ).toBeVisible();
  });

  test('refuses an address that is not the release page', async ({ page }, testInfo) => {
    test.skip(testInfo.project.name !== 'desktop-light', 'versions are published in one project');
    await page.goto('/admin/integrations/tally');
    const form = page.locator('form').filter({
      has: page.getByRole('heading', { name: 'Publish a new version' }),
    });
    const version = newVersion();
    await (await hydrated(form.getByLabel('Version', { exact: true }))).fill(version);
    await form
      .getByLabel('Download address')
      .fill('https://example.com/shakti-tally-connector.exe');
    await form.getByLabel('Check code').fill(SHA256);
    await form.getByLabel('Signature').fill(SIGNATURE);
    await form.getByRole('button', { name: 'Publish version' }).click();
    await expect(form.getByRole('alert')).toBeVisible();
    await expect(page.getByText(`Version ${version} is published.`)).toHaveCount(0);
  });

  test('shows the form to publish a version in every layout', async ({ page }) => {
    await page.goto('/admin/integrations/tally');
    const form = page.locator('form').filter({
      has: page.getByRole('heading', { name: 'Publish a new version' }),
    });
    const publish = form.getByRole('button', { name: 'Publish version' });
    await expect(publish).toBeVisible();
    // The versions list above the form loads after the page: until it shows (or says none is
    // published) its loading block holds a different height, so the boxes below would still move.
    await expect(
      page
        .getByRole('list', { name: 'Versions published' })
        .or(page.getByText('No version is published yet.', { exact: false })),
    ).toBeVisible();
    // The form's own action sits in a row under the fields, never beside one box.
    const box = await form.getByLabel('Signature').boundingBox();
    const button = await publish.boundingBox();
    expect(box).not.toBeNull();
    expect(button).not.toBeNull();
    if (box !== null && button !== null) {
      expect(button.y).toBeGreaterThanOrEqual(box.y + box.height);
    }
    await expectNoAxeViolations(page);
    await snap(page, 'tally-release-form', { element: form });
  });
});
