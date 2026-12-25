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
import { noticeGone, onProject, projectHref } from './support/projects';
import { DISCOM_PACK_JOURNEY } from './support/users';

// J10's packs for the electricity company (docs/03-roadmap-appendix/phase4.md §8.3, PRD PRJ-03), on
// the page Send for approval (docs/runs/phase7/vs-projects.md, point 14). The seed gives each
// journey project, in company 1, a PM Surya Ghar project whose flow is at feasibility, with no pack
// yet (`e2e/setup/discom-packs.ts`). The Project Manager prepares a pack before sending the gate,
// sends it (a second pack), and opens the ready pack; the General Manager records that it came back
// and the Project Manager sends it again (a third pack); an engineer on another project finds the
// project, and so its packs, nowhere. No queue on this machine: the render worker prints each pack
// in the app. The steps hand the project from one person to the other, so they run in order. No
// name or number here is client data.
test.describe.configure({ mode: 'serial' });

const J = DISCOM_PACK_JOURNEY;
const here = () => projectHref(J.entityId, J.projectIds[projectName()]);
const opened = (page: Page) =>
  onProject(page, `${J.customer}, ${J.village}`, J.projectNo[projectName()]);

/** The packs of an approval that was sent, on the same page. */
const sentPacks = (page: Page) => page.getByRole('region', { name: 'Feasibility' });

const openPack = (page: Page) => page.getByRole('button', { name: 'Open the pack' });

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
    await page.goto(here());
    await opened(page);
    await (await hydrated(page.getByRole('link', { name: 'Send for approval' }))).click();
    const pack = page.getByRole('region', { name: /Look at the pack/ });
    await expect(pack.getByText('No pack has been prepared for this approval yet.')).toBeVisible();

    // What the pack lacks is said before it is made, by the screen each detail is recorded on; it can
    // be prepared all the same.
    const lacks = pack.getByRole('note');
    await expect(lacks).toContainText('This pack will print without these details');
    await expect(lacks).toContainText("On the customer's page: Address");
    await expect(lacks).toContainText(
      'On the order: Solar panels, Inverter and Mounting structure.',
    );

    // Prepared by hand before the papers are sent.
    await (await hydrated(pack.getByRole('button', { name: 'Prepare the pack' }))).click();
    await expect(page.getByText('The pack is being prepared.')).toBeVisible();
    await expect(pack).toContainText('Prepared by hand by Deepak Bhardwaj');
    await expect(openPack(page)).toBeVisible({ timeout: 60_000 });
    await expect(pack.getByRole('button', { name: 'Prepare again' })).toBeVisible();
    await expectNoAxeViolations(page);
    await noticeGone(page);
    await snap(page, 'project-send', { mask: [page.getByLabel('Handed in on')] });

    // Sending the papers asks for a second pack.
    await page.getByRole('button', { name: 'Send for approval' }).click();
    await expect(page.getByText('Recorded as sent.')).toBeVisible();
    await opened(page);
    // The same page now shows what was sent, to open again.
    await page
      .getByRole('list', { name: 'What Feasibility needs' })
      .getByRole('link', { name: 'Open the pack' })
      .click();
    await expect(page.getByRole('heading', { name: 'What was sent', level: 1 })).toBeVisible();
    await expect(sentPacks(page)).toContainText('Prepared when sent by Deepak Bhardwaj');
    await expect(openPack(page).first()).toBeVisible({ timeout: 60_000 });
    await expect(sentPacks(page).getByText('Earlier packs')).toBeVisible();
    await expectPackOpens(page, () => openPack(page).first().click());
    await expectNoAxeViolations(page);
  });
});

test.describe('as the General Manager, the sent approval', () => {
  test.use(signedInAs('gm'));

  test('comes back with a reason, its packs still there to open', async ({ page }) => {
    await page.goto(`${here()}/send`);
    await expect(sentPacks(page)).toContainText('Prepared when sent by Deepak Bhardwaj');
    await page.goto(`${here()}/answer`);
    await (await hydrated(page.getByRole('radio', { name: 'Sent back' }))).check();
    await page.getByLabel('What did they say?').fill(J.returnReason);
    await page.getByRole('button', { name: 'Record the return' }).click();
    await expect(page.getByText('It is recorded that the papers came back.')).toBeVisible();
    await opened(page);
  });
});

test.describe('as the Project Manager again, the returned approval', () => {
  test.use(signedInAs('projectManager'));

  test('is sent again, which adds a third pack', async ({ page }) => {
    await page.goto(`${here()}/send`);
    await (await hydrated(page.getByRole('button', { name: 'Send again' }))).click();
    await expect(page.getByText('Recorded as sent.')).toBeVisible();
    await opened(page);
    await page.goto(`${here()}/send`);
    await expect(sentPacks(page)).toContainText('Prepared when sent again by Deepak Bhardwaj');
    await expect(openPack(page).first()).toBeVisible({ timeout: 60_000 });
    const earlier = sentPacks(page)
      .locator('details, div')
      .filter({ hasText: /^Earlier packs/ });
    await expect(earlier.first()).toContainText('2');
    await expectNoAxeViolations(page);
  });
});

test.describe('as a Field Engineer on another project', () => {
  test.use(signedInAs('fieldEngineer'));

  test('finds neither the project nor its packs', async ({ page }) => {
    await page.goto(here());
    await expect(
      page.getByRole('heading', { name: "We couldn't find this project" }),
    ).toBeVisible();
    await page.goto(`${here()}/send`);
    await expect(
      page.getByRole('heading', { name: "We couldn't find this project" }),
    ).toBeVisible();
    await expect(page.getByText('Prepared')).toHaveCount(0);
  });
});
