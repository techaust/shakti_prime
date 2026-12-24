import type { Page } from '@playwright/test';
import {
  expect,
  expectNoAxeViolations,
  hydrated,
  projectName,
  signedOut,
  snap,
  test,
} from './support/fixtures';
import { expectDocumentWithinBudget } from './support/document-weight';
import { submitCode, submitSignIn, waitForBotCheck } from './support/sign-in';
import { totpCode } from './support/totp';
import { answerTurnstile, standInForTurnstile, takeEachAnswerOnce } from './support/turnstile';
import { E2E_PASSWORD, emailFor, seededUsers } from './support/users';

test.use(signedOut);

/** The page has moved the focus to this heading, as it does when a form changes what it asks. */
async function expectHeadingInFocus(page: Page, name: string): Promise<void> {
  await expect(page.getByRole('heading', { level: 1, name })).toBeFocused();
}

/** It starts like a screen of ours, and a browser folds it to another site. */
const ELSEWHERE = '/leads/..//elsewhere.example/sign-in';

async function expectHeadingShown(page: Page, name: string): Promise<void> {
  await expect(page.getByRole('heading', { level: 1, name, exact: true })).toBeVisible();
}

test('the public landing page leads to sign-in', async ({ page }) => {
  await page.goto('/');
  await expect(page.getByRole('heading', { level: 1 })).toBeVisible();
  await expectNoAxeViolations(page);
  // The credit's year changes each January, so the picture masks it.
  await snap(page, 'landing', { mask: [page.locator('[data-year]')] });
  await page.getByRole('link', { name: 'Staff sign in' }).click();
  await expect(page).toHaveURL(/\/sign-in$/);
});

test('the keyboard goes past the top of a public page first', async ({ page }) => {
  await page.goto('/privacy');
  await page.keyboard.press('Tab');
  const skip = page.getByRole('link', { name: 'Skip to the page' });
  await expect(skip).toBeFocused();
  await expect(skip).toBeInViewport();
  // Its words stand clear of the edge of their box.
  expect((await skip.boundingBox())?.height).toBeGreaterThan(36);
  await page.keyboard.press('Enter');
  await expect(page.getByRole('main')).toBeFocused();
});

test('on paper the privacy notice is light, whatever the theme', async ({ page }) => {
  const looks = async (colorScheme: 'light' | 'dark', media: 'screen' | 'print') => {
    await page.emulateMedia({ colorScheme, media });
    // The app's theme script marks the page a moment after the device's theme changes.
    await expect(page.locator('html')).toHaveAttribute('data-theme', colorScheme);
    return page.evaluate(() => {
      const of = (selector: string) => {
        const { color, backgroundColor } = getComputedStyle(
          document.querySelector(selector) ?? document.body,
        );
        return [color, backgroundColor];
      };
      // The root's own scheme paints the paper's margins.
      const { colorScheme: root } = getComputedStyle(document.documentElement);
      return [of('body'), of('h1'), of('#notice-rights p'), root];
    });
  };
  await page.goto('/privacy');
  const light = await looks('light', 'screen');
  expect(await looks('dark', 'screen')).not.toEqual(light);
  await expect.poll(() => looks('dark', 'print')).toEqual(light);
  // Though the theme script has written the dark scheme into the root's own style.
  expect(await page.evaluate(() => document.documentElement.style.colorScheme)).toBe('dark');
});

test.describe('with scripts off', () => {
  test.use({ javaScriptEnabled: false });

  test('the landing page and the privacy notice read, and lead to sign-in', async ({ page }) => {
    await page.goto('/');
    await expect(page.getByRole('heading', { level: 1 })).toBeVisible();
    await expect(page.getByRole('img', { name: /working day/ })).toBeVisible();
    await page.getByRole('link', { name: 'Privacy notice' }).click();
    await expect(page.getByRole('heading', { name: 'Privacy notice', level: 1 })).toBeVisible();
    if (projectName() === 'phone') await page.getByText('Parts of this notice').click();
    await page.getByRole('link', { name: 'Your rights', exact: true }).click();
    await expect(page).toHaveURL(/#notice-rights$/);
    await expect(page.getByRole('heading', { name: 'Your rights', exact: true })).toBeInViewport();
    await page.getByRole('link', { name: 'Shakti Prime home' }).click();
    await page.getByRole('link', { name: 'Staff sign in' }).click();
    await expect(page.getByRole('heading', { name: 'Sign in' })).toBeVisible();
  });
});

test('the sign-in screen', async ({ page }) => {
  await page.goto('/sign-in');
  await expect(page.getByRole('heading', { name: 'Sign in' })).toBeVisible();
  await expectNoAxeViolations(page);
  await snap(page, 'sign-in');
});

test('the sign-in page sends only the words it uses, within its weight (WEB-1)', async ({
  page,
}) => {
  await expectDocumentWithinBudget(page, '/sign-in');
});

test('sign-in refuses a wrong password, keeps the email and takes the right one', async ({
  page,
}) => {
  await submitSignIn(page, emailFor('teleCaller'), 'not the right password at all');
  const refused = page.getByRole('alert').filter({ hasText: 'That email and password' });
  await expect(refused).toContainText('Check the email, then type the password again.');
  const password = page.getByLabel('Password', { exact: true });
  await expect(page.getByLabel('Email')).toHaveValue(emailFor('teleCaller'));
  await expect(password).toHaveValue('');
  await expect(password).toBeFocused();
  await expectNoAxeViolations(page);
  await snap(page, 'sign-in-wrong-password');
  await password.fill(E2E_PASSWORD);
  await password.press('Enter');
  await page.waitForURL('**/home');
});

test('sign-in waits for a robot check that is slow, and says so', async ({ page, context }) => {
  await standInForTurnstile(context, 'held');
  await page.goto('/sign-in');
  await (await hydrated(page.getByLabel('Email'))).fill(emailFor('teleCaller'));
  await page.getByLabel('Password', { exact: true }).fill(E2E_PASSWORD);
  await page.getByRole('button', { name: 'Sign in' }).click();
  await expect(page.getByText("We are checking that you're a person")).toBeVisible();
  await expectNoAxeViolations(page);
  await expect(page).toHaveURL(/\/sign-in$/);
  await answerTurnstile(page);
  await page.waitForURL('**/home');
});

test('a robot check that never answers is refused by the server', async ({ page, context }) => {
  await standInForTurnstile(context, 'held');
  await page.goto('/sign-in');
  await (await hydrated(page.getByLabel('Email'))).fill(emailFor('teleCaller'));
  await page.getByLabel('Password', { exact: true }).fill(E2E_PASSWORD);
  await page.getByRole('button', { name: 'Sign in' }).click();
  await expect(
    page.getByRole('alert').filter({ hasText: "We couldn't confirm you're a person" }),
  ).toBeVisible({ timeout: 20_000 });
  await expect(page.getByLabel('Email')).toHaveValue(emailFor('teleCaller'));
  await expect(page).toHaveURL(/\/sign-in$/);
});

/** The forms this page sends from now on: each is one POST to our own site. */
function formsSent(page: Page): string[] {
  const sent: string[] = [];
  page.on('request', (r) => {
    if (r.method() === 'POST' && r.headers()['next-action'] !== undefined) sent.push(r.url());
  });
  return sent;
}

test('a person can leave while the robot check is slow, and nothing is sent', async ({
  page,
  context,
}) => {
  await standInForTurnstile(context, 'held');
  await page.goto('/sign-in');
  const sent = formsSent(page);
  const waiting = page.getByText("We are checking that you're a person");
  await (await hydrated(page.getByLabel('Email'))).fill(emailFor('teleCaller'));
  await page.getByLabel('Password', { exact: true }).fill(E2E_PASSWORD);
  await page.getByRole('button', { name: 'Sign in' }).click();
  await expect(waiting).toBeVisible();
  await page.getByRole('link', { name: 'Forgot your password?' }).click();
  await expectHeadingShown(page, 'Get a new password link');

  // The same from the other form, by the browser's own way back.
  await page.getByLabel('Email').fill(`nobody-${projectName()}@shakti.test`);
  await page.getByRole('button', { name: 'Send link' }).click();
  await expect(waiting).toBeVisible();
  await page.goBack();
  await expectHeadingShown(page, 'Sign in');
  // The check answers now, and more time passes than a form looks for it.
  await answerTurnstile(page);
  await page.waitForTimeout(1_000);
  await expect(page).toHaveURL(/\/sign-in$/);
  expect(sent).toEqual([]);
});

test('a form pressed again and again while it waits goes once', async ({ page, context }) => {
  await standInForTurnstile(context, 'held');
  await page.goto('/sign-in');
  const sent = formsSent(page);
  await (await hydrated(page.getByLabel('Email'))).fill(emailFor('teleCaller'));
  const password = page.getByLabel('Password', { exact: true });
  await password.fill(E2E_PASSWORD);
  await password.press('Enter');
  await password.press('Enter');
  // The busy button is still there to press, as a person does; `click()` alone would wait for it.
  await page.getByRole('button', { name: 'Sign in' }).click({ force: true });
  await password.press('Enter');
  await answerTurnstile(page);
  await page.waitForURL('**/home');
  expect(sent).toHaveLength(1);
});

/** Opens sign-in with its scripts held back until the answer is called. */
async function signInWithoutScripts(page: Page): Promise<() => void> {
  let arrive = (): void => undefined;
  const scripts = new Promise<void>((resolve) => {
    arrive = resolve;
  });
  await page.route('**/_next/static/**/*.js*', async (route) => {
    await scripts;
    await route.continue();
  });
  await page.goto('/sign-in', { waitUntil: 'commit' });
  return arrive;
}

test('a form pressed four times before the page has its scripts is kept, and goes once', async ({
  page,
}) => {
  await takeEachAnswerOnce(page);
  const arrive = await signInWithoutScripts(page);
  const sent = formsSent(page);
  await page.getByLabel('Email').fill(emailFor('teleCaller'));
  const password = page.getByLabel('Password', { exact: true });
  await password.fill(E2E_PASSWORD);
  for (let press = 0; press < 4; press += 1) await password.press('Enter');
  await expect(page).toHaveURL(/\/sign-in$/);
  expect(sent).toEqual([]);
  arrive();
  await page.waitForURL('**/home');
  expect(sent).toHaveLength(1);
});

test('a wrong password pressed four times before the scripts is told as one', async ({ page }) => {
  await takeEachAnswerOnce(page);
  const arrive = await signInWithoutScripts(page);
  const sent = formsSent(page);
  await page.getByLabel('Email').fill(emailFor('teleCaller'));
  const password = page.getByLabel('Password', { exact: true });
  await password.fill('not the right password at all');
  for (let press = 0; press < 4; press += 1) await password.press('Enter');
  arrive();
  await expect(page.getByRole('alert').filter({ hasText: /./ })).toBeVisible();
  // Any other form would be on its way by now, and its answer would take the place of the first.
  await page.waitForTimeout(1_500);
  await expect(
    page.getByRole('alert').filter({ hasText: "That email and password don't match" }),
  ).toBeVisible();
  expect(sent).toHaveLength(1);
});

test('no address leads a person who signs in to another site', async ({ page }) => {
  // An address that names the screen twice opens the page all the same.
  await page.goto('/sign-in?returnTo=/leads&returnTo=/home');
  await expectHeadingShown(page, 'Sign in');
  await submitSignIn(
    page,
    emailFor('teleCaller'),
    'not the right password at all',
    `/sign-in?returnTo=${encodeURIComponent(ELSEWHERE)}`,
  );
  await expect(page.getByRole('alert').filter({ hasText: 'That email' })).toBeVisible();
  // The page has dropped it; put back by hand, the server does not take it either.
  await page.locator('form:has(#password)').evaluate((form, value) => {
    const field = document.createElement('input');
    Object.assign(field, { type: 'hidden', name: 'returnTo', value });
    form.append(field);
  }, ELSEWHERE);
  await page.getByLabel('Password', { exact: true }).fill(E2E_PASSWORD);
  await page.getByRole('button', { name: 'Sign in' }).click();
  await page.waitForURL('**/home');
  // Both pages send a person who is signed in already straight on: to Home as well.
  for (const path of ['/sign-in', '/two-factor']) {
    await page.goto(`${path}?returnTo=${encodeURIComponent(ELSEWHERE)}`);
    await expect(page).toHaveURL(/\/home$/);
  }
});

test('with no connection the form says so and keeps the email', async ({ page, context }) => {
  await page.goto('/sign-in');
  await (await hydrated(page.getByLabel('Email'))).fill(emailFor('teleCaller'));
  await page.getByLabel('Password', { exact: true }).fill(E2E_PASSWORD);
  await waitForBotCheck(page);
  await context.setOffline(true);
  await page.getByRole('button', { name: 'Sign in' }).click();
  await expect(
    page.getByRole('alert').filter({ hasText: "We couldn't reach Shakti Prime" }),
  ).toBeVisible();
  await expect(page.getByLabel('Email')).toHaveValue(emailFor('teleCaller'));
  await context.setOffline(false);
});

test('the forgotten-password screen answers the same for any address', async ({
  page,
  context,
}) => {
  // Three sendings in 15 minutes are allowed from one internet address, and every project of a
  // run comes from this machine's: each is given an address of its own, as three people have.
  const own = () => 1 + Math.floor(Math.random() * 250);
  await context.setExtraHTTPHeaders({
    'x-forwarded-for': `10.${String(own())}.${String(own())}.${String(own())}`,
  });
  const email = `nobody-${projectName()}@shakti.test`;
  await page.goto('/sign-in');
  await page.getByRole('link', { name: 'Forgot your password?' }).click();
  await expect(page.getByRole('heading', { name: 'Get a new password link' })).toBeVisible();
  await expectNoAxeViolations(page);
  await snap(page, 'forgot-password');
  await page.getByLabel('Email').fill(email);
  await page.getByRole('button', { name: 'Send link' }).click();
  await expectHeadingInFocus(page, 'Check your email');
  await expect(page.getByText(`If ${email} belongs to a staff account`)).toBeVisible();
  // What was typed is in no address.
  expect(page.url()).toMatch(/\/forgot-password$/);
  await expectNoAxeViolations(page);
  await snap(page, 'forgot-password-sent');

  // Sent again, the answer is the same; past the limit the page says so and what to do.
  const sendAgain = page.getByRole('button', { name: 'Send it again' });
  await sendAgain.click();
  await expect(page.getByRole('status').filter({ hasText: 'a newer link' })).toBeVisible();
  await expectNoAxeViolations(page);
  // At twice the text size a long address still breaks inside the page.
  const spill = await page.evaluate(() => {
    const root = document.documentElement;
    root.style.fontSize = '200%';
    const wide = root.scrollWidth - root.clientWidth;
    root.style.fontSize = '';
    return wide;
  });
  expect(spill).toBeLessThanOrEqual(0);
  await sendAgain.click();
  await expect(sendAgain).toBeEnabled();
  await expect(async () => {
    await sendAgain.click();
    await expect(page.getByRole('alert').filter({ hasText: 'Too many attempts' })).toBeVisible({
      timeout: 3_000,
    });
  }).toPass();

  await page.getByRole('button', { name: 'Use a different email' }).click();
  await expectHeadingInFocus(page, 'Get a new password link');
  await expect(page.getByLabel('Email')).toHaveValue('');
});

test('a dead set-password link offers a new one', async ({ page }) => {
  await page.goto('/set-password');
  await expect(page.getByRole('heading', { name: 'This link no longer works' })).toBeVisible();
  await expect(page.getByRole('link', { name: 'Get a new link' })).toHaveAttribute(
    'href',
    '/forgot-password',
  );
  await expectNoAxeViolations(page);
  await snap(page, 'set-password-expired');
});

// Each of these uses up what the seed made for it (a set-password link, a person's first
// authenticator enrolment, a code), so a retry would fail for that reason alone: seed again.
test.describe('single-use steps', () => {
  test.describe.configure({ retries: 0 });

  test('an invited person chooses a password from the link, once', async ({ page, context }) => {
    const link = seededUsers().setPasswordLinks[projectName()];
    // The same link in a second tab, used up by the first before its form is sent.
    const late = await context.newPage();
    await late.goto(link);
    await expect(late.getByRole('heading', { name: 'Choose your password' })).toBeVisible();

    await page.goto(link);
    await expect(page.getByRole('heading', { name: 'Choose your password' })).toBeVisible();
    await expectNoAxeViolations(page);
    await snap(page, 'set-password');
    const again = page.getByLabel('Type it again');
    await (await hydrated(page.getByLabel('New password'))).fill(E2E_PASSWORD);
    await again.fill(`${E2E_PASSWORD}s`);
    await page.getByRole('button', { name: 'Save password' }).click();
    await expect(page.getByText('The two are not the same.')).toBeVisible();
    await expect(again).toBeFocused();
    await expect(page.getByLabel('New password')).toHaveValue(E2E_PASSWORD);
    await expectNoAxeViolations(page);
    await snap(page, 'set-password-differ');
    // With no signal both boxes come back empty, and the person starts at the first.
    await again.fill(E2E_PASSWORD);
    await context.setOffline(true);
    await page.getByRole('button', { name: 'Save password' }).click();
    await expect(
      page.getByRole('alert').filter({ hasText: "We couldn't reach Shakti Prime" }),
    ).toBeVisible();
    await expect(page.getByLabel('New password')).toBeFocused();
    await expect(again).toHaveValue('');
    await context.setOffline(false);
    await page.getByLabel('New password').fill(E2E_PASSWORD);
    await again.fill(E2E_PASSWORD);
    await page.getByRole('button', { name: 'Save password' }).click();
    await expectHeadingInFocus(page, 'Your password is saved');
    await expectNoAxeViolations(page);
    await snap(page, 'set-password-saved');
    await page.getByRole('link', { name: 'Sign in' }).click();
    await expect(page).toHaveURL(/\/sign-in$/);

    await (await hydrated(late.getByLabel('New password'))).fill(E2E_PASSWORD);
    await late.getByLabel('Type it again').fill(E2E_PASSWORD);
    await late.getByRole('button', { name: 'Save password' }).click();
    await expectHeadingInFocus(late, 'This link no longer works');
  });

  test('a role that needs an authenticator app sets one up at first sign-in', async ({ page }) => {
    await submitSignIn(page, seededUsers().enrolEmails[projectName()]);
    await page.waitForURL('**/two-factor');
    // An address that leads to another site is dropped here too: the end of this journey is Home.
    await page.goto(`/two-factor?returnTo=${encodeURIComponent(ELSEWHERE)}`);
    await expect(
      page.getByRole('heading', { name: 'Add a second check to your sign-in' }),
    ).toBeVisible();
    await expect(page.getByRole('button', { name: 'Sign out' })).toBeVisible();
    await expectNoAxeViolations(page);
    await snap(page, 'two-factor-enrol');
    await page.getByLabel('Your password').fill(E2E_PASSWORD);
    await page.getByRole('button', { name: 'Continue' }).click();

    await expectHeadingInFocus(page, 'Connect your authenticator app');
    const openApp = page.getByRole('link', { name: 'Open authenticator app' });
    if (projectName() === 'phone') {
      // For the phone's own app, which no browser of a run has: there, and not pressed.
      await expect(openApp).toHaveAttribute('href', /^otpauth:\/\/totp\//);
      await page.getByText('Scan from another phone', { exact: true }).click();
    } else {
      await expect(openApp).toBeHidden();
    }
    const square = page.getByRole('img', { name: /square to scan/ });
    await expect(square).toBeVisible();
    await page.getByText('Type the key by hand', { exact: true }).click();
    const key = page.locator('[data-setup-key]');
    const secret = ((await key.textContent()) ?? '').replaceAll(' ', '');
    await expectNoAxeViolations(page);
    // The square, the key and the backup codes are new at every enrolment.
    await snap(page, 'two-factor-scan', { mask: [square, key] });
    await page.getByRole('button', { name: 'Continue' }).click();

    await expectHeadingInFocus(page, 'Keep your backup codes');
    const codes = page.locator('[data-backup-codes]').getByRole('listitem');
    await expect(codes).toHaveCount(10);
    const kept = await codes.allTextContents();
    await expect(page.getByRole('button', { name: 'Sign out' })).toBeVisible();
    await expectNoAxeViolations(page);
    await snap(page, 'two-factor-codes', { mask: [page.locator('[data-backup-codes]')] });
    // Back shows the same square, not a new key.
    await page.getByRole('button', { name: 'Back' }).click();
    await expectHeadingInFocus(page, 'Connect your authenticator app');
    await page.getByRole('button', { name: 'Continue' }).click();

    // Without the tick nothing is sent.
    const tick = page.getByRole('checkbox', { name: 'I have kept these codes in a safe place' });
    const code = page.getByLabel('6-digit code the app shows now');
    await code.fill(totpCode(secret));
    await page.getByRole('button', { name: 'Finish' }).click();
    await expect(tick).toBeFocused();
    await expect(page).toHaveURL(/\/two-factor\?/);
    // A wrong code leaves the codes and the tick where they were.
    await tick.check();
    await code.fill('000000');
    await page.getByRole('button', { name: 'Finish' }).click();
    await expect(page.getByText("That code didn't work.")).toBeVisible();
    await expect(code).toBeFocused();
    await expect(tick).toBeChecked();
    expect(await codes.allTextContents()).toEqual(kept);
    await code.fill(totpCode(secret));
    await page.getByRole('button', { name: 'Finish' }).click();
    await page.waitForURL('**/home');
  });

  test('a person with an authenticator app types its code at sign-in', async ({ page }) => {
    const person = seededUsers().verifyUsers[projectName()];
    await submitSignIn(page, person.email);
    await page.waitForURL('**/two-factor');
    await expect(
      page.getByRole('heading', { name: 'Enter the code from your phone' }),
    ).toBeVisible();
    await expectNoAxeViolations(page);
    await snap(page, 'two-factor-verify');

    // An address that leads to another site is dropped here too, and Home is where this ends.
    await page.goto(`/two-factor?returnTo=${encodeURIComponent(ELSEWHERE)}`);
    // A backup code has a page of its own, and the way back to the app's code.
    await page.getByRole('link', { name: 'Use a backup code' }).click();
    await expect(page).toHaveURL(/\/two-factor\?use=backup$/);
    await expectHeadingInFocus(page, 'Use a backup code');
    await expect(page.getByLabel('Backup code')).toBeVisible();
    await expectNoAxeViolations(page);
    await snap(page, 'two-factor-backup');
    await page.getByRole('link', { name: 'Use the app instead' }).click();
    await expectHeadingInFocus(page, 'Enter the code from your phone');

    await page.getByLabel('6-digit code').fill('000 000');
    await page.getByRole('button', { name: 'Confirm' }).click();
    await expect(page.getByText("That code didn't work.")).toBeVisible();
    await expect(page.getByLabel('6-digit code')).toBeFocused();
    await submitCode(page, person.secret);
    await page.waitForURL('**/home');
  });
});
