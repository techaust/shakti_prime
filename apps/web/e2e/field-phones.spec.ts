import type { Locator, Page } from '@playwright/test';
import {
  dataGrid,
  expect,
  expectNoAxeViolations,
  hydrated,
  projectName,
  showCompany,
  signedInAs,
  snap,
  test,
} from './support/fixtures';
import { FIELD_PHONES, lostPhoneOf, phoneColleagueOf, SNAPSHOT_COMPANY } from './support/users';

// F1 (docs/03-roadmap-appendix/phase4.md §6.4): Admin › Team members › Phones. An Executive signs a
// lost phone out of the field app; the phone's next call to the BOS is refused (mobile-auth.test.ts).
// fu-phone-empty (docs/07-security.md §2, Mobile): a Project Manager, from People › Phones, and an
// Executive have a lost phone emptied: the question, the order, its withdrawal, what the phone then
// says, and the entry in the register of privacy incidents, which says by itself when it is empty.

type LostPhone = ReturnType<typeof lostPhoneOf>;

/** The phone asks, or says that it is empty, as the app does. */
async function phoneAsks(
  page: Page,
  phone: LostPhone,
  emptied?: { changes: number; photos: number },
): Promise<{ ended: boolean; empty: boolean }> {
  const answer = await page.request.post('/api/v1/auth/mobile/check', {
    data: {
      refreshToken: phone.refreshToken,
      deviceId: phone.deviceId,
      appVersion: '1.0.0',
      ...(emptied === undefined ? {} : { emptied }),
    },
  });
  expect(answer.status()).toBe(200);
  return (await answer.json()) as { ended: boolean; empty: boolean };
}

/** People › Phones, the project's owner found by name, and their phones. */
async function openPhones(page: Page, owner: string): Promise<Locator> {
  await page.goto('/hr/phones');
  await expect(page.getByRole('heading', { name: 'Phones', level: 1 })).toBeVisible();
  await (await hydrated(page.getByLabel('Search by name'))).fill(owner);
  const people = dataGrid(page, 'People and their phones');
  await expect(people.getByRole('button', { name: /^Phones of / })).toHaveCount(1);
  await people.getByRole('button', { name: `Phones of ${owner}` }).click();
  const sheet = page.getByRole('dialog', { name: `Phones of ${owner}` });
  await expect(sheet).toBeVisible();
  return sheet;
}

const itemOf = (sheet: Locator, phone: LostPhone) =>
  sheet.getByRole('listitem').filter({ hasText: phone.model });

test.describe('as an Executive', () => {
  test.use(signedInAs('executive'));

  test('sees a person’s phones', async ({ page }) => {
    await page.goto('/admin/users');
    await showCompany(page, SNAPSHOT_COMPANY.name);
    await page.getByRole('button', { name: 'Actions for Geeta Kumari' }).click();
    await page.getByRole('menuitem', { name: 'Phones' }).click();
    const sheet = page.getByRole('dialog', { name: 'Phones of Geeta Kumari' });
    const used = sheet.getByRole('listitem').filter({ hasText: FIELD_PHONES.snapshot.model });
    await expect(used.getByText('Signed in', { exact: true })).toBeVisible();
    await expect(used.getByText('App version 1.0.0')).toBeVisible();
    // G4: how its sync stands, as the mobile routes keep it.
    await expect(used.getByText(/^Last synced /)).toBeVisible();
    await expect(
      used.getByText(/^Waiting on the phone at .+: 3 changes, 2 photos \(the oldest taken .+\)$/),
    ).toBeVisible();
    // fu-phone-empty: a lost phone that said it was emptied, and what went with it.
    const gone = sheet.getByRole('listitem').filter({
      hasText: FIELD_PHONES.snapshotEmptied.model,
    });
    await expect(
      gone.getByText(
        /^Emptied on .+\. 4 changes and 1 photo that had not been sent went with it\. A form that was not finished is not counted\.$/,
      ),
    ).toBeVisible();
    await expect(gone.getByRole('button')).toHaveCount(0);
    await expectNoAxeViolations(page, { include: '[role="dialog"]' });
    await snap(page, 'team-member-phones');
  });

  test('is asked before a phone is emptied, and may keep it as it is', async ({ page }) => {
    await page.goto('/hr/phones');
    await showCompany(page, SNAPSHOT_COMPANY.name);
    const people = dataGrid(page, 'People and their phones');
    await expect(people.getByRole('button', { name: 'Phones of Geeta Kumari' })).toBeVisible();
    await expectNoAxeViolations(page);
    await snap(page, 'hr-phones');
    await people.getByRole('button', { name: 'Phones of Geeta Kumari' }).click();
    const sheet = page.getByRole('dialog', { name: 'Phones of Geeta Kumari' });
    const { model } = FIELD_PHONES.snapshot;
    const open = sheet.getByRole('button', { name: `Sign out and empty ${model}` });
    await open.click();
    const question = page.getByRole('alertdialog', { name: `Empty ${model}?` });
    await expect(
      question.getByText(/^Use this for a phone that is lost or stolen\./),
    ).toBeVisible();
    await expect(
      question.getByText(/^On .+ the phone said 3 changes and 2 photos were waiting\./),
    ).toBeVisible();
    await expect(question.getByText(/It was last used on .+\.$/)).toBeVisible();
    const keep = question.getByRole('button', { name: 'Keep it as it is' });
    await expect(keep).toBeFocused();
    await expectNoAxeViolations(page, { include: '[role="alertdialog"]' });
    await snap(page, 'phone-empty-question');
    await keep.click();
    await expect(question).toHaveCount(0);
    await expect(open).toBeFocused();
    await expect(sheet.getByText('Signed in', { exact: true })).toBeVisible();
  });

  test('empties a lost phone and enters it in the register, which says when it is empty', async ({
    page,
  }) => {
    const project = projectName();
    const phone = lostPhoneOf(project, 'byExecutive');
    const owner = FIELD_PHONES.owners[project].name;
    const sheet = await openPhones(page, owner);
    const item = itemOf(sheet, phone);
    // With nobody's order the phone hears nothing, whatever it holds.
    expect(await phoneAsks(page, phone)).toEqual({ ended: false, empty: false });
    await item.getByRole('button', { name: `Sign out and empty ${phone.model}` }).click();
    const question = page.getByRole('alertdialog', { name: `Empty ${phone.model}?` });
    await question.getByRole('button', { name: 'Sign out and empty' }).click();
    await expect(question).toHaveCount(0);
    await expect(item.getByText('To be emptied', { exact: true })).toBeVisible();
    await expect(item.getByText('The phone has not been reached yet.')).toBeVisible();

    // The phone is opened with a signal: it hears, and says that it is done.
    expect(await phoneAsks(page, phone)).toEqual({ ended: true, empty: true });
    const again = itemOf(await openPhones(page, owner), phone);
    await expect(
      again.getByText(/^Reached on .+\. It has not said that it is done\.$/),
    ).toBeVisible();
    await expect(again.getByRole('button', { name: /^Keep what is on/ })).toHaveCount(0);

    await again.getByRole('link', { name: 'Enter it in the register' }).click();
    const record = page.getByRole('dialog', { name: 'Record a privacy incident' });
    await expect(record.getByLabel('What happened')).toHaveValue(
      new RegExp(
        `^The phone ${phone.model}, which ${owner} uses for Shakti Field, was reported lost or stolen\\.` +
          '.+ it said 5 changes and 2 photos were waiting to be sent\\.',
      ),
    );
    await expect(record.getByLabel('Found at')).not.toHaveValue('');
    await expectNoAxeViolations(page);
    await record.getByLabel('Records affected').fill('3');
    await record.getByRole('button', { name: 'Record incident' }).click();
    await expect(page.getByRole('heading', { name: 'Privacy incident', level: 1 })).toBeVisible();
    await expect(page.getByText('The phone has not said that it is empty yet.')).toBeVisible();

    expect(await phoneAsks(page, phone, { changes: 7, photos: 2 })).toMatchObject({ ended: true });
    await page.reload();
    await expect(page.getByText(/^Emptied on /)).toBeVisible();
    await expectNoAxeViolations(page);
    const last = itemOf(await openPhones(page, owner), phone);
    await expect(
      last.getByText(
        /^Emptied on .+\. 7 changes and 2 photos that had not been sent went with it\. A form that was not finished is not counted\.$/,
      ),
    ).toBeVisible();
    // The register already has it: the link leads to that entry.
    await last.getByRole('link', { name: 'Enter it in the register' }).click();
    await expect(page.getByRole('heading', { name: 'Privacy incident', level: 1 })).toBeVisible();
  });

  test('is told whose phones to open when a colleague used it last, and that it went with theirs', async ({
    page,
  }) => {
    const project = projectName();
    const phone = lostPhoneOf(project, 'shared');
    const owner = FIELD_PHONES.owners[project].name;
    const colleague = FIELD_PHONES.owners[phoneColleagueOf(project)].name;
    const item = itemOf(await openPhones(page, owner), phone);
    await expect(item.getByText(/^Waiting on the phone at .+: 3 changes, 2 photos/)).toBeVisible();
    await item.getByRole('button', { name: `Empty this phone: ${phone.model}` }).click();
    const question = page.getByRole('alertdialog', { name: `Empty ${phone.model}?` });
    await question.getByRole('button', { name: 'Empty this phone' }).click();
    await expect(
      question.getByText(`${colleague} signed in on this phone last. Open the phones of`),
    ).toBeVisible();
    await expectNoAxeViolations(page, { include: '[role="alertdialog"]' });

    // From the colleague's phones, for both.
    const theirs = itemOf(await openPhones(page, colleague), phone);
    await theirs.getByRole('button', { name: `Sign out and empty ${phone.model}` }).click();
    await question.getByRole('button', { name: 'Sign out and empty' }).click();
    await expect(theirs.getByText('To be emptied', { exact: true })).toBeVisible();
    await phoneAsks(page, phone);
    await phoneAsks(page, phone, { changes: 1, photos: 0 });

    const first = itemOf(await openPhones(page, owner), phone);
    await expect(first.getByText('Emptied', { exact: true })).toBeVisible();
    await expect(
      first.getByText(/it was emptied under a colleague's sign-in\. What this person had not sent/),
    ).toBeVisible();
    await expect(
      first.getByText(/^The last the phone said of this person's work, on .+: 3 changes and 2/),
    ).toBeVisible();
    await expect(first.getByText(new RegExp(colleague))).toHaveCount(0);
    await expect(first.getByRole('button')).toHaveCount(0);
    await expectNoAxeViolations(page, { include: '[role="dialog"]' });
  });

  test('sees how a phone stands when somebody, or the phone, was first', async ({
    page,
    browser,
  }) => {
    const project = projectName();
    const phone = lostPhoneOf(project, 'raced');
    const owner = FIELD_PHONES.owners[project].name;
    const item = itemOf(await openPhones(page, owner), phone);
    await expect(item.getByText('Signed in', { exact: true })).toBeVisible();

    // With twice the text, each button's words go on a second line, inside the card.
    const large = await page.addStyleTag({ content: 'html { font-size: 200%; }' });
    const card = await item.boundingBox();
    for (const button of await item.getByRole('button').all()) {
      const box = await button.boundingBox();
      expect((box?.x ?? 0) + (box?.width ?? 9999)).toBeLessThanOrEqual(
        (card?.x ?? 0) + (card?.width ?? 0),
      );
    }
    await large.evaluate((style) => {
      (style as HTMLStyleElement).remove();
    });

    const manager = await browser.newContext(signedInAs('projectManager'));
    try {
      const theirs = await manager.newPage();
      const line = itemOf(await openPhones(theirs, owner), phone);
      await line.getByRole('button', { name: `Sign out and empty ${phone.model}` }).click();
      await theirs
        .getByRole('alertdialog')
        .getByRole('button', { name: 'Sign out and empty' })
        .click();
      await expect(line.getByText('To be emptied', { exact: true })).toBeVisible();
    } finally {
      await manager.close();
    }
    // This page still says Signed in: the order is refused, and the page then says how it stands.
    await item.getByRole('button', { name: `Sign out and empty ${phone.model}` }).click();
    const question = page.getByRole('alertdialog', { name: `Empty ${phone.model}?` });
    await question.getByRole('button', { name: 'Sign out and empty' }).click();
    await expect(
      question.getByText('This phone has already been asked to empty itself.'),
    ).toBeVisible();
    await question.getByRole('button', { name: 'Keep it as it is' }).click();
    await expect(item.getByText('To be emptied', { exact: true })).toBeVisible();
    await expect(item.getByText('Signed in', { exact: true })).toHaveCount(0);

    // The phone hears it, and then the office would take it back.
    await expect(item.getByText('The phone has not been reached yet.')).toBeVisible();
    await phoneAsks(page, phone);
    await item.getByRole('button', { name: `Keep what is on it: ${phone.model}` }).click();
    await expect(
      item.getByText(/^The phone has been reached, so it may already be empty\./),
    ).toBeVisible();
    await expect(
      item.getByText(/^Reached on .+\. It has not said that it is done\.$/),
    ).toBeVisible();
    await expect(item.getByText('The phone has not been reached yet.')).toHaveCount(0);
    await expect(item.getByRole('button', { name: /^Keep what is on/ })).toHaveCount(0);
  });

  test('is offered the register at once, and the entry says when the order was taken back', async ({
    page,
  }) => {
    const project = projectName();
    const phone = lostPhoneOf(project, 'takenBack');
    const owner = FIELD_PHONES.owners[project].name;
    const item = itemOf(await openPhones(page, owner), phone);
    await item.getByRole('button', { name: `Sign out and empty ${phone.model}` }).click();
    // The order goes through; the list that is read again after it is lost on the way.
    let sent = 0;
    await page.route('**/hr/phones**', async (route) => {
      if (route.request().method() !== 'POST') return route.fallback();
      sent += 1;
      return sent === 1 ? route.fallback() : route.abort();
    });
    await page
      .getByRole('alertdialog', { name: `Empty ${phone.model}?` })
      .getByRole('button', { name: 'Sign out and empty' })
      .click();
    await expect(item.getByText('To be emptied', { exact: true })).toBeVisible();
    await expect.poll(() => sent).toBeGreaterThan(1);
    await expect(item.getByText(/^The Executives of the company are told/)).toHaveCount(0);
    const register = item.getByRole('link', { name: 'Enter it in the register' });
    await expect(register).toBeVisible();
    await page.unroute('**/hr/phones**');

    await register.click();
    const record = page.getByRole('dialog', { name: 'Record a privacy incident' });
    await record.getByLabel('Records affected').fill('3');
    await record.getByRole('button', { name: 'Record incident' }).click();
    await expect(page.getByText('The phone has not said that it is empty yet.')).toBeVisible();
    const entry = page.url();

    const again = itemOf(await openPhones(page, owner), phone);
    await again.getByRole('button', { name: `Keep what is on it: ${phone.model}` }).click();
    await expect(again.getByText('Signed out', { exact: true })).toBeVisible();
    await page.goto(entry);
    await expect(
      page.getByText('The office took this back, so what is on the phone stays on it.'),
    ).toBeVisible();
    await expect(page.getByText('Taken back', { exact: true })).toBeVisible();
    await expect(page.getByText('The phone has not said that it is empty yet.')).toHaveCount(0);
    await expectNoAxeViolations(page);
  });

  test('signs a lost phone out', async ({ page }) => {
    const owner = FIELD_PHONES.owners[projectName()].name;
    await page.goto('/admin/users');
    // Offered from a company the person works in, and from no other: they are not on its list.
    await showCompany(page, SNAPSHOT_COMPANY.name);
    await expect(page.getByRole('button', { name: 'Actions for Geeta Kumari' })).toBeVisible();
    await expect(page.getByRole('button', { name: `Actions for ${owner}` })).toHaveCount(0);
    await showCompany(page, 'Shakti Supreme');
    await page.getByRole('button', { name: `Actions for ${owner}` }).click();
    await page.getByRole('menuitem', { name: 'Phones' }).click();
    const sheet = page.getByRole('dialog', { name: `Phones of ${owner}` });
    await expect(sheet.getByText(FIELD_PHONES.ownerModel)).toBeVisible();
    await sheet.getByRole('button', { name: `Sign out ${FIELD_PHONES.ownerModel}` }).click();
    await expect(
      page.getByText(
        'That phone is signed out. The app asks for the email and password the next time it is opened.',
      ),
    ).toBeVisible();
    // The owner's lost phones, which another case empties, are on lines of their own.
    const item = sheet.getByRole('listitem').filter({ hasText: FIELD_PHONES.ownerModel });
    await expect(item.getByText('Signed out from the website')).toBeVisible();
    await expect(
      sheet.getByRole('button', { name: `Sign out ${FIELD_PHONES.ownerModel}` }),
    ).toHaveCount(0);
  });
});

test.describe('as a Project Manager', () => {
  test.use(signedInAs('projectManager'));

  test('reaches their people’s phones alone, has one emptied, takes it back, and orders it again', async ({
    page,
    browser,
  }) => {
    const project = projectName();
    const phone = lostPhoneOf(project, 'byManager');
    const owner = FIELD_PHONES.owners[project].name;
    // Team members, and all it opens, stays closed to them.
    await page.goto('/admin/users');
    await expect(page.getByRole('heading', { name: 'Team members' })).toHaveCount(0);

    const sheet = await openPhones(page, owner);
    const item = itemOf(sheet, phone);
    const order = async () => {
      await item.getByRole('button', { name: new RegExp(`mpty.* ${phone.model}$`) }).click();
      const question = page.getByRole('alertdialog', { name: `Empty ${phone.model}?` });
      await question
        .getByRole('button', { name: /^(Sign out and empty|Empty this phone)$/ })
        .click();
      await expect(item.getByText('To be emptied', { exact: true })).toBeVisible();
    };
    await order();
    // They keep no register: the Executives are told, and no link is offered.
    await expect(item.getByText(/^The Executives of the company are told/)).toBeVisible();
    await expect(item.getByRole('link')).toHaveCount(0);
    await expectNoAxeViolations(page, { include: '[role="dialog"]' });

    // Found before it was reached: what is on it stays.
    await item.getByRole('button', { name: `Keep what is on it: ${phone.model}` }).click();
    await expect(item.getByText('Signed out', { exact: true })).toBeVisible();
    expect(await phoneAsks(page, phone)).toEqual({ ended: true, empty: false });
    await expect(
      item.getByRole('button', { name: `Sign out and empty ${phone.model}` }),
    ).toHaveCount(0);
    await order();

    // An Executive's notice names the person and opens the register for this phone.
    const executive = await browser.newContext(signedInAs('executive'));
    try {
      const theirs = await executive.newPage();
      await expect(async () => {
        await theirs.goto('/home');
        await (await hydrated(theirs.getByRole('button', { name: /^Notifications/ }))).click();
        await expect(
          theirs.getByText(`The phone of ${owner}, asked by Deepak Bhardwaj.`).first(),
        ).toBeVisible({ timeout: 5_000 });
      }).toPass({ timeout: 60_000 });
      const notice = theirs
        .getByRole('listitem')
        .filter({ hasText: `The phone of ${owner}, asked by Deepak Bhardwaj.` })
        .first();
      await notice.getByRole('link', { name: 'A lost phone is being emptied' }).click();
      const record = theirs.getByRole('dialog', { name: 'Record a privacy incident' });
      await expect(record.getByLabel('What happened')).toHaveValue(new RegExp(phone.model));
    } finally {
      await executive.close();
    }
  });
});
