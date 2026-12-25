import {
  dataGrid,
  expect,
  expectNoAxeViolations,
  hydrated,
  projectName,
  signedOut,
  test,
} from './support/fixtures';
import { signInThroughScreens, waitForBotCheck } from './support/sign-in';
import { standInForTurnstile } from './support/turnstile';
import { E2E_PASSWORD, seededUsers } from './support/users';

// SR1 hardening: "Where you are signed in" on Settings › Profile (L1), behind the current
// password, and the Show password toggle with the strength line (L3). The person is this
// project's own field engineer (the seed ends their last run's sign-ins and signs one phone in),
// and the journey signs in from an address of its own, since checking a password is capped at
// five a minute per address and the three projects run at once.
const octet = () => String(1 + Math.floor(Math.random() * 250));
/** An address of each journey's own: checking a password is capped per address. */
const freshAddress = () => `10.${octet()}.${octet()}.${octet()}`;
test.use(signedOut);
// One person's sign-ins: the second journey counts the browsers the first one may add.
test.describe.configure({ mode: 'serial' });

test('the sign-in and password boxes show what is typed only on request', async ({ page }) => {
  await page.setExtraHTTPHeaders({ 'x-forwarded-for': freshAddress() });
  await page.goto('/sign-in');
  const password = page.getByLabel('Password', { exact: true });
  await password.fill('monsoon pump');
  const show = await hydrated(page.getByRole('button', { name: 'Show password' }));
  await expect(password).toHaveAttribute('type', 'password');
  await expect(show).toHaveAttribute('aria-pressed', 'false');
  await show.click();
  await expect(password).toHaveAttribute('type', 'text');
  await expect(show).toHaveAttribute('aria-pressed', 'true');
  await show.click();
  await expect(password).toHaveAttribute('type', 'password');
  await waitForBotCheck(page);
  await expectNoAxeViolations(page);

  // A new password says how it measures up as it is typed.
  await signInThroughScreens(page, seededUsers().signInsUsers[projectName()]);
  await page.goto('/settings/profile');
  const next = page.getByLabel('New password', { exact: true });
  await hydrated(next);
  await next.fill('short');
  await expect(page.getByText('5 characters of the 12 needed.')).toBeVisible();
  await next.fill('monsoon pump 2026 river');
  await expect(
    page.getByText('Long enough. It is also checked against leaked passwords'),
  ).toBeVisible();

  // A refused change empties the form, and the line goes back to nothing typed with it.
  const change = page.locator('form').filter({ has: next });
  await change.getByLabel('Current password', { exact: true }).fill('not the password at all');
  await change
    .getByLabel('Type the new password again', { exact: true })
    .fill('monsoon pump 2026 river');
  await change.getByRole('button', { name: 'Change password', exact: true }).click();
  await expect(next).toHaveValue('');
  await expect(change.getByText('0 characters of the 12 needed.', { exact: true })).toBeVisible();
});

test('a person signs out another browser and a phone, after typing their password', async ({
  page,
  browser,
}) => {
  const email = seededUsers().signInsUsers[projectName()];
  const address = freshAddress();
  await page.setExtraHTTPHeaders({ 'x-forwarded-for': address });
  // The other browser: a second sign-in of the same person.
  const elsewhere = await browser.newContext({
    storageState: { cookies: [], origins: [] },
    extraHTTPHeaders: { 'x-forwarded-for': address },
  });
  // The fixture serves the bot check's stand-in to its own context only; this one is made here.
  if (process.env.E2E_REAL_TURNSTILE !== '1') await standInForTurnstile(elsewhere);
  const other = await elsewhere.newPage();
  await signInThroughScreens(other, email);
  await signInThroughScreens(page, email);

  await page.goto('/settings/profile');
  const section = page.getByRole('region', { name: 'Where you are signed in' });
  await expect(section.getByText('This browser').filter({ visible: true })).toBeVisible();
  const browsers = dataGrid(page, 'Browsers');
  const browserSignOuts = browsers.getByRole('button', { name: /^Sign out / });
  // A retry of this journey may find an earlier try's browser still signed in.
  const before = await browserSignOuts.count();
  expect(before).toBeGreaterThanOrEqual(1);
  await expect(section.getByText('Galaxy M14').filter({ visible: true })).toBeVisible();
  await expectNoAxeViolations(page);

  // A wrong password signs nothing out.
  await (await hydrated(browserSignOuts.first())).click();
  const dialog = page.getByRole('dialog', { name: /^Sign out / });
  await expect(dialog).toBeVisible();
  const password = dialog.getByLabel('Your password');
  await password.fill('not the password at all');
  await dialog.getByRole('button', { name: 'Show password' }).click();
  await expect(password).toHaveAttribute('type', 'text');
  // What is typed lives in the box alone: the page's markup never carries it.
  const markup = () => page.evaluate(() => document.documentElement.outerHTML);
  expect(await markup()).not.toContain('not the password at all');
  await expectNoAxeViolations(page);
  await dialog.getByRole('button', { name: 'Sign out', exact: true }).click();
  await expect(dialog.getByText('That password is not right. Please try again.')).toBeVisible();
  await expect(dialog).toBeVisible();
  // The refused password is cleared from the box.
  await expect(password).toHaveValue('');
  expect(await markup()).not.toContain('not the password at all');

  // The right one does, and the other browser is sent to sign in at its next step.
  await password.fill(E2E_PASSWORD);
  await dialog.getByRole('button', { name: 'Sign out', exact: true }).click();
  await expect(page.getByText('That browser is signed out.')).toBeVisible();
  await expect(dialog).toBeHidden();
  await expect(browserSignOuts).toHaveCount(before - 1);
  await other.goto('/home');
  await other.waitForURL(/\/sign-in/);
  await elsewhere.close();

  // The phone, the same way.
  await (
    await hydrated(
      section.getByRole('button', { name: 'Sign out Galaxy M14' }).filter({ visible: true }),
    )
  ).click();
  await expect(dialog).toBeVisible();
  await dialog.getByLabel('Your password').fill(E2E_PASSWORD);
  await dialog.getByRole('button', { name: 'Sign out', exact: true }).click();
  await expect(page.getByText('That phone is signed out.', { exact: false })).toBeVisible();
  await expect(section.getByText('No phone is signed in to the field app.')).toBeVisible();

  // Both stay signed out once the page is read again.
  await page.reload();
  await expect(section.getByText('No phone is signed in to the field app.')).toBeVisible();
  await expect(browserSignOuts).toHaveCount(before - 1);
  await expectNoAxeViolations(page);
});
