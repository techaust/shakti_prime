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
import { DISCOM_PACK_JOURNEY } from './support/users';

// J10's packs for the electricity company (docs/03-roadmap-appendix/phase4.md §8.3, PRD PRJ-03).
// The seed gives each journey project, in company 1, a PM Surya Ghar project whose flow is at
// feasibility, with no pack yet (`e2e/setup/discom-packs.ts`). The Project Manager prepares a pack
// before sending the gate, sends it (a second pack), and opens the ready pack; the General Manager
// returns the gate and the Project Manager sends it again (a third pack); an engineer on another
// project finds the project, and so its packs, nowhere. No queue on this machine: the render worker
// prints each pack in the app. The steps hand the project from one person to the other, so they
// run in order. No name or number here is client data.
test.describe.configure({ mode: 'serial' });

// The address asks for a tab, a part of the project's page, so the words name no record.
const NOT_FOUND = /^We couldn[’']t find this screen$/;

function projectHref(): string {
  const id = DISCOM_PACK_JOURNEY.projectIds[projectName()];
  return `/projects/${String(DISCOM_PACK_JOURNEY.entityId)}/${id}?tab=subsidy`;
}

/** The Feasibility approval's card on the Subsidy tab. */
function feasibility(page: Page) {
  return page
    .getByRole('listitem')
    .filter({ has: page.getByRole('heading', { name: 'Feasibility', level: 3 }) });
}

/** The card's packs, newest first. */
function packs(page: Page) {
  return feasibility(page)
    .getByRole('region', { name: 'Packs for the electricity company' })
    .getByRole('listitem');
}

/** The PDF behind Open the pack, fetched from the signed address the new tab is sent to. */
async function expectPackOpens(page: Page, open: () => Promise<void>): Promise<void> {
  const signed = page
    .context()
    .waitForEvent('request', (r) => r.url().includes('/api/v1/files/local/'));
  const opened = page.waitForEvent('popup');
  await open();
  const tab = await opened;
  const pdf = await page.request.get((await signed).url());
  expect(pdf.status()).toBe(200);
  expect(pdf.headers()['content-type']).toBe('application/pdf');
  expect((await pdf.body()).subarray(0, 5).toString('latin1')).toBe('%PDF-');
  await tab.close();
}

test.describe('as the Project Manager, the feasibility approval’s packs', () => {
  test.use(signedInAs('projectManager'));

  test('are prepared before sending and again when it is sent, and open when ready', async ({
    page,
  }) => {
    const projectNo = DISCOM_PACK_JOURNEY.projectNo[projectName()];
    await page.goto(projectHref());
    await expect(page.getByRole('heading', { name: projectNo, level: 1 })).toBeVisible();
    const gate = feasibility(page);
    await expect(gate.getByText('No pack has been prepared for this approval yet.')).toBeVisible();

    // What the pack lacks is said before it is made, by the screen each detail is recorded on; it can
    // be prepared all the same.
    const lacks = gate.getByRole('note');
    await expect(lacks).toContainText('This pack will print without these details');
    await expect(lacks).toContainText("On the customer's page: Address");
    await expect(lacks).toContainText(
      'On the order: Solar panels, Inverter and Mounting structure.',
    );

    // Prepared by hand before the gate is sent.
    await (await hydrated(gate.getByRole('button', { name: 'Prepare the pack' }))).click();
    await expect(page.getByText('The pack is being prepared.')).toBeVisible();
    await expect(packs(page)).toHaveCount(1);
    await expect(packs(page).first()).toContainText('Prepared by hand by Deepak Bhardwaj');
    await expect(packs(page).first().getByRole('button', { name: 'Open the pack' })).toBeVisible({
      timeout: 60_000,
    });
    await expectNoAxeViolations(page);
    // The notice closes first, and the card is put in the middle of the screen, clear of the top bar.
    await expect(page.locator('[data-sonner-toast]')).toHaveCount(0, { timeout: 30_000 });
    await gate.evaluate((card) => {
      card.scrollIntoView({ block: 'center' });
    });
    await snap(page, 'discom-packs-card', { element: gate });

    // Sending the gate asks for a second pack.
    await (await hydrated(gate.getByRole('button', { name: 'Send for approval' }))).click();
    await expect(page.getByText('Sent for approval.')).toBeVisible();
    await expect(packs(page)).toHaveCount(2);
    const sent = packs(page).first();
    await expect(sent).toContainText('Prepared when sent by Deepak Bhardwaj');
    await expect(sent.getByRole('button', { name: 'Open the pack' })).toBeVisible({
      timeout: 60_000,
    });
    await expectPackOpens(page, () => sent.getByRole('button', { name: 'Open the pack' }).click());
  });
});

test.describe('as the General Manager, the sent approval', () => {
  test.use(signedInAs('gm'));

  test('is returned with a reason, its packs listed on its card', async ({ page }) => {
    await page.goto(projectHref());
    const gate = feasibility(page);
    await expect(packs(page)).toHaveCount(2);
    await (await hydrated(gate.getByRole('button', { name: 'Record return' }))).click();
    const dialog = page.getByRole('dialog', { name: 'Record a return: Feasibility' });
    await dialog.getByLabel('Reason').fill(DISCOM_PACK_JOURNEY.returnReason);
    await dialog.getByRole('button', { name: 'Record return' }).click();
    await expect(page.getByText('Return recorded.')).toBeVisible();
    await expect(gate.getByText('Returned', { exact: true })).toBeVisible();
  });
});

test.describe('as the Project Manager again, the returned approval', () => {
  test.use(signedInAs('projectManager'));

  test('is sent again, which adds a third pack', async ({ page }) => {
    await page.goto(projectHref());
    const gate = feasibility(page);
    await (await hydrated(gate.getByRole('button', { name: 'Send again' }))).click();
    await expect(page.getByText('Sent for approval.')).toBeVisible();
    await expect(packs(page)).toHaveCount(3);
    await expect(packs(page).first()).toContainText('Prepared when sent again by Deepak Bhardwaj');
    await expect(packs(page).first().getByRole('button', { name: 'Open the pack' })).toBeVisible({
      timeout: 60_000,
    });
    await expectNoAxeViolations(page);
  });
});

test.describe('as a Field Engineer on another project', () => {
  test.use(signedInAs('fieldEngineer'));

  test('finds neither the project nor its packs', async ({ page }) => {
    await page.goto(projectHref());
    await expect(page.getByRole('heading', { name: NOT_FOUND })).toBeVisible();
    await expect(page.getByText('Packs for the electricity company')).toHaveCount(0);
  });
});
