import type { Page, Route } from '@playwright/test';
import {
  accountButton,
  dataGrid,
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

/** The colour of a control's outline on the page as it is shown now. */
const outline = (page: Page) =>
  page
    .locator('html')
    .evaluate((html) => getComputedStyle(html).getPropertyValue('--border-strong').trim());

test.describe('a person’s own menu and page', () => {
  // A person of this project's own (from the seed), so switching their theme never changes what
  // another journey running at the same time sees. The sign-in also passes the code screen.
  test.use(signedOut);

  test('the person’s menu switches the theme and the stronger contrast, and keeps them', async ({
    page,
  }) => {
    const person = seededUsers().profileUsers[projectName()];
    await signInThroughScreens(page, person.email, person.secret);
    await page.goto('/settings/profile');
    await expect(
      page.getByRole('heading', { name: 'Password and devices', level: 1 }),
    ).toBeVisible();
    await expect(page.getByRole('radio')).toHaveCount(0);
    await expectNoAxeViolations(page);
    // "Where you are signed in" lists this run's own sign-in: its times are `time` elements, which
    // snap() masks, and its network address changes from run to run.
    await snap(page, 'profile', {
      mask: [dataGrid(page, 'Browsers').getByText(/^Network address /)],
    });
    const html = page.locator('html');
    const open = async () => {
      await (await accountButton(page)).click();
      return page.getByRole('menu');
    };
    const shut = async () => {
      await page.keyboard.press('Escape');
      await expect(page.getByRole('menu')).toHaveCount(0);
      // On a phone the menu opened from the sheet, which closes with one more press.
      if (projectName() === 'phone') await page.keyboard.press('Escape');
    };

    let menu = await open();
    const contrast = menu.getByRole('menuitemcheckbox', { name: /^Stronger contrast/ });
    // A retry after a failed attempt starts from the defaults again.
    if (await contrast.isChecked()) await contrast.click();
    await expect(contrast).not.toBeChecked();
    await menu.getByRole('menuitemradio', { name: 'Dark' }).click();
    await expect(html).toHaveAttribute('data-theme', /dark/);
    await menu.getByRole('menuitemradio', { name: 'Light' }).click();
    await expect(html).toHaveAttribute('data-theme', /light/);
    await contrast.click();
    await expect(contrast).toBeChecked();
    // Saved on the profile once the server has answered, and there after a reload.
    await page.waitForLoadState('networkidle');
    await page.reload();
    await expect(html).toHaveAttribute('data-theme', /light/);
    menu = await open();
    await expect(contrast).toBeChecked();
    await expect(menu.getByRole('menuitemradio', { name: 'Light' })).toBeChecked();
    await expectNoAxeViolations(page, { include: '[role="menu"]' });
    await menu.getByRole('menuitemradio', { name: 'Dark' }).click();
    await expect(html).toHaveAttribute('data-theme', /dark/);

    // A sign-out that gets no answer keeps the page, and the theme with it.
    const lose = (route: Route) =>
      route.request().method() === 'POST' ? route.abort() : route.fallback();
    await page.waitForLoadState('networkidle');
    await page.route('**/settings/profile', lose);
    await page.getByRole('menuitem', { name: 'Sign out' }).click();
    await expect(
      page.getByRole('listitem').filter({ hasText: 'The answer did not arrive' }),
    ).toBeVisible();
    await expect(html).toHaveAttribute('data-theme', /dark/);
    await page.unroute('**/settings/profile', lose);
    if (projectName() === 'phone') await page.keyboard.press('Escape');

    // Back to the defaults, so the next run starts from the same screen.
    menu = await open();
    await expect(menu.getByRole('menuitemradio', { name: 'Dark' })).toBeChecked();
    await contrast.click();
    await expect(contrast).not.toBeChecked();
    await menu.getByRole('menuitemradio', { name: 'As the device' }).click();
    await page.waitForLoadState('networkidle');
    await shut();

    // Off is a choice too, and it wins over a device set to more contrast.
    const standard = await outline(page);
    await page.emulateMedia({ contrast: 'more' });
    await page.reload();
    await open();
    await expect(contrast).not.toBeChecked();
    expect(await outline(page)).toBe(standard);
  });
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
    await (await accountButton(page)).click();
    const contrast = page.getByRole('menuitemcheckbox', { name: /^Stronger contrast/ });
    await expect(contrast).toBeChecked();
    await page.emulateMedia({ contrast: 'no-preference' });
    await expect(contrast).not.toBeChecked();
    // Showing it saved nothing: the page still follows the device.
    await expect(page.locator('html')).not.toHaveAttribute('data-contrast');
  });
});

test.describe('their mobile numbers, as somebody who works in several companies', () => {
  test.use(signedInAs('teamLead'));

  test('one Save sends only the numbers that changed, and says which was refused', async ({
    page,
  }) => {
    // The numbers are the one person's, so one project changes them.
    test.skip(projectName() !== 'desktop-light', 'one project changes the numbers');
    await page.goto('/settings/profile');
    const part = page.locator('#dial-phone');
    const first = await hydrated(part.getByLabel('Your phone number for Shakti Supreme'));
    const second = part.getByLabel('Your phone number for Shakti Motor Pumps');
    const save = part.getByRole('button', { name: 'Save numbers' });
    const sent: string[] = [];
    page.on('request', (request) => {
      if (request.headers()['next-action'] !== undefined) sent.push(request.postData() ?? '');
    });
    await first.fill('98000 00193');
    await second.fill('12345');
    await expect(part.getByText('2 changes not saved')).toBeVisible();
    await save.click();
    await expect(
      page.getByText('1 number is saved. See what is wrong under the others.'),
    ).toBeVisible();
    await expect(first).toHaveValue('+91 98000 00193');
    await expect(second).toHaveValue('12345');
    await expect(second).toHaveAttribute('aria-invalid', 'true');
    await expect(part.getByText('1 change not saved')).toBeVisible();
    await expectNoAxeViolations(page);

    // Leaving asks about the one that is not saved.
    await page.getByRole('link', { name: 'Home' }).first().click();
    const question = page.getByRole('dialog', { name: 'Leave without saving?' });
    await question.getByRole('button', { name: 'Keep editing' }).click();
    // Put back as it was, it is no change; and the first is taken off again.
    await second.fill('');
    await expect(part.getByText(/not saved$/)).toHaveCount(0);
    sent.length = 0;
    await first.fill('');
    await save.click();
    await expect(page.getByText('Your phone for calls is saved.')).toBeVisible();
    expect(sent.filter((body) => body.includes('entityId'))).toHaveLength(1);
  });
});
