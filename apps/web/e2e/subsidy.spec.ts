import type { Page } from '@playwright/test';
import {
  expect,
  expectNoAxeViolations,
  hydrated,
  projectName,
  signedInAs,
  snap,
  test,
} from './support/fixtures';
import { SUBSIDY_JOURNEY } from './support/users';

// J4's PM Surya Ghar screens (docs/03-roadmap-appendix/phase4.md §7.1, PRD PRJ-02). The seed gives
// each journey project, in company 1, a PM Surya Ghar project whose flow is at feasibility, with the
// portal registration approved, the sanctioned load recorded and the load letter filed
// (`e2e/setup/subsidy.ts`). The Project Manager sends the feasibility gate; the General Manager
// finds it among the approvals waiting and returns it with a reason; the Project Manager sends it
// again; the General Manager records the approval, which moves the project to the agreement and
// fixes the sanctioned load. The steps hand the project from one person to the other, so they run
// in order. No name or number here is client data.
test.describe.configure({ mode: 'serial' });

function projectHref(): string {
  const id = SUBSIDY_JOURNEY.projectIds[projectName()];
  return `/projects/${String(SUBSIDY_JOURNEY.entityId)}/${id}?tab=subsidy`;
}

/** The Feasibility approval's card on the Subsidy tab. */
function feasibility(page: Page) {
  return page
    .getByRole('listitem')
    .filter({ has: page.getByRole('heading', { name: 'Feasibility', level: 3 }) });
}

test.describe('as the Project Manager, the feasibility approval', () => {
  test.use(signedInAs('projectManager'));

  test('is sent with its documents filed, and its approval is left to someone else', async ({
    page,
  }) => {
    const projectNo = SUBSIDY_JOURNEY.projectNo[projectName()];
    await page.goto(projectHref());
    await expect(page.getByRole('heading', { name: projectNo, level: 1 })).toBeVisible();
    await expect(page.getByRole('link', { name: 'Subsidy', exact: true })).toHaveAttribute(
      'aria-current',
      'page',
    );
    await expect(page.getByText('Feasibility', { exact: true }).first()).toBeVisible();
    const gate = feasibility(page);
    await expect(gate.getByText('Not sent yet')).toBeVisible();
    await expect(gate.getByText('Sanctioned load letter')).toBeVisible();
    // The portal registration was approved before, with its history.
    const registration = page
      .getByRole('listitem')
      .filter({ has: page.getByRole('heading', { name: 'Portal registration', level: 3 }) });
    await expect(registration.getByText('Approved', { exact: true })).toBeVisible();
    // The next step is the approval, whose card is below.
    await expect(
      page.getByText("The next step is this stage's approval, under Approvals below."),
    ).toBeVisible();
    await expectNoAxeViolations(page);
    await snap(page, 'subsidy-tab');

    // What Cancel ends is said on its button and in its question: the project, not its steps alone.
    await (await hydrated(page.getByRole('button', { name: 'Cancel project' }))).click();
    const cancel = page.getByRole('dialog', { name: `Cancel ${projectNo}` });
    await expect(cancel).toContainText('This cancels the whole project, with its subsidy steps.');
    await expect(cancel).toContainText(
      'Visits already booked stay until you cancel them on the visit schedule.',
    );
    await cancel.getByRole('button', { name: 'Cancel project' }).click();
    const missing = cancel.getByText('Write the reason, at least 3 characters.');
    await expect(missing).toBeVisible();
    await cancel.getByLabel('Reason').fill('The customer moved away');
    await expect(missing).toBeHidden();
    await expectNoAxeViolations(page);
    await cancel.getByRole('button', { name: 'Go back' }).click();
    await expect(cancel).toBeHidden();

    await (await hydrated(gate.getByRole('button', { name: 'Send for approval' }))).click();
    await expect(page.getByText('Sent for approval.')).toBeVisible();
    await expect(gate.getByText('Waiting for approval')).toBeVisible();
    // The sender records no approval of their own.
    await expect(gate.getByRole('button', { name: 'Record approval' })).toHaveCount(0);
    await expect(
      gate.getByText('You sent this for approval, so someone else records the decision.'),
    ).toBeVisible();
    // The load the gate went with is frozen until the approval is decided or returned.
    await expect(page.getByLabel('Sanctioned load (kW)')).toHaveAttribute('readonly', '');
    await expect(
      page.getByText(
        'Sent with the feasibility approval. It can change only if the approval is returned.',
      ),
    ).toBeVisible();
  });
});

test.describe('as the General Manager, the approvals waiting', () => {
  test.use(signedInAs('gm'));

  test('list the feasibility approval, which is returned with a reason', async ({ page }) => {
    const projectNo = SUBSIDY_JOURNEY.projectNo[projectName()];
    await page.goto('/projects/subsidy');
    await expect(page.getByRole('heading', { name: 'Subsidy approvals', level: 1 })).toBeVisible();
    const waiting = page.getByRole('table', {
      name: 'Approvals waiting, the longest waiting first',
    });
    const row = waiting.getByRole('row').filter({ hasText: projectNo });
    await expect(row).toContainText('Feasibility');
    await expect(row).toContainText('Waiting for approval');
    await expectNoAxeViolations(page);

    await row.getByRole('link', { name: projectNo }).click();
    await expect(page.getByRole('heading', { name: projectNo, level: 1 })).toBeVisible();
    const gate = feasibility(page);
    await (await hydrated(gate.getByRole('button', { name: 'Record return' }))).click();
    const dialog = page.getByRole('dialog', { name: 'Record a return: Feasibility' });
    await expect(dialog).toBeVisible();
    await dialog.getByRole('button', { name: 'Record return' }).click();
    await expect(dialog.getByText('Write the reason, at least 3 characters.')).toBeVisible();
    await dialog.getByLabel('Reason').fill(SUBSIDY_JOURNEY.returnReason);
    await expect(dialog.getByText('Write the reason, at least 3 characters.')).toBeHidden();
    await expectNoAxeViolations(page);
    await snap(page, 'subsidy-return-dialog', { element: dialog });
    await dialog.getByRole('button', { name: 'Record return' }).click();
    await expect(page.getByText('Return recorded.')).toBeVisible();
    await expect(gate.getByText('Returned', { exact: true })).toBeVisible();
    await expect(
      gate.getByText(`Why it was returned: ${SUBSIDY_JOURNEY.returnReason}`).first(),
    ).toBeVisible();
  });
});

test.describe('as the Project Manager again, the returned approval', () => {
  test.use(signedInAs('projectManager'));

  test('is sent again, its reason kept in the history', async ({ page }) => {
    await page.goto(projectHref());
    const gate = feasibility(page);
    await expect(gate.getByText('Returned', { exact: true })).toBeVisible();
    await (await hydrated(gate.getByRole('button', { name: 'Send again' }))).click();
    await expect(page.getByText('Sent for approval.')).toBeVisible();
    await expect(gate.getByText('Waiting for approval')).toBeVisible();
    const history = gate.getByRole('list', { name: 'History' });
    await expect(history.getByRole('listitem')).toHaveCount(3);
    await expect(history).toContainText(`Why it was returned: ${SUBSIDY_JOURNEY.returnReason}`);
    await expect(history).toContainText('Sent again by');
  });
});

test.describe('as the General Manager again, the approval', () => {
  test.use(signedInAs('gm'));

  test('is recorded, the project moves to the agreement and the sanctioned load is fixed', async ({
    page,
  }) => {
    await page.goto(projectHref());
    const gate = feasibility(page);
    await (await hydrated(gate.getByRole('button', { name: 'Record approval' }))).click();
    const dialog = page.getByRole('dialog', { name: 'Record the approval: Feasibility' });
    await expect(
      dialog.getByText(
        `The sanctioned load of ${SUBSIDY_JOURNEY.load} kW is fixed from then on and can no longer change.`,
      ),
    ).toBeVisible();
    await dialog.getByRole('button', { name: 'Record approval' }).click();
    await expect(page.getByText('Approval recorded. The project moved on.')).toBeVisible();
    await expect(gate.getByText('Approved', { exact: true })).toBeVisible();
    await expect(page.getByText('Agreement', { exact: true }).first()).toBeVisible();

    // The load can no longer be changed: its field is read only and says why.
    const load = page.getByLabel('Sanctioned load (kW)');
    await expect(load).toHaveValue(SUBSIDY_JOURNEY.load);
    await expect(load).toHaveAttribute('readonly', '');
    await expect(
      page.getByText('Fixed when feasibility was approved. It can no longer change.'),
    ).toBeVisible();
    await expectNoAxeViolations(page);
  });
});
