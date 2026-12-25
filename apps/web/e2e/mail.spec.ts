import type { Page } from '@playwright/test';
import {
  expect,
  expectNoAxeViolations,
  projectName,
  signedOut,
  snap,
  test,
} from './support/fixtures';
import { loadCatalogueAsModule } from './support/quote-pdf';
import { waitForBotCheck } from './support/sign-in';
import { E2E_PASSWORD, emailFor } from './support/users';

// The emails as a mail program shows them: the letters `src/auth/mail-copy.ts` writes, opened as
// pages. Their two forms are compared word by word in the unit tests; here they are looked at, on
// a wide and a narrow screen, with a long name and four companies, and with larger letters.

const SITE = 'https://shaktiprime.com';

const LONG_NAME = 'Lakshminarayanan-Venkatasubramanian Chandrasekharan';

/** The letters looked at, with fixed words: nothing reads the clock. */
async function letters() {
  loadCatalogueAsModule();
  const { accountChangeMail, passwordLinkMail, signInAttemptsMail, twoFactorResetMail } =
    await import('../src/auth/mail-copy');
  const { purchaseOrderLetter } = await import('../src/mail/purchase-order-letter');
  const at = new Date('2026-12-23T05:44:00Z');
  const neha = { email: 'neha@example.com', name: 'Neha Saini' };
  const link = {
    url: `${SITE}/api/auth/reset-password/one-time-link?callbackURL=%2Fset-password`,
    until: new Date('2026-12-24T05:50:00Z'),
    site: SITE,
  };
  return {
    invitation: passwordLinkMail(
      { ...link, user: neha },
      {
        kind: 'invited',
        facts: {
          invitedBy: 'Vikram Shekhawat',
          companies: [{ name: 'Shakti Supreme', role: 'tele_caller_lc' }],
        },
      },
    ),
    'invitation-four-companies': passwordLinkMail(
      {
        ...link,
        user: {
          email: 'l@example.com',
          name: LONG_NAME,
        },
      },
      {
        kind: 'invited',
        facts: {
          invitedBy: 'Thiruvenkatanathapuram Padmanabhaswamy Krishnamurthy',
          companies: [
            { name: 'Shakti Supreme', role: 'tele_caller_cc' },
            { name: 'Shakti Motor Pumps', role: 'store_manager' },
            { name: 'Agro Solar Hub', role: 'tele_caller_cc' },
            { name: 'RCREF', role: 'project_manager' },
          ],
        },
      },
    ),
    'new-password': passwordLinkMail(
      { ...link, user: neha },
      { kind: 'reset', askedAt: new Date('2026-12-24T04:50:00Z') },
    ),
    'wrong-password': signInAttemptsMail(neha, at, SITE),
    'wrong-password-long-name': signInAttemptsMail(
      { email: 'l@example.com', name: LONG_NAME },
      at,
      SITE,
    ),
    'authenticator-reset': twoFactorResetMail(neha, at),
    'password-changed': accountChangeMail('passwordChanged', neha, at),
    'password-chosen-from-a-link': accountChangeMail('passwordReset', neha, at),
    'authenticator-set-up': accountChangeMail('authenticatorSetUp', neha, at),
    'new-backup-codes': accountChangeMail('backupCodesNew', neha, at),
    'code-used-twice': accountChangeMail('authenticatorCodeReused', neha, at),
    'purchase-order': purchaseOrderLetter({
      poNo: 'SS/PO/2026-27/0007',
      companyName: 'Shakti Supreme Private Limited',
      to: { name: 'Sales desk' },
      senderName: 'Gopal Sharma',
      replyTo: 'gopal@example.com',
    }),
    'purchase-order-long-names': purchaseOrderLetter({
      poNo: 'RCREF/PO/2026-27/12345678',
      companyName: 'Rajasthan Centre for Renewable Energy and Farmers Private Limited',
      to: { name: LONG_NAME },
      senderName: LONG_NAME,
      replyTo: 'gopal@example.com',
    }),
  };
}

async function open(page: Page, letter: { html?: string }, width: number): Promise<void> {
  await page.setViewportSize({ width, height: 900 });
  await page.setContent(letter.html ?? '', { waitUntil: 'load' });
}

/** How far the letter reaches past the screen's edge, in pixels. */
const pastTheEdge = (page: Page) =>
  page.evaluate(() => document.documentElement.scrollWidth - window.innerWidth);

test.describe('the emails, as letters', () => {
  test.beforeEach(() => {
    // An email is light whatever the screen: one project holds the baselines.
    test.skip(projectName() !== 'desktop-light', 'emails are light only');
  });

  /** Every letter, with the words of its button where it has one; the first ones are kept as pictures. */
  const LETTERS = [
    { name: 'invitation', button: 'Choose your password', kept: true },
    { name: 'invitation-four-companies', button: 'Choose your password', kept: true },
    { name: 'wrong-password', button: 'Change my password', kept: true },
    { name: 'purchase-order', kept: true },
    { name: 'wrong-password-long-name', button: 'Change my password' },
    { name: 'purchase-order-long-names' },
    { name: 'new-password', button: 'Choose a new password' },
    { name: 'authenticator-reset' },
    { name: 'password-changed' },
    { name: 'password-chosen-from-a-link' },
    { name: 'authenticator-set-up' },
    { name: 'new-backup-codes' },
    { name: 'code-used-twice' },
  ] as const;

  for (const { name, ...about } of LETTERS) {
    const button = 'button' in about ? about.button : undefined;
    test(`the ${name.replaceAll('-', ' ')}, at 640 and 400 px`, async ({ page }) => {
      const letter = (await letters())[name];
      for (const width of [640, 400]) {
        await open(page, letter, width);
        await expect(page.getByRole('heading', { level: 1 })).toHaveCount(1);
        await expect(page.getByRole('link')).toHaveCount(button === undefined ? 0 : 1);
        if (button !== undefined) {
          await expect(page.getByRole('link', { name: button })).toBeVisible();
        }
        await expectNoAxeViolations(page);
        if ('kept' in about) await snap(page, `mail-${name}-${String(width)}`);
      }
    });

    test(`the ${name.replaceAll('-', ' ')} fits 320 px, with letters twice the size too`, async ({
      page,
    }) => {
      const letter = (await letters())[name];
      await open(page, letter, 320);
      expect(await pastTheEdge(page)).toBeLessThanOrEqual(0);
      if (button !== undefined) {
        const box = await page.getByRole('link').boundingBox();
        expect(box?.height).toBeGreaterThanOrEqual(44);
      }
      // As a mail program with its own larger text does: every size twice, the page as wide.
      await page.evaluate(() => {
        for (const part of document.querySelectorAll<HTMLElement>('[style*="font-size"]')) {
          part.style.fontSize = `${String(parseFloat(part.style.fontSize) * 2)}px`;
        }
      });
      expect(await pastTheEdge(page)).toBeLessThanOrEqual(0);
    });
  }

  test('stays light in a dark mail program', async ({ page }) => {
    await page.emulateMedia({ colorScheme: 'dark' });
    await open(page, (await letters()).invitation, 640);
    await expect(page.locator('body')).toHaveCSS('background-color', 'rgb(255, 255, 255)');
  });
});

test.describe('the wrong-password email’s button', () => {
  test.use(signedOut);

  test('leads through the sign-in to the page where the password is changed', async ({ page }) => {
    await page.setContent((await letters())['wrong-password'].html ?? '');
    const address = await page
      .getByRole('link', { name: 'Change my password' })
      .getAttribute('href');
    const { pathname, search } = new URL(address ?? '');
    // The email says the real site; the journey opens the same page of the app it runs.
    await page.goto(`${pathname}${search}`);
    // For whoever is locked out or has forgotten the password, by the words the email names.
    const forgot = page.getByRole('link', { name: 'Forgot your password?' });
    await expect(forgot).toHaveAttribute('href', '/forgot-password');
    await page.getByLabel('Email').fill(emailFor('teleCaller'));
    await page.getByLabel('Password', { exact: true }).fill(E2E_PASSWORD);
    await waitForBotCheck(page);
    await page.getByRole('button', { name: 'Sign in' }).click();
    await page.waitForURL(
      (url) => url.pathname === '/settings/profile' && url.hash === '#change-password',
    );
    await expect(page.getByRole('heading', { name: 'Password', exact: true })).toBeVisible();
    // Signed in already, the same button goes straight there.
    await page.goto(`${pathname}${search}`);
    await page.waitForURL(
      (url) => url.pathname === '/settings/profile' && url.hash === '#change-password',
    );
  });
});
