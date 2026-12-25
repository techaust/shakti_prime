import type { Locator, Page, Route } from '@playwright/test';
import { readdirSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import {
  expect,
  expectNoAxeViolations,
  openPhoneMenu,
  projectName,
  showCompany,
  signedInAs,
  snap,
  test,
} from './support/fixtures';
import { storageStatePath } from './support/users';

// HP1 in-app help, feedback and the guides per role (docs/03-roadmap-appendix/phase7.md §4): Help
// in the top bar and the `?` key open the help of the screen a person is on, in both themes; a
// link in it opens another screen; feedback sent from it reaches the Executive's notification
// centre with its words; a person downloads their role's one-page guide; and every guide prints
// light on one A4 page.

/**
 * The help panel, opened with the top bar's Help button, or on a phone, whose top bar has no room
 * for it, with "Help for this screen" in the menu's sheet.
 */
async function openHelp(page: Page, title: string) {
  if (projectName() === 'phone') {
    const menu = await openPhoneMenu(page);
    await menu.getByRole('button', { name: 'Help for this screen' }).click();
  } else {
    await page.getByRole('button', { name: 'Help', exact: true }).click();
  }
  const panel = page.getByRole('dialog', { name: title });
  await expect(panel).toBeVisible();
  // The help is read when the panel opens; its first heading shows once it has arrived.
  await expect(panel.getByRole('heading', { level: 3 }).first()).toBeVisible();
  return panel;
}

/**
 * Presses a key until what it opens shows: a key pressed before the screen's own code has started
 * in the browser does nothing (as converting.spec.ts presses its keys).
 */
async function pressUntil(page: Page, key: string, until: () => Promise<void>): Promise<void> {
  await expect(async () => {
    await page.locator('body').press(key);
    await until();
  }).toPass({ timeout: 15_000 });
}

test.describe('the help panel', () => {
  test.use(signedInAs('teleCaller'));

  test('opens the help of the screen from Help and from the ? key, in both themes', async ({
    page,
  }) => {
    await page.goto('/calling');
    const panel = await openHelp(page, 'Calling');
    await expect(panel.getByRole('heading', { name: 'How to work the list' })).toBeVisible();
    await expect(panel.getByRole('button', { name: 'Send feedback' })).toBeVisible();
    await expect(panel.getByRole('button', { name: 'Get your guide' })).toBeVisible();
    // Radix keeps focus in the open panel and hides the page behind it, so the panel is checked.
    await expectNoAxeViolations(page, { include: '[role="dialog"]' });
    // The screen's help alone: a full-page picture showed the queue and the activity other
    // journeys write, with its times, below the panel; and the panel, as tall as the screen, is
    // pictured on a screen grown to the page's height, with the masks of the page's changing parts
    // across it.
    const help = panel.locator(':scope > div', {
      has: page.getByRole('heading', { name: 'How to work the list' }),
    });
    await snap(page, 'help-panel', { element: help });
    await page.keyboard.press('Escape');
    await expect(panel).toBeHidden();
    // The focus is back on what opened the help.
    await expect(
      page.getByRole('button', { name: projectName() === 'phone' ? 'Menu' : 'Help', exact: true }),
    ).toBeFocused();

    // The ? key opens the help of the screen the person is on now.
    await page.goto('/leads');
    await expect(page.getByRole('heading', { name: 'Leads', level: 1 })).toBeVisible();
    const leads = page.getByRole('dialog', { name: 'Leads' });
    await pressUntil(page, '?', () => expect(leads).toBeVisible({ timeout: 1_000 }));
    await expect(leads.getByRole('heading', { name: 'What you can do' })).toBeVisible();
    // A link in the help opens its screen and closes the panel.
    await leads.getByRole('link', { name: 'New lead' }).click();
    await expect(page).toHaveURL(/\/leads\/new$/);
    await expect(leads).toBeHidden();
  });

  test('prints the role guide through the render worker and opens it', async ({ page }) => {
    await page.goto('/home');
    const panel = await openHelp(page, 'Home');
    // Her own part of Home, and nothing about another role (F35).
    await expect(panel.getByText('Your calls due today', { exact: false })).toBeVisible();
    await expect(panel.getByText(/team's targets|Dealers' orders|The margin on jobs/)).toHaveCount(
      0,
    );
    // The guide's file is printed by the render worker (in the app when no queue is set up), then
    // opened at its signed address; the address is fetched here, since a browser without a PDF
    // viewer saves a PDF rather than showing it.
    const openGuide = async (from: Locator) => {
      await from.getByRole('button', { name: 'Get your guide' }).click();
      await expect(from.getByText('Your guide is ready.')).toBeVisible({ timeout: 45_000 });
      const signed = page
        .context()
        .waitForEvent('request', (r) => r.url().includes('/api/v1/files/local/'));
      const opened = page.waitForEvent('popup');
      await from.getByRole('button', { name: 'Open guide' }).click();
      const tab = await opened;
      const address = (await signed).url();
      await tab.close();
      return address;
    };
    const address = await openGuide(panel);
    const pdf = await page.request.get(address);
    expect(pdf.status()).toBe(200);
    expect(pdf.headers()['content-type']).toBe('application/pdf');
    expect((await pdf.body()).subarray(0, 5).toString('latin1')).toBe('%PDF-');

    // Asked for again, the unchanged guide is the same stored file.
    await page.goto('/home');
    const again = await openGuide(await openHelp(page, 'Home'));
    const samePdf = await page.request.get(again);
    expect(await samePdf.body()).toEqual(await pdf.body());
  });

  test('offers the guide again when the file it had ready no longer opens', async ({ page }) => {
    await page.goto('/home');
    const panel = await openHelp(page, 'Home');
    const get = panel.getByRole('button', { name: 'Get your guide' });
    const open = panel.getByRole('button', { name: 'Open guide' });
    await get.click();
    await expect(open).toBeVisible({ timeout: 45_000 });

    // The opening is refused, as when a colleague's print of a changed guide replaced this file.
    await page.route('**/home', (route) =>
      route.request().method() === 'POST' ? route.abort() : route.fallback(),
    );
    await open.click();
    await expect(get).toBeVisible();
    await expect(open).toHaveCount(0);
    await expect(panel.getByText('Your guide is ready.')).toHaveCount(0);
    await expect(panel.getByRole('alert')).toBeVisible();

    // Asked for again, it is ready and the old failure is no longer shown.
    await page.unroute('**/home');
    await get.click();
    await expect(open).toBeVisible({ timeout: 45_000 });
    await expect(panel.getByRole('alert')).toHaveCount(0);
  });
});

test.describe('the top bar on a phone', () => {
  test.use(signedInAs('executive'));
  test.beforeEach(() => {
    test.skip(projectName() !== 'phone', 'the top bar keeps its Help button on md and wider');
  });

  test('fits the screen with every button of an Executive, and Help opens from the menu', async ({
    page,
  }) => {
    await page.goto('/home');
    await showCompany(page, 'All companies');
    // The company switcher, Search, Agent Inbox and the bell: the page is no
    // wider than the screen, so nothing scrolls sideways and a dialog opens in its middle.
    await expect(page.getByRole('button', { name: 'Help', exact: true })).toBeHidden();
    const widths = await page.evaluate(() => ({
      page: document.documentElement.scrollWidth,
      screen: window.innerWidth,
    }));
    expect(widths.page).toBe(widths.screen);
    const panel = await openHelp(page, 'Home');
    await expect(panel.getByRole('button', { name: 'Send feedback' })).toBeVisible();
    await page.keyboard.press('Escape');
    await expect(panel).toBeHidden();
  });
});

test.describe('the ? key on Converting', () => {
  test.use(signedInAs('converter'));

  test('lists the workspace keys there, as before, and Help still opens the help', async ({
    page,
  }) => {
    test.skip(projectName() === 'phone', 'a phone has no keys, so it shows no list of them');
    await page.goto('/converting');
    // The open lead's name is the page's heading.
    await expect(page.getByRole('heading', { level: 1 })).toBeVisible();
    // The workspace's own list of keys opens, and the help panel does not.
    await pressUntil(page, '?', () =>
      expect(page.getByText('Show or hide this list', { exact: true })).toBeVisible({
        timeout: 1_000,
      }),
    );
    await expect(page.getByRole('dialog', { name: 'Converting' })).toHaveCount(0);
    const panel = await openHelp(page, 'Converting');
    // The panel does not say to press a key that does something else here (F39).
    const key = panel.getByText('Here the ? key shows the list of keys', { exact: false });
    // A phone has no keys, so its panel names none (P15).
    if (projectName() === 'phone') await expect(key).toBeHidden();
    else await expect(key).toBeVisible();
    await expect(panel.getByText('Press ? on any screen', { exact: false })).toHaveCount(0);
  });
});

test.describe('the help with no signal', () => {
  test.use(signedInAs('teleCaller'));

  test('says that it could not be shown, and reads it again', async ({ page }) => {
    await page.goto('/leads');
    const lose = (route: Route) =>
      route.request().method() === 'POST' ? route.abort() : route.fallback();
    await page.route('**/leads', lose);
    const panel = page.getByRole('dialog', { name: 'Help' });
    await pressUntil(page, '?', () => expect(panel).toBeVisible({ timeout: 1_000 }));
    const failed = panel.getByRole('alert');
    await expect(failed).toContainText("We couldn't show the help for this screen");
    await page.unroute('**/leads', lose);
    await failed.getByRole('button', { name: 'Try again' }).click();
    await expect(panel.getByRole('heading', { name: 'What you can do' })).toBeVisible();
    await expect(failed).toHaveCount(0);
  });
});

test.describe('a role with no guide', () => {
  test.use(signedInAs('hrAdmin'));

  test('sees the help and the feedback form, and is told that there is no guide yet', async ({
    page,
  }) => {
    await page.goto('/hr/people');
    const panel = await openHelp(page, 'Staff');
    await expect(panel.getByRole('button', { name: 'Send feedback' })).toBeVisible();
    await expect(panel.getByRole('button', { name: 'Get your guide' })).toHaveCount(0);
    await expect(
      panel.getByText('There is no one-page guide for your role yet.', { exact: false }),
    ).toBeVisible();
    await expectNoAxeViolations(page, { include: '[role="dialog"]' });
  });
});

test.describe('feedback from the help panel', () => {
  test.use(signedInAs('teleCaller'));

  test('reaches the Executive in the notification centre, with its words and its screen', async ({
    page,
    browser,
  }) => {
    test.slow();
    const words = `The filters are hard to find on a phone, run ${String(Date.now()).slice(-6)}`;
    await page.goto('/leads');
    const panel = await openHelp(page, 'Leads');
    await panel.getByRole('button', { name: 'Send feedback' }).click();
    await expect(panel.getByText('Write your feedback before sending it.')).toBeVisible();
    await panel.getByLabel('Your feedback').fill(words);
    await panel.getByRole('button', { name: 'Send feedback' }).click();
    await expect(
      page.getByText('Thank you. Your feedback was sent to the Executives.'),
    ).toBeVisible();
    await expect(panel.getByLabel('Your feedback')).toHaveValue('');

    // No queue on this machine: the notify worker runs in the app right after the feedback is kept.
    const context = await browser.newContext({ storageState: storageStatePath('executive') });
    const exec = await context.newPage();
    await expect(async () => {
      await exec.goto('/home');
      await exec.getByRole('button', { name: /^Notifications/ }).click();
      const centre = exec.getByRole('dialog', { name: 'Notifications' });
      await expect(centre.getByText(words)).toBeVisible({ timeout: 3_000 });
    }).toPass({ timeout: 30_000 });
    const centre = exec.getByRole('dialog', { name: 'Notifications' });
    await expect(centre.getByText('From Neha Saini, about Leads').first()).toBeVisible();
    await context.close();
  });
});

/**
 * The role guides, by their Markdown files' names, as print-pages.ts writes them (`GUIDES` of
 * `@shakti/contracts`; registry.test.ts checks the folder against it). The spec does not import the
 * contracts' index, which loads a JSON file Playwright's loader refuses.
 */
const GUIDES = readdirSync(join(import.meta.dirname, '..', 'help', 'guides'))
  .filter((f) => f.endsWith('.md'))
  .map((f) => f.slice(0, -'.md'.length));

/** Pages in a PDF Chromium wrote: one `/Type /Page` object each (not `/Pages`). */
function pages(pdf: Buffer): number {
  return (pdf.toString('latin1').match(/\/Type\s*\/Page(?![a-zA-Z])/g) ?? []).length;
}

test.describe('the role guides in print (ADR 0009), light only', () => {
  test.beforeEach(() => {
    test.skip(projectName() !== 'desktop-light', 'printed documents are light only');
  });

  test('each guide prints on one A4 page', async ({ page: tab }) => {
    await tab.emulateMedia({ media: 'print', colorScheme: 'light' });
    expect(GUIDES.length).toBeGreaterThan(0);
    for (const guide of GUIDES) {
      const html = readFileSync(join(import.meta.dirname, '.print', `guide-${guide}.html`), 'utf8');
      await tab.setContent(html, { waitUntil: 'load' });
      await tab.evaluate(() => document.fonts.ready.then(() => undefined));
      const pdf = await tab.pdf({
        format: 'A4',
        printBackground: true,
        margin: { top: '15mm', right: '15mm', bottom: '18mm', left: '15mm' },
      });
      expect({ guide, pages: pages(pdf) }).toEqual({ guide, pages: 1 });
    }
    await tab.setViewportSize({ width: 794, height: 1123 });
    const html = readFileSync(
      join(import.meta.dirname, '.print', 'guide-tele-caller.html'),
      'utf8',
    );
    await tab.setContent(html, { waitUntil: 'load' });
    await tab.evaluate(() => document.fonts.ready.then(() => undefined));
    await expect(tab.getByRole('heading', { name: 'Guide for tele-callers' })).toBeVisible();
    await snap(tab, 'print-guide-tele-caller');
  });
});
