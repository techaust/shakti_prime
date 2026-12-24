import {
  expect,
  expectNoAxeViolations,
  hydrated,
  signedInAs,
  showCompany,
  snap,
  test,
} from './support/fixtures';

// Saving a role signs out everyone who holds it, the journeys' own people included, so these
// journeys change a choice and undo it; the save itself is covered by the command's tests.

test.describe('as an Executive, acting for every company', () => {
  test.use(signedInAs('executive'));

  test('the roles, and a change undone on one role', async ({ page }) => {
    await page.goto('/admin/roles');
    await expect(page.getByRole('heading', { name: 'Roles', level: 1 })).toBeVisible();
    await showCompany(page, 'All companies');
    await expectNoAxeViolations(page);
    // Holder counts change as other journeys invite people, so they are masked (a column on a
    // desktop, a line of each card on a phone); the names and grants do not change.
    await snap(page, 'roles', { mask: [page.getByText(/^(\d+ (person|people)|No one)$/)] });

    await page.getByRole('link', { name: 'Store Manager', exact: true }).click();
    await expect(page.getByRole('heading', { name: 'Store Manager', level: 1 })).toBeVisible();
    // The Co-pilot's notes are an agent's alone: the editor never offers them to a staff role.
    const seeLeads = await hydrated(page.getByLabel('See leads'));
    await expect(page.getByLabel('Write call briefs and call summaries')).toHaveCount(0);
    await expectNoAxeViolations(page);
    await snap(page, 'role');

    // Changed, it stays where it is, says what it was and is counted; undone, nothing is left.
    const unsaved = page.getByText('1 change not saved').filter({ visible: true });
    const undo = page.getByRole('button', { name: 'Undo changes' });
    const save = page.getByRole('button', { name: 'Save changes' });
    await expect(save).toHaveAttribute('aria-disabled', 'true');
    const before = await seeLeads.inputValue();
    await seeLeads.selectOption('none');
    await expect(unsaved).toBeVisible();
    await expect(page.getByText('Was Own', { exact: true })).toBeVisible();
    await expect(save).not.toHaveAttribute('aria-disabled');
    await expectNoAxeViolations(page);
    await snap(page, 'role-changed');

    // Save asks with the list of changes; nobody presses it here.
    await save.click();
    const question = page.getByRole('dialog', { name: 'Save what Store Manager can do?' });
    await expect(question.getByRole('listitem')).toContainText(['See leads: Not given']);
    await expectNoAxeViolations(page, { include: '[role="dialog"]' });
    await question.getByRole('button', { name: 'Cancel' }).click();
    await expect(save).toBeFocused();
    await undo.click();
    await expect(seeLeads).toHaveValue(before);
    await expect(unsaved).toHaveCount(0);

    // What it is not given, and what only other roles can have, with why; found by part of a name.
    await page.getByRole('link', { name: /^Other roles only/ }).click();
    await expect(page.getByText('Only the Executive role can have this.').first()).toBeVisible();
    await page.getByRole('link', { name: /^Not given/ }).click();
    await page.getByRole('searchbox', { name: 'Find a permission' }).fill('count st');
    await expect(
      page.getByRole('main').getByRole('listitem').filter({ hasText: 'stock' }),
    ).toHaveCount(1);
    await expectNoAxeViolations(page);
    await page.getByRole('searchbox', { name: 'Find a permission' }).fill('zzz');
    await expect(page.getByText('No permission has that name. Try another word.')).toBeVisible();
  });
});

test.describe('as a General Manager', () => {
  test.use(signedInAs('gm'));

  test('cannot open the roles', async ({ page }) => {
    await page.goto('/admin/roles');
    await expect(page.getByRole('heading', { name: 'Roles', level: 1 })).toHaveCount(0);
  });
});
