import type { Page } from '@playwright/test';
import {
  dataGrid,
  expect,
  expectNoAxeViolations,
  hydrated,
  projectName,
  savedMessagesGone,
  signedInAs,
  signedOut,
  snap,
  test,
} from './support/fixtures';
import { expectAllInSight } from './support/in-sight';
import { PRIVACY_JOURNEY, privacyJourneyOf } from './support/users';

// DP1's privacy rights (docs/runs/phase7/dp1-privacy-rights.md). The seed gives each project a
// customer of company 1 with one person, and two more whose persons are erased, made again after a
// run erased them (`e2e/setup/privacy.ts`). The Executive logs a case where the person asks to see
// their records, takes it in hand, prepares the copy (the worker builds it in the app's own
// process, as no queue is set up locally), downloads it and marks the case answered; logs an
// erasure, confirms it and reads what the law kept (DP1b: with the subsidy application of the
// customer's project), and is told first of a customer merged into another's; records an incident, when the Board was told,
// a step and the close; and saves RCREF's grievance officer, which the public notice shows, and
// reads the missing-officer notice of a company with none.
// The General Manager reads the register and a case and cannot change them. Anyone can read the
// privacy notice, linked from the landing and sign-in pages.

const REGISTER = `/admin/privacy?company=${String(PRIVACY_JOURNEY.entityId)}`;

/** Logs a case about the person found by name, and opens its page. */
async function logCase(page: Page, kind: string, person: string, asked: string): Promise<void> {
  await page.goto(REGISTER);
  await expect(page.getByRole('heading', { name: 'Privacy cases', level: 1 })).toBeVisible();
  await (await hydrated(page.getByRole('button', { name: 'Log a case' }))).click();
  const dialog = page.getByRole('dialog', { name: 'Log a privacy case' });
  await dialog.getByLabel('They ask to').selectOption({ label: kind });
  await dialog.getByLabel('The person is').selectOption({ label: "A customer's person" });
  await dialog.getByLabel('Find the person').fill(person);
  await dialog.getByRole('button', { name: 'Find', exact: true }).click();
  await dialog.getByRole('radio', { name: new RegExp(person) }).check();
  await dialog.getByLabel('What they asked').fill(asked);
  await expectNoAxeViolations(page);
  await dialog.getByRole('button', { name: 'Log case' }).click();
  await expect(page.getByRole('heading', { name: kind, level: 1 })).toBeVisible();
  await expect(page.getByText(asked)).toBeVisible();
}

test.describe('as the Executive, privacy cases', () => {
  test.use(signedInAs('executive'));

  test('answers a person who asks to see their records with a masked copy they can download', async ({
    page,
  }) => {
    const j = privacyJourneyOf(projectName());
    const asked = `Sent a letter asking for everything we hold, ${String(Date.now()).slice(-6)}`;
    await logCase(page, 'See their records', j.person, asked);
    await expect(page.getByText('Waits for someone to start work on it')).toBeVisible();
    await expect(page.getByText('Start work on this case to prepare a copy.')).toBeVisible();
    await page.getByRole('button', { name: 'Start work' }).click();
    await expect(page.getByText('In progress', { exact: true })).toBeVisible();
    await (await hydrated(page.getByRole('button', { name: 'Prepare a copy' }))).click();
    // The worker builds the copy in the app's own process, often before the page has refreshed;
    // until it has, the page says it is being prepared and offers to check again.
    const downloadCopy = page.getByRole('button', { name: 'Download the copy' });
    await expect(async () => {
      if (await downloadCopy.isVisible()) return;
      await expect(page.getByRole('status').filter({ hasText: 'Being prepared' })).toBeVisible();
      await page.getByRole('button', { name: 'Check again' }).click();
      await expect(downloadCopy).toBeVisible({ timeout: 2_000 });
    }).toPass({ timeout: 30_000 });
    await expect(page.getByText('The copy is ready to send')).toBeVisible();
    await expect(page.getByText(/^People: 1 record$/)).toBeVisible();
    await expectNoAxeViolations(page);
    // Masked: each date (when it came, the day it is due, until when the copy downloads) and the
    // question's run-specific tail.
    await snap(page, 'privacy-case-copy-ready', {
      mask: [
        page.getByText(/Received \d/),
        page.getByText(/^Due by \d/),
        page.getByText(/^\d{2}-\d{2}-\d{4}$/),
        page.getByText(asked),
        page.getByText(/Ready to download until/),
      ],
    });
    const download = page.waitForEvent('download');
    await page.getByRole('button', { name: 'Download the copy' }).click();
    expect((await download).suggestedFilename()).toMatch(/^Records \d{2}-\d{2}-\d{4}\.zip$/);

    await page.getByRole('button', { name: 'Mark answered' }).click();
    const answer = page.getByRole('dialog', { name: 'Mark this case answered' });
    await answer
      .getByLabel('What they were told')
      .fill('We sent the copy of your records by email.');
    await answer.getByRole('button', { name: 'Mark answered' }).click();
    await expect(page.getByText('Answered', { exact: true })).toBeVisible();
    await expect(page.getByRole('button', { name: 'Mark answered' })).toHaveCount(0);
  });

  test('erases a person once confirmed, and shows what the law kept and why', async ({ page }) => {
    const j = privacyJourneyOf(projectName());
    await logCase(page, 'Erase their records', j.erasePerson, 'Asked on the phone to be forgotten');
    await page.getByRole('button', { name: 'Start work' }).click();
    await expect(page.getByRole('button', { name: 'Start work' })).toHaveCount(0);
    await savedMessagesGone(page);
    await (await hydrated(page.getByRole('button', { name: 'Erase their records' }))).click();
    const erase = page.getByRole('dialog', { name: "Erase this person's records" });
    await expect(erase.getByText("This can't be undone.")).toBeVisible();
    await expectNoAxeViolations(page);
    await snap(page, 'privacy-erase-dialog', { element: erase });
    await erase.getByRole('button', { name: 'Erase records' }).click();
    await expect(erase.getByText('Tick the box to confirm.')).toBeVisible();
    await erase.getByLabel("I understand the records can't be brought back.").check();
    await erase.getByRole('button', { name: 'Erase records' }).click();
    await expect(page.getByRole('heading', { name: 'What was kept, and why' })).toBeVisible();
    // The record of changes is always kept; DP1b: so is the subsidy application of the
    // customer's rooftop project, named with its reason.
    await expect(
      page.getByText(/^The record of who did what, without personal details: the law requires/),
    ).toBeVisible();
    await expect(
      page.getByText(
        'Subsidy applications, their steps and the papers sent to the electricity company: records the subsidy scheme asks us to keep',
      ),
    ).toBeVisible();
    await expect(page.getByText('Details erased', { exact: true })).toBeVisible();
    await expectNoAxeViolations(page);

    await page.getByRole('button', { name: 'Mark answered' }).click();
    const answer = page.getByRole('dialog', { name: 'Mark this case answered' });
    await answer
      .getByLabel('What they were told')
      .fill('Your records are erased; we keep only the record of changes the law requires.');
    await answer.getByRole('button', { name: 'Mark answered' }).click();
    await expect(page.getByText('Answered', { exact: true })).toBeVisible();
  });

  test('says that a customer merged into the person’s is erased too, before it is confirmed', async ({
    page,
  }) => {
    const j = privacyJourneyOf(projectName());
    await logCase(page, 'Erase their records', j.joinedPerson, 'Asked by letter to be forgotten');
    await page.getByRole('button', { name: 'Start work' }).click();
    await (await hydrated(page.getByRole('button', { name: 'Erase their records' }))).click();
    const erase = page.getByRole('dialog', { name: "Erase this person's records" });
    await expect(
      erase.getByText(
        "Another customer was merged into this person's customer. That customer's details are erased too.",
      ),
    ).toBeVisible();
    await expect(
      erase.getByText(
        "If a customer was merged by mistake, undo that merge on the customer's page first. It can't be undone after this.",
      ),
    ).toBeVisible();
    await expectNoAxeViolations(page);
    await erase.getByLabel("I understand the records can't be brought back.").check();
    await erase.getByRole('button', { name: 'Erase records' }).click();
    await expect(page.getByText('Details erased', { exact: true })).toBeVisible();
    await expect(page.getByText('2 customer records')).toBeVisible();

    await page.getByRole('button', { name: 'Mark answered' }).click();
    const answer = page.getByRole('dialog', { name: 'Mark this case answered' });
    await answer.getByLabel('What they were told').fill('Your records are erased.');
    await answer.getByRole('button', { name: 'Mark answered' }).click();
    await expect(page.getByText('Answered', { exact: true })).toBeVisible();
  });

  test('records an incident, when the Board was told, a step and its close', async ({ page }) => {
    const nature = `A price list with phone numbers went to a dealer, ${String(Date.now()).slice(-6)}`;
    await page.goto(`/admin/privacy/incidents?company=${String(PRIVACY_JOURNEY.entityId)}`);
    await expect(page.getByRole('heading', { name: 'Privacy incidents', level: 1 })).toBeVisible();
    await (await hydrated(page.getByRole('button', { name: 'Record incident' }))).click();
    const record = page.getByRole('dialog', { name: 'Record a privacy incident' });
    await record.getByLabel('Found at').fill('2026-11-02T10:30');
    await record.getByLabel('What happened').fill(nature);
    await record.getByLabel('Records affected').fill('12');
    await expectNoAxeViolations(page);
    await record.getByRole('button', { name: 'Record incident' }).click();
    await expect(page.getByRole('heading', { name: 'Privacy incident', level: 1 })).toBeVisible();
    await expect(page.getByText(nature)).toBeVisible();

    await page.getByRole('button', { name: 'Mark the Board as told' }).click();
    const told = page.getByRole('dialog', { name: 'When was the Board told?' });
    await told.getByLabel('Told at').fill('2026-11-03T09:00');
    await told.getByRole('button', { name: 'Save' }).click();
    await expect(page.getByRole('button', { name: 'Mark the Board as told' })).toHaveCount(0);

    await page.getByRole('button', { name: 'More for this incident' }).click();
    await page.getByRole('menuitem', { name: 'Add step' }).click();
    const step = page.getByRole('dialog', { name: 'Add a step' });
    await step.getByLabel('What was done').fill('Asked the dealer to delete the list');
    await step.getByRole('button', { name: 'Add step' }).click();
    await expect(page.getByText('Asked the dealer to delete the list')).toBeVisible();

    // The people affected are still to be told, so the close stands under More.
    await page.getByRole('button', { name: 'More for this incident' }).click();
    await page.getByRole('menuitem', { name: 'Close incident' }).click();
    const close = page.getByRole('dialog', { name: 'Close this incident' });
    await close.getByLabel('What was done').fill('The dealer confirmed the list is deleted');
    await close.getByRole('button', { name: 'Close incident' }).click();
    await expect(page.getByText('Closed', { exact: true })).toBeVisible();
    await expectNoAxeViolations(page);

    await page.getByRole('link', { name: 'All incidents' }).click();
    await expect(dataGrid(page, 'Privacy incidents')).toBeVisible();
    await expectNoAxeViolations(page);
  });

  test('saves RCREF’s grievance officer, whom the privacy notice shows, and tells of a company with none', async ({
    page,
  }) => {
    const { contactCompany, officer, noOfficerCompany } = PRIVACY_JOURNEY;
    // A company with no officer named: the register says so, and offers to add one.
    await page.goto(`/admin/privacy?company=${String(noOfficerCompany.entityId)}`);
    await expect(
      page.getByText(`${noOfficerCompany.name} has not named its grievance officer yet`),
    ).toBeVisible();
    await expect(page.getByRole('button', { name: 'Add grievance officer' })).toBeVisible();
    // Every company and every view of its cases, on the smallest phone too.
    for (const name of ['Company', 'Which cases']) {
      await expectAllInSight(page, page.getByRole('navigation', { name, exact: true }));
    }

    // RCREF's officer, saved again unchanged (the seed set it), so the landing page stays the same.
    await page.goto(`/admin/privacy?company=${String(contactCompany.entityId)}`);
    await (await hydrated(page.getByRole('button', { name: 'Change' }))).click();
    const dialog = page.getByRole('dialog', { name: 'Grievance officer' });
    await expect(dialog.getByLabel('Name')).toHaveValue(officer.name);
    await dialog.getByLabel('Name').fill(officer.name);
    await dialog.getByLabel('Email').fill(officer.email);
    await dialog.getByLabel('Phone').fill('98765 43210');
    await expectNoAxeViolations(page);
    await dialog.getByRole('button', { name: 'Save' }).click();
    await expect(
      page.getByText(new RegExp(`^${officer.name}, ${officer.email}, \\+91 98765 43210`)),
    ).toBeVisible();
    // The saved notice fades in over the page, which axe would measure mid-fade: the check waits
    // for it to show and then to close (re-check R2).
    await expect(page.getByText('Grievance officer saved.')).toBeVisible();
    await expect(page.locator('[data-sonner-toast]')).toHaveCount(0, { timeout: 30_000 });
    await expectNoAxeViolations(page);

    await page.goto('/privacy');
    await expect(page.getByRole('heading', { name: 'Grievance officers' })).toBeVisible();
    const shown = page
      .getByRole('listitem')
      .filter({ has: page.getByText(contactCompany.name, { exact: true }) });
    await expect(shown.getByText(officer.name)).toBeVisible();
    await expect(shown.getByRole('link', { name: officer.email })).toHaveAttribute(
      'href',
      `mailto:${officer.email}`,
    );
    await expect(shown.getByRole('link', { name: '+91 98765 43210' })).toHaveAttribute(
      'href',
      'tel:+919876543210',
    );
  });
});

test.describe('as the General Manager, privacy cases', () => {
  test.use(signedInAs('gm'));

  test('reads the register and a case, and changes neither', async ({ page }) => {
    await page.goto(REGISTER);
    await expect(page.getByRole('heading', { name: 'Privacy cases', level: 1 })).toBeVisible();
    const views = page.getByRole('navigation', { name: 'Which cases' });
    await views.getByRole('link', { name: /^All \d+$/ }).click();
    await expect(views.getByRole('link', { name: /^All \d+$/ })).toHaveAttribute(
      'aria-current',
      'page',
    );
    const grid = dataGrid(page, 'Privacy cases');
    await expect(grid).toBeVisible();
    await expect(page.getByRole('button', { name: 'Log a case' })).toHaveCount(0);
    await expect(page.getByRole('button', { name: /grievance officer|^Change$/ })).toHaveCount(0);
    await expectNoAxeViolations(page);
    // The seed's case of company 1 is always there to open.
    await grid.getByRole('link').first().click();
    await expect(page.getByRole('link', { name: 'All cases' })).toBeVisible();
    await expect(page.getByRole('button', { name: 'Start work' })).toHaveCount(0);
    await expect(page.getByRole('button', { name: 'Refuse' })).toHaveCount(0);
    await expect(page.getByRole('button', { name: 'Mark answered' })).toHaveCount(0);
    await expectNoAxeViolations(page);
  });
});

test.describe('the privacy notice', () => {
  test.use(signedOut);

  test('is public, linked from the landing and sign-in pages', async ({ page }) => {
    await page.goto('/');
    await page.getByRole('link', { name: 'Privacy notice' }).click();
    await expect(page.getByRole('heading', { name: 'Privacy notice', level: 1 })).toBeVisible();
    for (const heading of [
      'What we collect',
      'Who sees it',
      'How long we keep it',
      'Your rights',
    ]) {
      await expect(
        page.getByRole('heading', { name: heading, level: 2, exact: true }),
      ).toBeVisible();
    }
    await expectNoAxeViolations(page);
    // The seed's officer of RCREF is always the one shown, so nothing is masked.
    await snap(page, 'privacy-notice');

    await page.goto('/sign-in');
    await page.getByRole('link', { name: 'Privacy notice' }).click();
    await expect(page).toHaveURL(/\/privacy$/);
  });
});
