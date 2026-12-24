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
import { FIELD_PHONES, SNAPSHOT_COMPANY } from './support/users';

// F1 (docs/03-roadmap-appendix/phase4.md §6.4): Admin › People, a person's phones. An Executive signs a
// lost phone out of the field app; the phone's next call to the BOS is refused (mobile-auth.test.ts).

test.describe('as an Executive', () => {
  test.use(signedInAs('executive'));

  test('sees a person’s phones', async ({ page }) => {
    await page.goto('/admin/users?view=all');
    await showCompany(page, SNAPSHOT_COMPANY.name);
    await dataGrid(page, 'People').getByRole('link', { name: 'Geeta Kumari', exact: true }).click();
    const phones = page.getByRole('region', { name: 'Phones with the field app' });
    const phone = rowOf(dataGrid(page, 'Phones with the field app'), FIELD_PHONES.snapshot.model);
    await expect(phone).toBeVisible();
    await expect(phone.getByText('App version 1.0.0')).toBeVisible();
    // G4: how its sync stands, as the mobile routes keep it.
    await expect(phone.getByText(/^Last synced /)).toBeVisible();
    await expect(
      phone.getByText(/^Waiting on the phone at .+: 3 changes, 2 photos \(the oldest taken .+\)$/),
    ).toBeVisible();
    await expectNoAxeViolations(page);
    await snap(page, 'team-member-phones', {
      element: phones,
      mask: [phones.getByText(/\d{2}-\d{2}-\d{4}/)],
    });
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
    const phones = dataGrid(page, 'Phones with the field app');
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
    await page.locator('summary').filter({ hasText: 'Phones signed out' }).click();
    await expect(
      dataGrid(page, 'Phones signed out of the field app').getByText('Signed out from the website'),
    ).toBeVisible();
  });
});
