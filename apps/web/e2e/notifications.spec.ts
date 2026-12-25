import type { Browser, Page, Route } from '@playwright/test';
import {
  accountButton,
  expect,
  expectNoAxeViolations,
  hydrated,
  projectName,
  signedInAs,
  snap,
  test,
} from './support/fixtures';
import { SNAPSHOT_LEADS, storageStatePath, type ProjectName } from './support/users';

/** The one project that marks all of the shared tele-caller's notices read. */
const MARK_ALL_PROJECT: ProjectName = 'desktop-light';

// Notifications (PRD RPT-04, docs/03-roadmap-appendix/phase1.md §8.1): a lead a team lead gives a tele-caller
// reaches her bell and opens from the notification centre; a possible duplicate of her own
// customer does the same; and she sets her notifications. Without a queue the app delivers each
// update to the notify worker in its own process right after the change is saved.

/** A mobile number no earlier run used, typed the way a caller types it. */
function freshMobile(): string {
  const digits = `9${String(Math.floor(Math.random() * 1e9)).padStart(9, '0')}`;
  return `${digits.slice(0, 5)} ${digits.slice(5)}`;
}

async function addLead(
  page: Page,
  lead: { name: string; mobile: string; line: string },
): Promise<void> {
  await page.goto('/leads/new');
  await expect(page.getByRole('heading', { name: 'Add a lead', level: 1 })).toBeVisible();
  await page.getByLabel('Customer name').fill(lead.name);
  await page.getByLabel('Mobile number').fill(lead.mobile);
  const company = page.getByLabel('Company', { exact: true });
  if (await company.isVisible()) await company.selectOption({ label: 'Shakti Supreme' });
  await page.getByLabel('Line of business').selectOption({ label: lead.line });
  await page.getByLabel('Type of customer').selectOption({ label: 'Farm' });
  await page.getByRole('button', { name: 'Save lead' }).click();
  await expect(page.getByText(`Lead saved for ${lead.name}.`)).toBeVisible({ timeout: 30_000 });
}

/** The bell, once it counts at least one unread notice; the page is read again until it does. */
async function bellWithUnread(page: Page) {
  const bell = page.getByRole('button', { name: /^Notifications, (\d+|more than 99) unread$/ });
  await expect(async () => {
    await page.reload();
    await expect(bell).toBeVisible({ timeout: 2_000 });
  }).toPass({ timeout: 30_000 });
  return bell;
}

/** The notification centre, opened from the bell. */
async function openCentre(page: Page) {
  const bell = await bellWithUnread(page);
  await bell.click();
  const centre = page.getByRole('dialog', { name: 'Notifications' });
  await expect(centre).toBeVisible();
  return centre;
}

async function asTeleCaller(browser: Browser): Promise<Page> {
  const context = await browser.newContext({ storageState: storageStatePath('teleCaller') });
  return context.newPage();
}

test.describe('a lead given to a tele-caller', () => {
  test.use(signedInAs('teamLead'));

  test('reaches her bell, and she opens the lead from the notification centre', async ({
    page,
    browser,
  }) => {
    test.slow();
    const name = `Bhagirath Meena ${String(Date.now()).slice(-6)}`;
    await addLead(page, { name, mobile: freshMobile(), line: 'Farmer Pumps' });

    // The team lead hands the new lead to the tele-caller from the board.
    await page.goto('/leads/board?pipeline=farmer_pumps');
    await page.getByRole('button', { name: `Actions for ${name}` }).click();
    await page.getByRole('menuitem', { name: 'Assign to someone' }).click();
    const dialog = page.getByRole('dialog', { name: `Assign ${name}` });
    await dialog.getByLabel('Person').selectOption({ label: 'Neha Saini' });
    await dialog.getByRole('button', { name: 'Assign lead' }).click();
    await expect(page.getByText(`${name} is now with Neha Saini.`)).toBeVisible();

    const caller = await asTeleCaller(browser);
    await caller.goto('/home');
    const centre = await openCentre(caller);
    const notice = centre.getByRole('listitem').filter({ hasText: name }).first();
    await expect(notice.getByRole('link', { name: 'A lead was given to you' })).toBeVisible();
    // New, with the company and one button that marks it read.
    await expect(notice).toContainText('Shakti Supreme');
    await expect(
      notice.getByRole('button', { name: `Mark as read: A lead was given to you, ${name}` }),
    ).toBeVisible();
    await expectNoAxeViolations(caller, { include: '[role="dialog"]' });

    await notice.getByRole('link', { name: 'A lead was given to you' }).click();
    await expect(caller).toHaveURL(/\/customers\/[0-9a-f-]+\?company=1$/);
    await expect(caller.getByRole('heading', { name, level: 1 })).toBeVisible();
    await caller.context().close();
  });
});

test.describe('notices as a tele-caller', () => {
  test.use(signedInAs('teleCaller'));

  test('a possible duplicate of her customer reaches the centre, and she marks it read', async ({
    page,
  }) => {
    test.slow();
    const name = `Sohan Lal Gurjar ${String(Date.now()).slice(-6)}`;
    const mobile = freshMobile();
    await addLead(page, { name, mobile, line: 'Farmer Pumps' });
    // The same number for another line of business: a second customer, put forward as a duplicate.
    await addLead(page, { name, mobile, line: 'Residential Rooftop' });

    const centre = await openCentre(page);
    const notice = centre
      .getByRole('listitem')
      .filter({
        has: page.getByRole('link', { name: 'A customer or lead of yours may be a duplicate' }),
      })
      .filter({ hasText: name })
      .first();
    await expect(notice).toBeVisible();
    // By keyboard: the notice moves to Earlier, and the focus stays in the list.
    const mark = notice.getByRole('button', {
      name: `Mark as read: A customer or lead of yours may be a duplicate, ${name}`,
    });
    await mark.press('Enter');
    await expect(mark).toHaveCount(0);
    await expect(
      centre
        .getByRole('region', { name: 'Earlier' })
        .getByRole('listitem')
        .filter({ hasText: name }),
    ).not.toHaveCount(0);
    await expect(centre.getByRole('listitem').locator(':focus')).toHaveCount(1);
    // No screenshot here: the centre lists whatever the other journeys left, so its height and its
    // Mark all as read button change from run to run. The snapshot caller's centre is compared at
    // the end of this file.
    await expectNoAxeViolations(page, { include: '[role="dialog"]' });
  });

  test('she chooses which notices reach her, and her quiet hours', async ({ page }) => {
    await page.goto('/settings/notifications');
    await expect(
      page.getByRole('heading', { name: 'Notification settings', level: 1 }),
    ).toBeVisible();
    // No alert keys locally: the page says alerts are not set up, and notices still arrive.
    await expect(page.getByText('Alerts are not set up yet.')).toBeVisible();

    const pushCall = page.getByRole('checkbox', {
      name: 'Send “A call of yours is due” as an alert',
    });
    const showCall = page.getByRole('checkbox', {
      name: 'Show “A call of yours is due” under the bell',
    });
    await expect(showCall).toBeChecked();
    // Only the kinds she can be told of, in two groups: no e-way bill, purchase order or project.
    await expect(
      page.getByRole('rowheader', { name: /e-way bill|purchase order|project/i }),
    ).toHaveCount(0);
    await expect(page.getByRole('rowheader', { name: 'Leads and calls' })).toBeVisible();
    await expect(page.getByRole('rowheader', { name: 'Quotes and orders' })).toBeVisible();
    // On a phone the whole of a box's place can be pressed.
    if (projectName() === 'phone') {
      const place = await showCall.locator('xpath=..').boundingBox();
      expect(Math.min(place?.width ?? 0, place?.height ?? 0)).toBeGreaterThanOrEqual(44);
    }
    // An earlier run's choice, put back, so that this one is a change.
    if (!(await pushCall.isChecked())) {
      await pushCall.check();
      await page.getByRole('button', { name: 'Save settings' }).click();
      await expect(page.getByText('Your notification settings are saved.')).toBeVisible();
      await page.reload();
    }
    await pushCall.uncheck();
    await expect(
      page.getByText(/^\d+ changes? not saved$/).filter({ visible: true }),
    ).toBeVisible();
    // Typed as people write it, and shown on the 24-hour clock whatever the device shows.
    await page.getByLabel('Quiet from').fill('2200');
    await page.getByLabel('Quiet until').fill('7');
    await page.getByRole('button', { name: 'Save settings' }).click();
    await expect(page.getByText('Your notification settings are saved.')).toBeVisible();

    await page.reload();
    await expect(pushCall).not.toBeChecked();
    await expect(showCall).toBeChecked();
    await expect(page.getByLabel('Quiet from')).toHaveValue('22:00');
    await expect(page.getByLabel('Quiet until')).toHaveValue('07:00');
    await expectNoAxeViolations(page);
    await snap(page, 'notification-settings');

    // What is no time is said under its box, which has the focus.
    await page.getByLabel('Quiet until').fill('25:00');
    await page.getByRole('button', { name: 'Save settings' }).click();
    await expect(page.getByText('Type a time such as 21:30 or 08:00.')).toBeVisible();
    await expect(page.getByLabel('Quiet until')).toBeFocused();
    await expectNoAxeViolations(page);

    // Changes not saved are asked about before they are left, and Undo puts them back.
    if (projectName() !== 'phone') {
      await page.getByRole('link', { name: 'Leads', exact: true }).click();
      const ask = page.getByRole('dialog', { name: 'Leave without saving?' });
      await ask.getByRole('button', { name: 'Keep editing' }).click();
      await expect(ask).toHaveCount(0);
    }
    await page.getByRole('button', { name: 'Undo changes' }).click();
    await expect(page.getByLabel('Quiet until')).toHaveValue('07:00');
    // Quiet hours of one time only are refused in plain words.
    await page.getByLabel('Quiet until').fill('');
    await page.getByRole('button', { name: 'Save settings' }).click();
    await expect(
      page.getByText('Enter both quiet hours times, or leave both empty for no quiet hours.'),
    ).toBeVisible();
  });

  test("the person's menu opens the notification settings", async ({ page }) => {
    await page.goto('/home');
    await (await accountButton(page)).click();
    await page.getByRole('menuitem', { name: 'Notification settings' }).click();
    await expect(page).toHaveURL(/\/settings\/notifications$/);
  });
});

test.describe('all notices read at once, as a store manager', () => {
  test.use(signedInAs('storeManager'));

  test('marks every unread notice read', async ({ page }) => {
    // Every project signs in as the same store manager, so one project alone marks all of his
    // notices read; no other journey reads his notices.
    test.skip(projectName() !== MARK_ALL_PROJECT, 'marked read once, in one project');
    test.slow();
    const name = `Mangal Singh ${String(Date.now()).slice(-6)}`;
    const mobile = freshMobile();
    await addLead(page, { name, mobile, line: 'Farmer Pumps' });
    await addLead(page, { name, mobile, line: 'Residential Rooftop' });

    const centre = await openCentre(page);
    await expect(centre.getByRole('region', { name: 'New' })).toBeVisible();
    await centre.getByRole('button', { name: 'Mark all as read' }).click();
    await expect(page.getByText('All notices are marked as read.')).toBeVisible();
    await expect(centre.getByText('You have read them all.')).toBeVisible();
    await expect(centre.getByRole('button', { name: /^Mark/ })).toHaveCount(0);
    await page.keyboard.press('Escape');
    // The focus is back on the bell, which counts none.
    await expect(page.getByRole('button', { name: 'Notifications', exact: true })).toBeFocused();
  });
});

// The picture of the notification centre: the snapshot caller's own, whose three notices the seed
// writes (a team lead gave her each of her leads) and leaves unread on every run. No journey writes
// notices in that company or reads hers.
test.describe('the notification centre of the snapshot company’s caller', () => {
  test.use(signedInAs('snapshotCaller'));

  test('lists the leads she was given, not read yet', async ({ page }) => {
    await page.goto('/home');
    const bell = page.getByRole('button', { name: 'Notifications, 3 unread' });
    await expect(bell).toBeVisible();
    await bell.click();
    const centre = page.getByRole('dialog', { name: 'Notifications' });
    await expect(centre).toBeVisible();
    for (const lead of SNAPSHOT_LEADS) {
      await expect(
        centre
          .getByRole('region', { name: 'New' })
          .getByRole('listitem')
          .filter({ hasText: lead.name }),
      ).toBeVisible();
    }
    await expectNoAxeViolations(page, { include: '[role="dialog"]' });
    await snap(page, 'notification-centre', {
      mask: [
        page.getByText(/\b20\d\d\b/),
        page.locator('time'),
        // Home's day and its lines tell the hour the seed ran.
        page.getByRole('group', { name: 'Today, hour by hour' }),
        page.getByText(/ at \d\d:\d\d\.$/),
      ],
    });
  });
});

test.describe('what the bell holds for a role', () => {
  test.describe('as HR Admin', () => {
    test.use(signedInAs('hrAdmin'));

    test('says that no notice is for the role, in the centre and in the settings', async ({
      page,
    }) => {
      const none =
        'No notice we send today is for your role. Your own screens show what waits for you.';
      await page.goto('/home');
      await (await hydrated(page.getByRole('button', { name: /^Notifications/ }))).click();
      const centre = page.getByRole('dialog', { name: 'Notifications' });
      await expect(centre.getByText(none)).toBeVisible();
      await expect(centre.getByRole('link', { name: 'Choose your notices' })).toHaveCount(0);
      await expectNoAxeViolations(page, { include: '[role="dialog"]' });
      await page.goto('/settings/notifications');
      await expect(page.getByText('No notice is sent to you yet')).toBeVisible();
      await expect(page.getByRole('checkbox')).toHaveCount(0);
      await expectNoAxeViolations(page);
    });
  });

  test.describe('as Accounts', () => {
    test.use(signedInAs('accounts'));

    test('says what will come, and offers its one kind alone', async ({ page }) => {
      await page.goto('/settings/notifications');
      await expect(page.getByRole('checkbox')).toHaveCount(2);
      await expect(
        page.getByRole('checkbox', {
          name: "Send “An order's payments could not be planned” as an alert",
        }),
      ).toBeVisible();
    });
  });

  test.describe('with no signal', () => {
    test.use(signedInAs('teleCaller'));

    test('says that the notices could not be read, never that there are none', async ({ page }) => {
      await page.goto('/leads');
      const bell = await hydrated(page.getByRole('button', { name: /^Notifications/ }));
      // The centre's own code first, so that only what it asks for is lost.
      await bell.click();
      const centre = page.getByRole('dialog', { name: 'Notifications' });
      await expect(centre).toBeVisible();
      await page.keyboard.press('Escape');
      const lose = (route: Route) =>
        route.request().method() === 'POST' ? route.abort() : route.fallback();
      await page.route('**/leads', lose);
      await page.reload();
      await (await hydrated(bell)).click();
      const failed = centre.getByRole('alert');
      await expect(failed).toContainText("We couldn't show your notices");
      await expect(failed).toContainText('The answer did not arrive');
      await expect(centre.getByText('No notices')).toHaveCount(0);
      await expectNoAxeViolations(page, { include: '[role="dialog"]' });
      await page.unroute('**/leads', lose);
      await failed.getByRole('button', { name: 'Try again' }).click();
      await expect(failed).toHaveCount(0);
      await expect(centre.getByRole('link', { name: 'Choose your notices' })).toBeVisible();
    });
  });
});
