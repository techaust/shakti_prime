import type { Page, Route } from '@playwright/test';
import {
  accountButton,
  expect,
  expectNoAxeViolations,
  hydrated,
  projectName,
  signedInAs,
  signedOut,
  snap,
  test,
} from './support/fixtures';
import { signInThroughScreens } from './support/sign-in';
import { seededUsers } from './support/users';

// A person of this project's own (from the seed), so switching their theme never changes what
// another journey running at the same time sees. The sign-in also passes the code screen.
test.use(signedOut);

/** The colour of a control's outline on the page as it is shown now. */
const outline = (page: Page) =>
  page
    .locator('html')
    .evaluate((html) => getComputedStyle(html).getPropertyValue('--border-strong').trim());

test('the profile switches the theme and the higher contrast, and keeps them', async ({ page }) => {
  const person = seededUsers().profileUsers[projectName()];
  await signInThroughScreens(page, person.email, person.secret);
  await page.goto('/settings/profile');
  await expect(page.getByRole('heading', { name: 'Your profile', level: 1 })).toBeVisible();
  const html = page.locator('html');
  // The choices are radios inside their labels, drawn as one segmented control.
  const choose = async (name: string) => {
    await page
      .locator('label')
      .filter({ hasText: new RegExp(`^${name}$`) })
      .click();
    await expect(page.getByRole('radio', { name })).toBeChecked();
  };

  const contrast = page.getByRole('switch', { name: 'Stronger contrast' });
  // A save waits for the server, which a busy machine may take a while to answer.
  const saved = async () => {
    await expect(contrast).toHaveAttribute('aria-busy', 'false', { timeout: 30_000 });
  };
  // A retry after a failed attempt starts from the defaults again.
  if ((await contrast.getAttribute('aria-checked')) === 'true') {
    await contrast.click();
    await saved();
  }
  await choose('As the device');
  await expectNoAxeViolations(page);
  // "Where you are signed in" lists this run's own sign-in: its times are `time` elements, which
  // snap() masks, and its network address changes from run to run.
  const signIns = page.getByRole('region', { name: 'Where you are signed in' });
  await snap(page, 'profile', { mask: [signIns.getByText(/^Network address /)] });

  await choose('Dark');
  await expect(html).toHaveAttribute('data-theme', /dark/);
  await choose('Light');
  await expect(html).toHaveAttribute('data-theme', /light/);

  await contrast.click();
  await expect(contrast).toHaveAttribute('aria-checked', 'true');
  // Saved on the profile once the switch is no longer busy.
  await saved();
  await page.reload();
  await expect(contrast).toHaveAttribute('aria-checked', 'true');
  await expectNoAxeViolations(page);

  // The person's menu draws its items afresh at each opening: it shows the choice made in it before.
  const account = await accountButton(page);
  await account.click();
  await page.getByRole('menuitemradio', { name: 'Dark' }).click();
  await expect(html).toHaveAttribute('data-theme', /dark/);
  await page.keyboard.press('Escape');
  await expect(page.getByRole('menu')).toHaveCount(0);
  await account.click();
  await expect(page.getByRole('menuitemradio', { name: 'Dark' })).toBeChecked();
  // A sign-out that gets no answer keeps the page, and the theme with it.
  const lose = (route: Route) =>
    route.request().method() === 'POST' ? route.abort() : route.fallback();
  await page.route('**/settings/profile', lose);
  await page.getByRole('menuitem', { name: 'Sign out' }).click();
  await expect(
    page.getByRole('listitem').filter({ hasText: 'The answer did not arrive' }),
  ).toBeVisible();
  await expect(html).toHaveAttribute('data-theme', /dark/);
  await page.unroute('**/settings/profile', lose);
  await account.click();
  await expect(page.getByRole('menuitemradio', { name: 'Dark' })).toBeChecked();
  await page.keyboard.press('Escape');
  await expect(page.getByRole('menu')).toHaveCount(0);
  // On a phone the menu opened from the sheet, which closes with one more press.
  if (projectName() === 'phone') await page.keyboard.press('Escape');

  // Back to the defaults, so the next run starts from the same screen.
  await contrast.click();
  await expect(contrast).toHaveAttribute('aria-checked', 'false');
  await saved();
  // The screen changes at once and the save follows: a reload before the answer would lose it.
  const kept = page.waitForResponse((answer) => answer.request().method() === 'POST');
  await choose('As the device');
  await kept;

  // Off is a choice too, and it wins over a device set to more contrast.
  const standard = await outline(page);
  await page.emulateMedia({ contrast: 'more' });
  await page.reload();
  await expect(contrast).toHaveAttribute('aria-checked', 'false');
  expect(await outline(page)).toBe(standard);
});

test('a device set to more contrast gets it until a contrast is chosen', async ({ page }) => {
  await page.goto('/sign-in');
  const standard = await outline(page);
  await page.emulateMedia({ contrast: 'more' });
  const stronger = await outline(page);
  expect(stronger).not.toBe(standard);
  // The same outline as the choice itself gives, in this project's own theme.
  await page.emulateMedia({ contrast: 'no-preference' });
  await page.locator('html').evaluate((html) => {
    html.dataset.contrast = 'high';
  });
  expect(await outline(page)).toBe(stronger);
});

test.describe('the switch before a contrast is chosen', () => {
  // Nobody chooses a contrast for this person, so the switch shows what the device asks for.
  test.use(signedInAs('hrAdmin'));

  test('shows what the device asks for, and changes with it', async ({ page }) => {
    await page.emulateMedia({ contrast: 'more' });
    await page.goto('/settings/profile');
    const contrast = await hydrated(page.getByRole('switch', { name: 'Stronger contrast' }));
    await expect(contrast).toHaveAttribute('aria-checked', 'true');
    await page.emulateMedia({ contrast: 'no-preference' });
    await expect(contrast).toHaveAttribute('aria-checked', 'false');
    // Showing it saved nothing: the page still follows the device.
    await expect(page.locator('html')).not.toHaveAttribute('data-contrast');
  });
});
