import {
  dataGrid,
  expect,
  expectNoAxeViolations,
  hydrated,
  projectName,
  rowOf,
  signedInAs,
  snap,
  test,
} from './support/fixtures';
import { expectDocumentWithinBudget } from './support/document-weight';
import { FULL_LEADS, SNAPSHOT_LEADS, STOPPED_NUMBERS, UNOWNED_LEADS } from './support/users';
import { chooseWants, fillLead, openMore, saveButton } from './support/new-lead';

const ROLES = [
  { role: 'teleCaller', title: 'a tele-caller' },
  { role: 'teamLead', title: 'a sales team lead' },
] as const;

for (const { role, title } of ROLES) {
  test.describe(`leads as ${title}`, () => {
    test.use(signedInAs(role));

    test('opens the leads list', async ({ page }) => {
      await page.goto('/leads?view=open');
      await expect(page.getByRole('heading', { name: 'Leads', level: 1 })).toBeVisible();
      // The journeys add leads on every run, so the seeded one may be past the first page; the
      // snapshot company's list below checks named rows.
      await expect(dataGrid(page, 'Leads')).toBeVisible();
      await expectNoAxeViolations(page);
    });

    test('opens the leads board', async ({ page }) => {
      await page.goto('/leads');
      await page.getByRole('link', { name: 'Board' }).click();
      await expect(page).toHaveURL(/\/leads\/board/);
      await expect(page.getByRole('heading', { name: 'Leads', level: 1 })).toBeVisible();
      await expectNoAxeViolations(page);
    });

    test('adds a lead', async ({ page }) => {
      await page.goto('/leads/new');
      await expect(page.getByRole('heading', { name: 'New lead', level: 1 })).toBeVisible();
      await expectNoAxeViolations(page);
      await snap(page, `leads-new-${role}`);
      const name = `Mohan Lal ${String(Date.now()).slice(-5)}`;
      await fillLead(page, { name });
      await saveButton(page).click();
      await expect(page.getByText(`Lead saved for ${name}.`)).toBeVisible();
      // The lead opens, ready for its first call.
      await expect(page).toHaveURL(/\/leads\/\d+\/[0-9a-f-]+/);
      await expect(page.getByRole('heading', { name: new RegExp(name), level: 1 })).toBeVisible();
    });
  });
}

// The caller of this check holds one lead more than a page (users.ts), so the list is weighed as
// full as it gets, on the first run as on the tenth.
test.describe('a full page of leads', () => {
  test.use(signedInAs('fullListCaller'));

  test('sends only what its screen shows, within its weight (WEB-1)', async ({ page }) => {
    await page.goto('/leads');
    const grid = dataGrid(page, 'Leads');
    await expect(grid.getByRole('link', { name: /^Weighed / })).toHaveCount(FULL_LEADS.perPage);
    const more = await hydrated(page.getByRole('button', { name: 'Show more' }));
    const status = page.getByRole('main').getByRole('status');
    await expect(
      status.filter({
        hasText: `${String(FULL_LEADS.perPage)} of ${String(FULL_LEADS.count)} shown`,
      }),
    ).toBeVisible();
    await expectDocumentWithinBudget(page, '/leads');
    await more.click();
    await expect(
      status.filter({
        hasText: `${String(2 * FULL_LEADS.perPage)} of ${String(FULL_LEADS.count)} shown`,
      }),
    ).toBeVisible();
  });
});

test.describe('the lead screens as a tele-caller', () => {
  test.use(signedInAs('teleCaller'));

  test('every wrong box says so at once, and the first of them has the keyboard (WEB-2)', async ({
    page,
  }) => {
    await page.goto('/leads/new');
    const mobile = await hydrated(page.getByLabel('Mobile number'));
    await mobile.fill('12345');
    const save = saveButton(page);
    await save.click();
    await expect(page.getByText("Write the customer's name.")).toBeVisible();
    await expect(page.getByText('A mobile number has 10 digits. This one has 5.')).toBeVisible();
    await expect(page.getByText('Choose what they want.')).toBeVisible();
    await expect(page.getByLabel('Customer name')).toBeFocused();
    await expect(mobile).toHaveAttribute('aria-invalid', 'true');
    await expectNoAxeViolations(page);
    await snap(page, 'leads-new-wrong');
    // With the others mended, the one that is left is focused, again on a further try.
    await page.getByLabel('Customer name').fill('Mohan Lal');
    await chooseWants(page);
    await save.click();
    await expect(mobile).toBeFocused();
    await save.focus();
    await save.click();
    await expect(mobile).toBeFocused();
  });

  test('a number that asked for no WhatsApp messages says so once its lead is saved', async ({
    page,
  }) => {
    await page.goto('/leads/new');
    const name = `Stopped ${String(Date.now()).slice(-6)}`;
    await fillLead(page, { name, mobile: STOPPED_NUMBERS[projectName()] });
    await saveButton(page).click();
    // One sentence, and nothing of who had the number before.
    const said = page.getByText(
      `Lead saved for ${name}. This number asked for no WhatsApp messages, so none can be sent to it.`,
      { exact: true },
    );
    await expect(said).toBeVisible();
    await expectNoAxeViolations(page);
    // The next number says nothing of the kind.
    await page.goto('/leads/new');
    const other = `Free ${String(Date.now()).slice(-6)}`;
    await fillLead(page, { name: other });
    await saveButton(page).click();
    await expect(page.getByText(`Lead saved for ${other}.`, { exact: true })).toBeVisible();
  });

  test('Save is in sight on the smallest phone, before anything is moved', async ({ page }) => {
    test.skip(projectName() !== 'phone', 'Only a phone has the bar.');
    await page.setViewportSize({ width: 320, height: 640 });
    await page.goto('/leads/new');
    const save = saveButton(page);
    await hydrated(page.getByLabel('Mobile number'));
    const screens = page.getByRole('navigation', { name: 'Main screens' });
    const clear = async () => {
      const [button, bar] = [await save.boundingBox(), await screens.boundingBox()];
      if (button === null || bar === null) throw new Error('a bar is not drawn');
      expect(button.y).toBeGreaterThan(0);
      expect(button.y + button.height).toBeLessThanOrEqual(bar.y);
    };
    await expect(save).toBeInViewport({ ratio: 1 });
    await clear();
    // Nor does it lie on the box that has the keyboard, or on the form's last line.
    await openMore(page);
    await page.getByLabel('Referral code').focus();
    const [box, button] = [
      await page.getByLabel('Referral code').boundingBox(),
      await save.boundingBox(),
    ];
    if (box === null || button === null) throw new Error('the form is not drawn');
    expect(box.y + box.height).toBeLessThanOrEqual(button.y);
    await clear();
    await expectNoAxeViolations(page);
  });

  test('a list kept to one filter is there again on the way back from a lead', async ({ page }) => {
    await page.goto('/leads?view=open');
    await (
      await hydrated(page.getByRole('combobox', { name: 'Kind of work' }))
    ).selectOption({
      index: 1,
    });
    await expect(page).toHaveURL(/[?&]view=open&work=/);
    const address = page.url();
    await dataGrid(page, 'Leads').getByRole('link').first().click();
    await expect(page).toHaveURL(/\/leads\/\d+\//);
    await page.goBack();
    await expect(page).toHaveURL(address);
    await expect(page.getByRole('combobox', { name: 'Kind of work' })).not.toHaveValue('');
  });

  test('the board opens on a kind of work that has leads', async ({ page }) => {
    await page.goto('/leads/board');
    const kinds = page.getByRole('navigation', { name: 'Kinds of work' });
    await expect(kinds.locator('[aria-current="page"]')).not.toHaveText(/(^|\D)0$/);
  });
});

test.describe('a lead nobody has, as a General Manager', () => {
  test.use(signedInAs('gm'));

  test('is given out from its row, and leaves the list', async ({ page }) => {
    const name = UNOWNED_LEADS.leads[projectName()].customer;
    await page.goto('/leads?view=unowned');
    const list = dataGrid(page, 'Leads');
    await (
      await hydrated(rowOf(list, name).getByRole('button', { name: `Give out ${name}` }))
    ).click();
    const question = page.getByRole('alertdialog', { name: `Give ${name} to someone else` });
    await question.getByLabel('Person').selectOption({ index: 1 });
    await expectNoAxeViolations(page, { include: '[role="alertdialog"]' });
    await question.getByRole('button', { name: 'Give the lead' }).click();
    await expect(page.getByText(new RegExp(`^${name} is now with `))).toBeVisible();
    await expect(rowOf(list, name)).toHaveCount(0);
  });
});

// The screenshots of the list and the board: the snapshot caller's leads, which only the seed
// writes (users.ts), so every run shows the same rows and only times are masked.
test.describe('the leads of the snapshot company', () => {
  test.use(signedInAs('snapshotCaller'));

  test('the list shows every lead with its details', async ({ page }) => {
    await page.goto('/leads?view=open');
    const grid = dataGrid(page, 'Leads');
    for (const lead of SNAPSHOT_LEADS)
      await expect(grid.getByText(lead.name).first()).toBeVisible();
    await snap(page, 'leads-list');
  });

  test('the board shows every lead at its stage', async ({ page }) => {
    await page.goto('/leads/board?pipeline=farmer_pumps');
    for (const lead of SNAPSHOT_LEADS) {
      await expect(page.getByText(lead.name).first()).toBeVisible();
    }
    await expectNoAxeViolations(page);
    await snap(page, 'leads-board');
    // No quote of this lead is accepted and none of its orders confirmed, so it cannot be won yet.
    const [lead] = SNAPSHOT_LEADS;
    await page
      .getByRole('button', { name: new RegExp(lead.name) })
      .first()
      .click();
    await expect(page.getByRole('menuitem', { name: 'Mark as lost' })).toBeVisible();
    await expect(page.getByRole('menuitem', { name: 'Mark as won' })).toHaveCount(0);
  });
});
