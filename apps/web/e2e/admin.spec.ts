import {
  dataGrid,
  expect,
  expectNoAxeViolations,
  hydrated,
  signedInAs,
  snap,
  test,
  rowOf,
  showCompany,
} from './support/fixtures';
import { expectAllInSight } from './support/in-sight';
import { moreButton, openCompany } from './support/settings';
import { SNAPSHOT_COMPANY, SNAPSHOT_LEADS } from './support/users';

test.describe('as an Executive', () => {
  test.use(signedInAs('executive'));

  // The team and the Activity log are shown for the snapshot company, where only the seed writes
  // (users.ts), so the screenshots show real rows; only times are masked.
  test('the people', async ({ page }) => {
    await page.goto('/admin/users?view=all');
    await expect(page.getByRole('heading', { name: 'People', level: 1 })).toBeVisible();
    await showCompany(page, SNAPSHOT_COMPANY.name);
    const grid = dataGrid(page, 'People');
    await expect(grid.getByText('Geeta Kumari')).toBeVisible();
    // The reader's own row names each of their companies, the ones not viewed now too.
    const own = grid.getByRole('row').or(grid.getByRole('listitem')).filter({ hasText: '(you)' });
    await expect(own.first()).toContainText(
      'Executive, Shakti Supreme, Shakti Motor Pumps, Agro Solar Hub, RCREF',
    );
    await expectNoAxeViolations(page);
    // snap() leaves the main menu out of every picture (e2e/support/snap.ts).
    await snap(page, 'team-members');
  });

  test('changes a person only while every company they work in is viewed', async ({ page }) => {
    // Kavita Rawat works in all four companies.
    const note = page.getByText('Kavita Rawat also works in a company you are not viewing');
    const change = page.getByRole('link', { name: 'Change roles' });
    const end = page.getByRole('button', { name: /^Sign out / }).filter({ visible: true });
    const more = async () => {
      await (await moreButton(page)).click();
      const items = page.getByRole('menu').getByRole('menuitem');
      await expect(items.filter({ hasText: 'Move all leads' })).toBeVisible();
      return items;
    };
    await page.goto('/admin/users');
    await showCompany(page, SNAPSHOT_COMPANY.name);
    await page.getByRole('link', { name: /^All \d/ }).click();
    await dataGrid(page, 'People').getByRole('link', { name: 'Kavita Rawat' }).click();
    await expect(page.getByRole('heading', { name: 'Kavita Rawat', level: 1 })).toBeVisible();
    await expect(note).toBeVisible();
    await expect(change).toHaveCount(0);
    // Her sign-ins are read, and none is ended from here.
    await expect(
      dataGrid(page, 'Signed in on')
        .getByText(/^Since /)
        .first(),
    ).toBeVisible();
    await expect(end).toHaveCount(0);
    await expect(await more()).toHaveText(['Move all leads']);
    await expectNoAxeViolations(page);
    await page.keyboard.press('Escape');

    await showCompany(page, 'All companies');
    await expect(change).toBeVisible();
    await expect(note).toHaveCount(0);
    await expect(end.first()).toBeVisible();
    await expect(await more()).toHaveText(['Move all leads', 'Suspend']);
  });

  test('activity log', async ({ page }) => {
    await page.goto('/admin/activity');
    await expect(page.getByRole('heading', { name: 'Activity log', level: 1 })).toBeVisible();
    await showCompany(page, SNAPSHOT_COMPANY.name);
    await (await hydrated(page.getByLabel('What happened'))).selectOption({ label: 'Lead added' });
    await page.getByLabel('Person', { exact: true }).selectOption({ label: 'Geeta Kumari' });
    // Each choice applies at once, and the address keeps them for the way back.
    await expect(page).toHaveURL(/action=crm\.lead\.create/);
    await expect(page).toHaveURL(/person=/);
    const grid = dataGrid(page, 'Activity log');
    await expect(grid.getByText('Lead added')).toHaveCount(SNAPSHOT_LEADS.length, {
      timeout: 30_000,
    });
    await expectAllInSight(page, page.getByRole('search', { name: 'Narrow the activity log' }));
    await expectNoAxeViolations(page);
    // The window's dates are today's and the last week's.
    await snap(page, 'activity-log', {
      mask: [page.getByLabel('From', { exact: true }), page.getByLabel('To', { exact: true })],
    });
  });

  test('companies', async ({ page }) => {
    await page.goto('/settings/companies');
    await expect(page.getByRole('heading', { name: 'Companies', level: 1 })).toBeVisible();
    await expect(dataGrid(page, 'Companies')).toBeVisible();
    await expectNoAxeViolations(page);
    // RCREF is made whole by a journey of its own (settings-company.spec.ts).
    await snap(page, 'companies', { mask: [rowOf(dataGrid(page, 'Companies'), 'RCREF')] });
  });

  test('a company’s phone, email and website, recorded and taken off again', async ({ page }) => {
    await openCompany(page, 'RCREF');
    const paper = page.getByRole('region', { name: 'On every paper' });
    const title = page.getByRole('heading', { name: 'RCREF', level: 1, exact: true });
    const edit = page.getByRole('link', { name: 'Edit details' });
    const contact = page.getByRole('group', { name: 'How to reach the company' });
    const save = async (phone: string, email: string, website: string) => {
      await (await hydrated(contact.getByLabel('Phone'))).fill(phone);
      await contact.getByLabel('Email').fill(email);
      await contact.getByLabel('Website').fill(website);
      await page.getByRole('button', { name: 'Save changes' }).click();
    };

    await edit.click();
    await expect(contact.getByLabel('Phone')).toHaveValue('');
    await expectNoAxeViolations(page);
    await save('12345', 'office@shaktiprime.com', 'https://shaktiprime.com/');
    await expect(contact.getByText('Please check')).toBeVisible();
    await expect(contact.getByLabel('Phone')).toBeFocused();
    await save('0141-2345678', 'office@shaktiprime.com', 'https://shaktiprime.com/');

    // As it is kept, and as the papers print it.
    await expect(title).toBeVisible();
    await expect(paper.getByText('+91 1412345678')).toBeVisible();
    await expect(paper.getByText('shaktiprime.com', { exact: true })).toBeVisible();
    // Nothing invented stays behind for another journey's papers.
    await edit.click();
    await expect(contact.getByLabel('Website')).toHaveValue('shaktiprime.com');
    await save('', '', '');
    await expect(title).toBeVisible();
    await expect(paper.getByText('+91 1412345678')).toHaveCount(0);
  });

  test('the design preview', async ({ page }) => {
    // The board shows every component in four themes, so axe has the most to read here.
    test.slow();
    await page.goto('/design');
    await expect(page.getByRole('heading', { name: 'Design preview', level: 1 })).toBeVisible();
    await snap(page, 'design');
    // The print previews are the paper templates in sandboxed frames without scripts, where axe
    // cannot run; printed documents are checked by the print module's own tests.
    await expectNoAxeViolations(page, { removeFrames: 'iframe[sandbox]' });
  });
});
