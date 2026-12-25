import type { Page } from '@playwright/test';
import {
  expect,
  expectNoAxeViolations,
  hydrated,
  signedInAs,
  snap,
  test,
} from './support/fixtures';
import { callingHours, setClocks } from './support/clock';
import {
  addLead,
  expectOpen,
  heldLine,
  openLead,
  outcomeButton,
  ownPhone,
  saveAnyway,
  sendHeld,
} from './support/lead-work';
import { historyOf } from './support/customers';

// T3 Click-to-dial (docs/03-roadmap-appendix/phase2.md §6.3, PRD TEL-01 and TEL-04) on the
// simulated provider the journeys' app uses when no Exotel account is set (nothing rings): the
// tele-caller adds their own phone on the profile, calls a lead of company 1 (whose calling
// numbers are seeded, seed.ts) from Calling with D, watches the call ring, go on
// the line and end on the page, and saves its outcome; outside calling hours the page names the
// broken rule, offers no Call and nothing is placed.
//
// Each test that dials first moves both clocks, the server's and the browser's, onto the run's line
// for its side of the calling hours (11 AM in India inside them, 10 PM outside them, at the run's
// start) on every run, whatever the wall clock says (e2e/support/clock.ts): the moved path is the
// one every run takes, so a run before 9:20 AM and one at noon take the same steps, and each test
// and retry starts after the calls the earlier ones placed (slice-integration §10).

const PHONE = '98000 00191';
/** The part of the page that says how the call goes. */
const area = (page: Page) => page.getByRole('region', { name: 'The call', exact: true });
/** Call, in the page's header. */
const callButton = (page: Page) => page.getByRole('button', { name: /^Call( D)?$/ });
/** How far the placed call is, with its time. */
const status = (page: Page) =>
  area(page)
    .getByRole('status')
    .filter({ has: page.getByLabel('Time on the call') });
const ended = (page: Page) =>
  area(page).getByText('The call has ended. Choose its result to save it.');
/** The calls among the last things that happened on the open lead. */
const calls = (page: Page) =>
  page.getByRole('list', { name: 'Last contact' }).getByText('Not reachable');

/** Opens Calling with this lead. */
async function openInWorkspace(page: Page, name: string): Promise<void> {
  await page.goto('/calling');
  await openLead(page, name);
}

/**
 * Saves the open lead's call as Not reachable with its key, without waiting out the ten seconds.
 * One called from `elsewhere` is asked about first; one called from the page is not.
 */
async function saveWithKey(page: Page, name: string, elsewhere = false): Promise<void> {
  await expect(outcomeButton(page)).toBeEnabled();
  await page.locator('body').press('3');
  if (elsewhere) await saveAnyway(page);
  await expect(heldLine(page, name)).toBeVisible();
  await sendHeld(page);
  await expect(page.getByText(/^Call saved\. /)).toBeVisible();
}

test.describe('click-to-dial as a tele-caller', () => {
  test.use(signedInAs('teleCaller'));
  // One after another: the tele-caller's dials share one person, and a second dial within a
  // minute of one still ringing is refused (`dial_in_progress`), so two at once would collide.
  test.describe.configure({ mode: 'default' });

  test('keeps a lead’s dialled call when another lead’s call is saved (T3 re-check 12)', async ({
    page,
    context,
  }) => {
    test.setTimeout(180_000);
    await setClocks(context, callingHours('inside'));
    await ownPhone(page, PHONE);
    const other = await addLead(page, 'Mohan Lal Jangid');
    const dialledLead = await addLead(page, 'Kamla Devi Saini');
    await openInWorkspace(page, dialledLead);
    await expect(callButton(page)).toBeEnabled();
    await page.keyboard.press('d');
    await expect(ended(page)).toBeVisible({ timeout: 30_000 });

    // Another lead's call is saved before this one is.
    await openLead(page, other);
    await expect(ended(page)).toHaveCount(0);
    // The call left behind is named, with the way back to it, until it has its result.
    const left = page.getByText(`The call with ${dialledLead} has no result yet.`);
    await expect(left).toBeVisible();
    await expectNoAxeViolations(page);
    await saveWithKey(page, other, true);

    // Back on the dialled lead, its call still waits for its outcome, and saves as itself.
    await expect(left).toBeVisible();
    await page.getByRole('button', { name: 'Open the lead' }).click();
    await expectOpen(page, dialledLead);
    await expect(left).toHaveCount(0);
    await expect(ended(page)).toBeVisible();
    await saveWithKey(page, dialledLead);
    await openLead(page, dialledLead);
    await expect(calls(page)).toHaveCount(1);
    await expect(page.getByText('This call is saved already.')).toHaveCount(0);
    await expect(ended(page)).toHaveCount(0);
    await expectNoAxeViolations(page);
  });

  test('refuses a phone that is not a mobile number on the profile', async ({ page }) => {
    await page.goto('/settings/profile');
    const section = page.locator('#dial-phone');
    const field = await hydrated(section.getByLabel('Your phone number'));
    await field.fill('12345');
    await section.getByRole('button', { name: 'Save numbers' }).click();
    await expect(
      section.getByText('Please check the phone number. Enter the 10-digit mobile number.'),
    ).toBeVisible();
    await expectNoAxeViolations(page);
  });

  test('calls a lead from the screen with D, saves the call with its time, and its recording plays', async ({
    page,
    context,
    browser,
  }) => {
    test.setTimeout(180_000);
    await setClocks(context, callingHours('inside'));
    await ownPhone(page, PHONE);
    const lead = await addLead(page, 'Bhagwati Devi Kumawat');
    await openInWorkspace(page, lead);

    await expect(area(page).getByText('Say this first:')).toBeVisible();
    await expect(area(page).getByText(/record ho sakti hai/)).toBeVisible();
    await expect(callButton(page)).toBeEnabled();
    await expectNoAxeViolations(page);

    await page.keyboard.press('d');
    await expect(status(page)).toContainText(/Ringing|Placing the call|On the line/);
    await expect(status(page)).toContainText('On the line', { timeout: 15_000 });
    await expect(callButton(page)).toBeDisabled();
    await expectNoAxeViolations(page);
    await expect(status(page)).toContainText('Call ended', { timeout: 15_000 });
    await expect(status(page)).toContainText('0:03');
    await expect(ended(page)).toBeVisible();
    await expectNoAxeViolations(page);
    await snap(page, 'call-bar-ended', { element: area(page) });

    // 3 is Not reachable: the call is saved as the provider reported it.
    await saveWithKey(page, lead);
    await openLead(page, lead);
    await expect(calls(page)).toHaveCount(1);

    // The page starts afresh, and the next call on the same lead saves as its own.
    await expect(status(page)).toHaveCount(0);
    await expect(ended(page)).toHaveCount(0);
    await expect(callButton(page)).toBeEnabled();
    await saveWithKey(page, lead, true);
    await expect(page.getByText('This call is saved already.')).toHaveCount(0);
    await openLead(page, lead);
    await expect(calls(page)).toHaveCount(2);
    const customer = await page
      .getByRole('link', { name: 'Everything so far' })
      .getAttribute('href');

    // An Executive hears the call's recording on the customer's page (the simulated provider
    // records every call): the address is the store's, which the page's policy lets play.
    const executive = await browser.newContext({
      storageState: signedInAs('executive').storageState,
    });
    try {
      const own = await executive.newPage();
      await own.goto(historyOf(customer));
      const play = own.getByRole('button', { name: 'Play recording' }).first();
      await (await hydrated(play)).click();
      const audio = own.getByLabel('Recording of the call').first();
      await expect(audio).toBeVisible();
      await expect
        .poll(() => audio.evaluate((el) => (el as HTMLAudioElement).readyState), {
          timeout: 15_000,
        })
        .toBeGreaterThan(0);
      expect(await audio.evaluate((el) => (el as HTMLAudioElement).error)).toBeNull();
      await expectNoAxeViolations(own);
    } finally {
      await executive.close();
    }
  });

  test('keeps counting a call on a phone whose clock runs hours fast', async ({
    page,
    context,
  }) => {
    test.setTimeout(180_000);
    // The browser's clock five hours ahead of the server's: the bar counts on the server's clock,
    // so it neither counts from the wrong moment nor stops reading the call after "three hours".
    await setClocks(context, callingHours('inside'), { deviceAheadMs: 5 * 3_600_000 });
    await ownPhone(page, PHONE);
    const lead = await addLead(page, 'Kesar Devi Meena');
    await openInWorkspace(page, lead);
    await expect(callButton(page)).toBeEnabled();
    await page.keyboard.press('d');
    const time = status(page).getByLabel('Time on the call');
    await expect(status(page)).toContainText(/Ringing|On the line|Call ended/, { timeout: 15_000 });
    // Seconds from the press, never the five hours the phone's clock adds.
    await expect(time).toHaveText(/^0:0\d$/);
    await expect(status(page)).toContainText('Call ended', { timeout: 15_000 });
    await expect(time).toHaveText('0:03');
    await saveWithKey(page, lead);
    await expect(status(page)).toHaveCount(0);
  });

  test('names the broken rule and places nothing outside calling hours', async ({
    page,
    context,
  }) => {
    await setClocks(context, callingHours('outside'));
    await ownPhone(page, PHONE);
    const lead = await addLead(page, 'Suresh Chand Gurjar');
    await openInWorkspace(page, lead);
    const why = area(page).getByText('This customer cannot be called now');
    await expect(why).toBeVisible();
    // Seen without scrolling, and beside the lead's name.
    await expect(why).toBeInViewport();
    await expect(
      area(page).getByText('It is outside calling hours. Calls can be made from 9 AM to 9 PM.'),
    ).toHaveCount(1);
    await expect(callButton(page)).toHaveCount(0);
    await page.keyboard.press('d');
    await expect(status(page)).toHaveCount(0);
    await expectNoAxeViolations(page);
  });
});
