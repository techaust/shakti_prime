import { expect, signedInAs, test } from './support/fixtures';
import { waitForBotCheck } from './support/sign-in';
import { E2E_PASSWORD, emailFor } from './support/users';
import { fillLead, saveButton } from './support/new-lead';

test.use(signedInAs('teleCaller'));

test('a sign-in that ended while a screen was open goes to sign-in and back to that screen (WEB-7)', async ({
  page,
}) => {
  await page.goto('/leads/new');
  await expect(page.getByRole('heading', { name: 'New lead', level: 1 })).toBeVisible();
  // Everything the form asks for: a box left empty is answered on the page, and nothing is sent.
  await fillLead(page, {
    name: `Mohan Lal ${String(Date.now()).slice(-5)}`,
    mobile: '98765 43210',
  });
  // The browser drops the session cookie, as it does when the idle limit passes.
  await page.context().clearCookies();
  await saveButton(page).click();

  await page.waitForURL('**/sign-in?reason=session_ended&returnTo=%2Fleads%2Fnew');
  await expect(page.getByText('You were signed out', { exact: true })).toBeVisible();
  await expect(page.getByText('Sign in again to carry on where you left off.')).toBeVisible();
  await page.getByLabel('Email').fill(emailFor('teleCaller'));
  await page.getByLabel('Password', { exact: true }).fill(E2E_PASSWORD);
  await waitForBotCheck(page);
  await page.getByRole('button', { name: 'Sign in' }).click();
  await page.waitForURL('**/leads/new');
  await expect(page.getByRole('heading', { name: 'New lead', level: 1 })).toBeVisible();
});

test('a session cookie that names no live session goes to sign-in and back to the screen (WEB-7)', async ({
  page,
}) => {
  // The browser still sends its session cookie, but the session behind it is gone: the cookie's
  // value is replaced with one no session has.
  const cookies = await page.context().cookies();
  const session = cookies.find((c) => c.name.includes('session'));
  expect(session).toBeDefined();
  if (session === undefined) return;
  await page.context().addCookies([{ ...session, value: 'ended-session' }]);
  await page.goto('/leads/new');
  await page.waitForURL('**/sign-in?reason=session_ended&returnTo=%2Fleads%2Fnew');
  await expect(page.getByText('You were signed out', { exact: true })).toBeVisible();
  await expect(page.getByText('Sign in again to carry on where you left off.')).toBeVisible();
});
