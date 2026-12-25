import type { Page } from '@playwright/test';
import {
  dataGrid,
  expect,
  expectNoAxeViolations,
  hydrated,
  projectName,
  rowOf,
  showCompany,
  signedInAs,
  snap,
  test,
} from './support/fixtures';
import { FIELD_PHONES, lostPhoneOf, phoneColleagueOf, SNAPSHOT_COMPANY } from './support/users';

// F1 (docs/03-roadmap-appendix/phase4.md §6.4): Admin › People, a person's phones. An Executive signs a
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

/** The phones a person is signed in on, with those being emptied, and those signed out, folded. */
const IN_HAND = 'Phones with the field app';
const SIGNED_OUT = 'Phones signed out of the field app';
const openFold = (page: Page) =>
  page.locator('summary').filter({ hasText: 'Phones signed out' }).click();

/** People › Phones, the project's owner found by name, and their phones. */
async function openPhones(page: Page, owner: string): Promise<void> {
  await page.goto('/hr/phones');
  await expect(page.getByRole('heading', { name: 'Phones', level: 1 })).toBeVisible();
  await (await hydrated(page.getByRole('searchbox', { name: 'Search by name' }))).fill(owner);
  // The filter row sends what was typed after a rest, and undoes a link pressed before that.
  await expect(page).toHaveURL(/[?&]q=/);
  await dataGrid(page, 'People and their phones')
    .getByRole('link', { name: `Phones of ${owner}` })
    .click();
  await expect(page.getByRole('heading', { name: owner, level: 1 })).toBeVisible();
}
const itemOf = (page: Page, phone: LostPhone, of = IN_HAND) =>
  rowOf(dataGrid(page, of), phone.model);

test.describe('as an Executive', () => {
  test.use(signedInAs('executive'));

  test('sees a person’s phones', async ({ page }) => {
    await page.goto('/admin/users?view=all');
    await showCompany(page, SNAPSHOT_COMPANY.name);
    await dataGrid(page, 'People').getByRole('link', { name: 'Geeta Kumari', exact: true }).click();
    const phones = page.getByRole('region', { name: IN_HAND });
    const phone = rowOf(dataGrid(page, IN_HAND), FIELD_PHONES.snapshot.model);
    await expect(phone).toBeVisible();
    await expect(phone.getByText('App version 1.0.0')).toBeVisible();
    // G4: how its sync stands, as the mobile routes keep it.
    await expect(phone.getByText(/^Last synced /)).toBeVisible();
    await expect(
      phone.getByText(/^Waiting on the phone at .+: 3 changes, 2 photos \(the oldest taken .+\)$/),
    ).toBeVisible();
    // fu-phone-empty: a lost phone that said it was emptied, and what went with it.
    await openFold(page);
    const gone = rowOf(dataGrid(page, SIGNED_OUT), FIELD_PHONES.snapshotEmptied.model);
    await expect(
      gone.getByText(
        /^Emptied on .+\. 4 changes and 1 photo that had not been sent went with it\. A form that was not finished is not counted\.$/,
      ),
    ).toBeVisible();
    await expect(gone.getByRole('button')).toHaveCount(0);
    await expectNoAxeViolations(page);
    await snap(page, 'team-member-phones', {
      element: phones,
      mask: [phones.getByText(/\d{2}-\d{2}-\d{4}/)],
    });
  });

  test('is asked before a phone is emptied, and may keep it as it is', async ({ page }) => {
    await page.goto('/hr/phones');
    await showCompany(page, SNAPSHOT_COMPANY.name);
    const geeta = dataGrid(page, 'People and their phones').getByRole('link', {
      name: 'Phones of Geeta Kumari',
    });
    await expect(geeta).toBeVisible();
    // Beside the views of the staff list, which leads here.
    const tabs = page.getByRole('navigation', { name: 'The staff list' });
    await expect(tabs.getByRole('link', { name: 'Phones' })).toHaveAttribute(
      'aria-current',
      'page',
    );
    await expectNoAxeViolations(page);
    await snap(page, 'hr-phones');
    await geeta.click();
    await expect(page.getByRole('heading', { name: 'Geeta Kumari', level: 1 })).toBeVisible();
    const { model } = FIELD_PHONES.snapshot;
    const open = page.getByRole('button', { name: `Sign out and empty ${model}` });
    await (await hydrated(open)).click();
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
    await expect(rowOf(dataGrid(page, IN_HAND), model)).toBeVisible();
  });

  test('empties a lost phone and enters it in the register, which says when it is empty', async ({
    page,
  }) => {
    const project = projectName();
    const phone = lostPhoneOf(project, 'byExecutive');
    const owner = FIELD_PHONES.owners[project].name;
    await openPhones(page, owner);
    const item = itemOf(page, phone);
    // With nobody's order the phone hears nothing, whatever it holds.
    expect(await phoneAsks(page, phone)).toEqual({ ended: false, empty: false });
    await (
      await hydrated(item.getByRole('button', { name: `Sign out and empty ${phone.model}` }))
    ).click();
    const question = page.getByRole('alertdialog', { name: `Empty ${phone.model}?` });
    await question.getByRole('button', { name: 'Sign out and empty' }).click();
    await expect(question).toHaveCount(0);
    await expect(item.getByText('To be emptied', { exact: true })).toBeVisible();
    await expect(item.getByText('The phone has not been reached yet.')).toBeVisible();

    // The phone is opened with a signal: it hears, and says that it is done.
    expect(await phoneAsks(page, phone)).toEqual({ ended: true, empty: true });
    await openPhones(page, owner);
    const again = itemOf(page, phone);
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
    // Called off, the page still says of which phone it is, and leads back to it.
    await record.getByRole('button', { name: 'Cancel' }).click();
    await expect(record).toHaveCount(0);
    const lost = page.getByRole('region', { name: `A lost phone of ${owner} is being emptied` });
    await expect(lost).toContainText(`${phone.model}, not in the register yet for `);
    await expectNoAxeViolations(page);
    await lost.getByRole('link', { name: 'Back to their phones' }).click();
    await expect(page.getByRole('heading', { name: owner, level: 1 })).toBeVisible();
    await itemOf(page, phone).getByRole('link', { name: 'Enter it in the register' }).click();
    await expect(record).toBeVisible();
    await record.getByRole('button', { name: 'Cancel' }).click();
    await page.getByRole('button', { name: 'Record incident' }).click();
    await expect(record.getByLabel('What happened')).toHaveValue(new RegExp(phone.model));
    await record.getByLabel('Records affected').fill('3');
    await record.getByRole('button', { name: 'Record incident' }).click();
    await expect(page.getByRole('heading', { name: 'Privacy incident', level: 1 })).toBeVisible();
    await expect(page.getByText('The phone has not said that it is empty yet.')).toBeVisible();

    expect(await phoneAsks(page, phone, { changes: 7, photos: 2 })).toMatchObject({ ended: true });
    await page.reload();
    await expect(page.getByText(/^Emptied on /)).toBeVisible();
    await expectNoAxeViolations(page);
    await page.getByRole('link', { name: "Open this person's phones" }).click();
    await expect(page.getByRole('heading', { name: owner, level: 1 })).toBeVisible();
    await openFold(page);
    const last = itemOf(page, phone, SIGNED_OUT);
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
    await openPhones(page, owner);
    await openFold(page);
    const item = itemOf(page, phone, SIGNED_OUT);
    await expect(item.getByText(/^Waiting on the phone at .+: 3 changes, 2 photos/)).toBeVisible();
    await item.getByRole('button', { name: `Empty this phone: ${phone.model}` }).click();
    const question = page.getByRole('alertdialog', { name: `Empty ${phone.model}?` });
    await question.getByRole('button', { name: 'Empty this phone' }).click();
    await expect(
      question.getByText(`${colleague} signed in on this phone last. Open the phones of`),
    ).toBeVisible();
    await expectNoAxeViolations(page, { include: '[role="alertdialog"]' });

    // From the colleague's phones, for both.
    await openPhones(page, colleague);
    const theirs = itemOf(page, phone);
    await (
      await hydrated(theirs.getByRole('button', { name: `Sign out and empty ${phone.model}` }))
    ).click();
    await question.getByRole('button', { name: 'Sign out and empty' }).click();
    await expect(theirs.getByText('To be emptied', { exact: true })).toBeVisible();
    await phoneAsks(page, phone);
    await phoneAsks(page, phone, { changes: 1, photos: 0 });

    await openPhones(page, owner);
    await openFold(page);
    const first = itemOf(page, phone, SIGNED_OUT);
    await expect(first.getByText('Emptied', { exact: true })).toBeVisible();
    await expect(
      first.getByText(/it was emptied under a colleague's sign-in\. What this person had not sent/),
    ).toBeVisible();
    await expect(
      first.getByText(/^The last the phone said of this person's work, on .+: 3 changes and 2/),
    ).toBeVisible();
    await expect(first.getByText(new RegExp(colleague))).toHaveCount(0);
    await expect(first.getByRole('button')).toHaveCount(0);
    await expectNoAxeViolations(page);
  });

  test('sees how a phone stands when somebody, or the phone, was first', async ({
    page,
    browser,
  }) => {
    const project = projectName();
    const phone = lostPhoneOf(project, 'raced');
    const owner = FIELD_PHONES.owners[project].name;
    await openPhones(page, owner);
    const item = itemOf(page, phone);
    await expect(item).toBeVisible();

    // With twice the text each button stays inside its row.
    const large = await page.addStyleTag({ content: 'html { font-size: 200%; }' });
    // The table becomes a list by its width in letters, a moment after the letters have grown.
    await expect(async () => {
      const card = await item.boundingBox();
      if (card === null) throw new Error('the row is being drawn again');
      const buttons = await item.getByRole('button').all();
      expect(buttons).toHaveLength(2);
      for (const button of buttons) {
        const box = await button.boundingBox();
        expect((box?.x ?? 0) + (box?.width ?? 9999)).toBeLessThanOrEqual(card.x + card.width);
      }
    }).toPass();
    await large.evaluate((style) => {
      (style as HTMLStyleElement).remove();
    });

    const manager = await browser.newContext(signedInAs('projectManager'));
    try {
      const theirs = await manager.newPage();
      await openPhones(theirs, owner);
      const line = itemOf(theirs, phone);
      await (
        await hydrated(line.getByRole('button', { name: `Sign out and empty ${phone.model}` }))
      ).click();
      await theirs
        .getByRole('alertdialog')
        .getByRole('button', { name: 'Sign out and empty' })
        .click();
      await expect(line.getByText('To be emptied', { exact: true })).toBeVisible();
    } finally {
      await manager.close();
    }
    // This page still has the phone signed in: the order is refused, and the page then says how it stands.
    await (
      await hydrated(item.getByRole('button', { name: `Sign out and empty ${phone.model}` }))
    ).click();
    const question = page.getByRole('alertdialog', { name: `Empty ${phone.model}?` });
    await question.getByRole('button', { name: 'Sign out and empty' }).click();
    await expect(
      question.getByText('This phone has already been asked to empty itself.'),
    ).toBeVisible();
    await question.getByRole('button', { name: 'Keep it as it is' }).click();
    await expect(item.getByText('To be emptied', { exact: true })).toBeVisible();
    await expect(
      item.getByRole('button', { name: `Sign out and empty ${phone.model}` }),
    ).toHaveCount(0);

    // The phone hears it, and then the office would take it back.
    await expect(item.getByText('The phone has not been reached yet.')).toBeVisible();
    await phoneAsks(page, phone);
    await item.getByRole('button', { name: `Keep what is on it: ${phone.model}` }).click();
    await expect(
      page.getByText(/^The phone has been reached, so it may already be empty\./),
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
    await openPhones(page, owner);
    const item = itemOf(page, phone);
    await (
      await hydrated(item.getByRole('button', { name: `Sign out and empty ${phone.model}` }))
    ).click();
    // The order goes through; the page read again after it is long on the way.
    let read = 0;
    let arrive: () => void = () => undefined;
    const arrived = new Promise<void>((resolve) => {
      arrive = resolve;
    });
    await page.route('**/hr/phones/**', async (route) => {
      if (route.request().method() === 'POST') return route.fallback();
      read += 1;
      await arrived;
      return route.fallback();
    });
    await page
      .getByRole('alertdialog', { name: `Empty ${phone.model}?` })
      .getByRole('button', { name: 'Sign out and empty' })
      .click();
    await expect(item.getByText('To be emptied', { exact: true })).toBeVisible();
    await expect.poll(() => read).toBeGreaterThan(0);
    await expect(item.getByText(/^The Executives of the company are told/)).toHaveCount(0);
    const register = item.getByRole('link', { name: 'Enter it in the register' });
    await expect(register).toBeVisible();
    arrive();
    await page.unroute('**/hr/phones/**');
    await expect(register).toBeVisible();

    await register.click();
    const record = page.getByRole('dialog', { name: 'Record a privacy incident' });
    await record.getByLabel('Records affected').fill('3');
    await record.getByRole('button', { name: 'Record incident' }).click();
    await expect(page.getByText('The phone has not said that it is empty yet.')).toBeVisible();
    const entry = page.url();

    await openPhones(page, owner);
    await (
      await hydrated(page.getByRole('button', { name: `Keep what is on it: ${phone.model}` }))
    ).click();
    await expect(
      page.getByText('What is on that phone stays on it. The phone stays signed out.'),
    ).toBeVisible();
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
    const people = dataGrid(page, 'People');
    await page.goto('/admin/users?view=all');
    // Offered from a company the person works in, and from no other: they are not on its list.
    await showCompany(page, SNAPSHOT_COMPANY.name);
    await expect(people.getByRole('link', { name: 'Geeta Kumari', exact: true })).toBeVisible();
    await expect(people.getByRole('link', { name: owner, exact: true })).toHaveCount(0);
    await showCompany(page, 'Shakti Supreme');
    await page.getByRole('searchbox', { name: 'Name or email' }).fill(owner);
    // The filter row sends what was typed after a rest, and a link pressed before that is undone by
    // it (reported to the shell, whose part it is), so the list is waited for as a person reads it.
    await expect(page).toHaveURL(/[?&]q=/);
    await people.getByRole('link', { name: owner, exact: true }).click();
    const phones = dataGrid(page, IN_HAND);
    const out = phones.getByRole('button', { name: `Sign out ${FIELD_PHONES.ownerModel}` });
    await (await hydrated(out)).click();
    const question = page.getByRole('alertdialog', {
      name: `Sign out ${FIELD_PHONES.ownerModel}?`,
    });
    await expect(question).toBeVisible();
    await expectNoAxeViolations(page, { include: '[role="alertdialog"]' });
    await question.getByRole('button', { name: 'Sign out', exact: true }).click();
    await expect(
      page.getByText(
        'That phone is signed out. The app asks for the email and password the next time it is opened.',
      ),
    ).toBeVisible();
    await expect(out).toHaveCount(0);
    await openFold(page);
    await expect(
      rowOf(dataGrid(page, SIGNED_OUT), FIELD_PHONES.ownerModel).getByText(
        'Signed out from the website',
      ),
    ).toBeVisible();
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
    // Admin › People, and all it opens, stays closed to them.
    await page.goto('/admin/users');
    await expect(page.getByRole('heading', { name: 'People', level: 1 })).toHaveCount(0);

    await openPhones(page, owner);
    const order = async (of: string) => {
      const item = itemOf(page, phone, of);
      const press = item.getByRole('button', { name: new RegExp(`mpty.* ${phone.model}$`) });
      await (await hydrated(press)).click();
      const question = page.getByRole('alertdialog', { name: `Empty ${phone.model}?` });
      await question
        .getByRole('button', { name: /^(Sign out and empty|Empty this phone)$/ })
        .click();
      await expect(itemOf(page, phone).getByText('To be emptied', { exact: true })).toBeVisible();
    };
    await order(IN_HAND);
    // They keep no register: the Executives are told, and no link is offered.
    const item = itemOf(page, phone);
    await expect(item.getByText(/^The Executives of the company are told/)).toBeVisible();
    await expect(item.getByRole('link')).toHaveCount(0);
    await expectNoAxeViolations(page);

    // Found before it was reached: what is on it stays.
    await item.getByRole('button', { name: `Keep what is on it: ${phone.model}` }).click();
    await expect(item).toHaveCount(0);
    await openFold(page);
    const out = itemOf(page, phone, SIGNED_OUT);
    await expect(out.getByText('Signed out from the website')).toBeVisible();
    expect(await phoneAsks(page, phone)).toEqual({ ended: true, empty: false });
    await expect(
      out.getByRole('button', { name: `Sign out and empty ${phone.model}` }),
    ).toHaveCount(0);
    await order(SIGNED_OUT);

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
