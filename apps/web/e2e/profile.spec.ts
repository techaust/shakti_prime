import type { Route } from '@playwright/test';
import {
  accountButton,
  expect,
  expectNoAxeViolations,
  projectName,
  signedOut,
  snap,
  test,
} from './support/fixtures';
import { signInThroughScreens } from './support/sign-in';
import { seededUsers } from './support/users';

// A person of this project's own (from the seed), so switching their theme never changes what
// another journey running at the same time sees. The sign-in also passes the code screen.
test.use(signedOut);

test('the menu under the name keeps the theme and the contrast, and the page the rest', async ({
  page,
}) => {
  const person = seededUsers().profileUsers[projectName()];
  await signInThroughScreens(page, person.email, person.secret);
  await page.goto('/settings/profile');
  await expect(page.getByRole('heading', { name: 'Password and devices', level: 1 })).toBeVisible();
  // Three parts at most, one heading style, and no switch: those are in the person's menu.
  await expect(page.getByRole('main').getByRole('heading', { level: 2 }).first()).toHaveText(
    'Change your password',
  );
  await expect(page.getByRole('main').getByRole('switch')).toHaveCount(0);
  await expect(page.getByRole('main').getByRole('radio')).toHaveCount(0);
  await expectNoAxeViolations(page);
  // "Where you are signed in" lists this run's own sign-in: its times are `time` elements, which
  // snap() masks, and its network address changes from run to run.
  const signIns = page.getByRole('region', { name: 'Where you are signed in' });
  await snap(page, 'profile', { mask: [signIns.getByText(/^Network address /)] });

  const html = page.locator('html');
  const account = await accountButton(page);
  const menu = page.getByRole('menu');
  const contrast = page.getByRole('menuitemcheckbox', { name: /^Stronger contrast/ });
  const open = async () => {
    if (!(await menu.isVisible())) {
      // On a phone the name stands in the menu's sheet, which a reload closes.
      if (!(await account.isVisible())) await accountButton(page);
      await account.click();
    }
    await expect(menu).toBeVisible();
  };
  /** Presses a choice of the menu and waits until the profile keeps it. */
  const choose = async (press: () => Promise<void>) => {
    await open();
    const saved = page.waitForResponse((answer) => answer.request().method() === 'POST');
    await press();
    await saved;
  };
  const theme = (name: string) => page.getByRole('menuitemradio', { name });
  // A retry after a failed attempt starts from the defaults again.
  await open();
  if ((await contrast.getAttribute('aria-checked')) === 'true') {
    await choose(() => contrast.click());
  }

  await choose(() => theme('Dark').click());
  await expect(html).toHaveAttribute('data-theme', /dark/);
  await choose(() => theme('Light').click());
  await expect(html).toHaveAttribute('data-theme', /light/);
  await choose(() => contrast.click());
  await expect(html).toHaveAttribute('data-contrast', 'high');
  await page.reload();
  await expect(html).toHaveAttribute('data-contrast', 'high');
  await expectNoAxeViolations(page);

  // The menu draws its items afresh at each opening: it shows the choice made in it before.
  await choose(() => theme('Dark').click());
  await expect(html).toHaveAttribute('data-theme', /dark/);
  await page.keyboard.press('Escape');
  await expect(menu).toHaveCount(0);
  await open();
  await expect(theme('Dark')).toBeChecked();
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
  await open();
  await expect(theme('Dark')).toBeChecked();

  // Back to the defaults, so the next run starts from the same screen.
  await choose(() => contrast.click());
  await expect(html).not.toHaveAttribute('data-contrast', 'high');
  await choose(() => theme('As the device').click());
});
