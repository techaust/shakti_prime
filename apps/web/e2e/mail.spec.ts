import type { Page } from '@playwright/test';
import { expect, expectNoAxeViolations, projectName, snap, test } from './support/fixtures';
import { loadCatalogueAsModule } from './support/quote-pdf';

// The emails as a mail program shows them: the letters `src/auth/mail-copy.ts` writes, opened as
// pages. Their two forms are compared word by word in the unit tests; here they are looked at, on
// a wide and a narrow screen, with a long name and four companies, and with larger letters.

const SITE = 'https://shaktiprime.com';

/** The letters looked at, with fixed words: nothing reads the clock. */
async function letters() {
  loadCatalogueAsModule();
  const { passwordLinkMail } = await import('../src/auth/mail-copy');
  const link = {
    url: `${SITE}/api/auth/reset-password/one-time-link?callbackURL=%2Fset-password`,
    until: new Date('2026-12-24T05:50:00Z'),
    site: SITE,
  };
  return {
    invitation: passwordLinkMail(
      { ...link, user: { email: 'neha@example.com', name: 'Neha Saini' } },
      'invited',
      {
        invitedBy: 'Vikram Shekhawat',
        companies: [{ name: 'Shakti Supreme', role: 'tele_caller_lc' }],
      },
    ),
    'invitation-four-companies': passwordLinkMail(
      {
        ...link,
        user: {
          email: 'l@example.com',
          name: 'Lakshminarayanan-Venkatasubramanian Chandrasekharan',
        },
      },
      'invited',
      {
        invitedBy: 'Thiruvenkatanathapuram Padmanabhaswamy Krishnamurthy',
        companies: [
          { name: 'Shakti Supreme', role: 'tele_caller_cc' },
          { name: 'Shakti Motor Pumps', role: 'store_manager' },
          { name: 'Agro Solar Hub', role: 'tele_caller_cc' },
          { name: 'RCREF', role: 'project_manager' },
        ],
      },
    ),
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

  for (const name of ['invitation', 'invitation-four-companies'] as const) {
    test(`the ${name.replaceAll('-', ' ')}, at 640 and 400 px`, async ({ page }) => {
      const letter = (await letters())[name];
      for (const width of [640, 400]) {
        await open(page, letter, width);
        await expect(page.getByRole('link')).toHaveCount(1);
        await expect(page.getByRole('link', { name: 'Choose your password' })).toBeVisible();
        await expectNoAxeViolations(page);
        await snap(page, `mail-${name}-${String(width)}`);
      }
    });

    test(`the ${name.replaceAll('-', ' ')} fits 320 px, with letters twice the size too`, async ({
      page,
    }) => {
      const letter = (await letters())[name];
      await open(page, letter, 320);
      expect(await pastTheEdge(page)).toBeLessThanOrEqual(0);
      const button = await page.getByRole('link').boundingBox();
      expect(button?.height).toBeGreaterThanOrEqual(44);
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
