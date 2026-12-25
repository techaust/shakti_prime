import type { Page } from '@playwright/test';
import { expect, expectNoAxeViolations, hydrated, signedInAs, test } from './support/fixtures';
import { snap } from './support/snap';
import { pickMore } from './support/more';

// TC4 the connector's versions (docs/03-roadmap-appendix/phase5.md §9.2): an Executive adds a
// new version of the program that reads Tally, on a page of its own, from the four values of its release
// page, sees it listed as the latest, and is refused the same version again and an address that is
// not the release page. Releases are append-only, so each run adds a version newer than any
// before it, made from the run's time.

const SHA256 = 'ab'.repeat(32);
const SIGNATURE = `${'Q'.repeat(86)}==`;

function newVersion(): string {
  const seconds = Math.floor(Date.now() / 1000);
  return `1.${String(Math.floor(seconds / 1_000_000))}.${String(seconds % 1_000_000)}`;
}

const releaseUrl = (version: string) =>
  `https://github.com/techaust/shakti_prime/releases/download/tally-connector-v${version}/shakti-tally-connector.exe`;

test.describe('versions of the Tally program, as an Executive', () => {
  test.use(signedInAs('executive'));
  test.describe.configure({ mode: 'serial' });

  /** Types the four values of a version. */
  async function fill(page: Page, version: string, url: string): Promise<void> {
    await (await hydrated(page.getByLabel('Version', { exact: true }))).fill(version);
    await page.getByLabel('Download address').fill(url);
    await page.getByLabel('Check code').fill(SHA256);
    await page.getByLabel('Signature').fill(SIGNATURE);
  }

  test('adds a version, listed as the latest, and refuses it again', async ({ page }, testInfo) => {
    // One project adds, so two browsers never race for the newest version.
    test.skip(testInfo.project.name !== 'desktop-light', 'versions are added in one project');
    await page.goto('/admin/integrations/tally');
    await pickMore(page, 'More for Tally', 'Add a new version');
    await expect(page.getByRole('heading', { name: 'Add a version', level: 1 })).toBeVisible();
    const version = newVersion();
    await fill(page, version, releaseUrl(version));
    await expect(page.getByText('4 changes not saved').first()).toBeVisible();
    await page.getByRole('button', { name: 'Add this version' }).click();
    await expect(page.getByText(`Version ${version} is added.`)).toBeVisible();
    // Added, the boxes are empty and nothing is unsaved.
    await expect(page.getByLabel('Version', { exact: true })).toHaveValue('');
    const list = page.getByRole('list', { name: 'Versions added' });
    const latest = list.getByRole('listitem').first();
    await expect(latest.getByText(`Version ${version}`, { exact: true })).toBeVisible();
    await expect(latest.getByText('Latest', { exact: true })).toBeVisible();
    await expectNoAxeViolations(page);

    // The same version again: not newer than the one just added.
    await fill(page, version, releaseUrl(version));
    await page.getByRole('button', { name: 'Add this version' }).click();
    await expect(
      page.getByText('A version as new as this one, or newer, is already published.'),
    ).toBeVisible();
    // Refused, what was typed stays, and Cancel asks before it is lost.
    await expect(page.getByLabel('Version', { exact: true })).toHaveValue(version);
    await page.getByRole('button', { name: 'Cancel' }).click();
    await page.getByRole('dialog').getByRole('button', { name: 'Leave', exact: true }).click();
    await expect(page.getByRole('heading', { name: 'Tally', level: 1 })).toBeVisible();
  });

  test('refuses an address that is not the release page', async ({ page }, testInfo) => {
    test.skip(testInfo.project.name !== 'desktop-light', 'versions are added in one project');
    await page.goto('/admin/integrations/tally/versions');
    const version = newVersion();
    await fill(page, version, 'https://example.com/shakti-tally-connector.exe');
    await page.getByRole('button', { name: 'Add this version' }).click();
    await expect(page.getByLabel('Download address')).toHaveAttribute('aria-invalid', 'true');
    await expect(page.getByText(`Version ${version} is added.`)).toHaveCount(0);
  });

  test('shows the form to add a version in every layout', async ({ page }) => {
    await page.goto('/admin/integrations/tally/versions');
    const form = page.locator('form').filter({ has: page.getByLabel('Signature') });
    await hydrated(page.getByLabel('Signature'));
    await expect(page.getByRole('button', { name: 'Add this version' })).toBeVisible();
    await expectNoAxeViolations(page);
    await snap(page, 'tally-release-form', { element: form });
  });
});
