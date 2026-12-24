import type { Locator, Page } from '@playwright/test';
import {
  expect,
  expectNoAxeViolations,
  hydrated,
  openPhoneMenu,
  projectName,
  signedInAs,
  snap,
  test,
} from './support/fixtures';
import { DISPATCH_JOURNEY, HANDOVER_JOURNEY, PROJECT_JOURNEY } from './support/users';

// J11's handover, warranty and CMC register (docs/03-roadmap-appendix/phase4.md §9.1). The seed
// (`e2e/setup/project-handover.ts`) gives each journey project, in company 1, a standard project
// with every step done whose order delivered two pumps by serial, and a PM Surya Ghar project whose
// maintenance contract is due. The Project Manager completes the first: the handover is recorded,
// each pump's warranty starts that day, and the handover kit is printed and opens, and still opens
// while it is prepared again. The General
// Manager renews the second from Projects › CMC register, and is told what the kit will lack before
// recording a net meter's approval, which hands a PM Surya Ghar project over. The Field Engineer, on
// another project, cannot open either the handover or the register.
// No name or figure here is client data.

const NOT_FOUND = /^We couldn[’']t find this screen$/;

/** Today in India as the screens print a date (DD-MM-YYYY). */
function todayInIndia(): string {
  const parts = new Intl.DateTimeFormat('en-GB', {
    timeZone: 'Asia/Kolkata',
    day: '2-digit',
    month: '2-digit',
    year: 'numeric',
  }).formatToParts(new Date());
  const part = (type: string) => parts.find((p) => p.type === type)?.value ?? '';
  return `${part('day')}-${part('month')}-${part('year')}`;
}

/** A table on wider screens, a card per row on a phone: whichever is shown. */
function tableOrCards(page: Page, name: string): Locator {
  return page.getByRole('table', { name }).or(page.getByRole('list', { name }));
}

/** Opens Papers and approvals from the menu, and gives back the tabs of its screens. */
async function papersAndApprovals(page: Page): Promise<Locator> {
  // On a phone the menu is drawn only once it is opened.
  if (projectName() === 'phone') await openPhoneMenu(page);
  const menu = page.getByRole('navigation', { name: 'Main menu' });
  await (await hydrated(menu.getByRole('link', { name: 'Papers and approvals' }).first())).click();
  await expect(page.getByRole('heading', { name: 'Documents to check', level: 1 })).toBeVisible();
  return page.getByRole('navigation', { name: 'Pages of Papers and approvals' });
}

test.describe('as the Project Manager, a project whose pumps were delivered', () => {
  test.use(signedInAs('projectManager'));

  test('is completed: each pump’s warranty starts that day, and the kit is printed and opens', async ({
    page,
  }) => {
    const projectNo = HANDOVER_JOURNEY.completed[projectName()];
    const href = `/projects/${String(HANDOVER_JOURNEY.entityId)}/${HANDOVER_JOURNEY.completedIds[projectName()]}`;
    await page.goto(`${href}?tab=handover`);
    await expect(page.getByRole('heading', { name: projectNo, level: 1 })).toBeVisible();
    const tabs = page.getByRole('navigation', { name: 'Project sections' });
    await expect(tabs.getByRole('link', { name: 'Handover' })).toHaveAttribute(
      'aria-current',
      'page',
    );
    await expect(
      page.getByText('The handover is recorded when the project is completed.', { exact: false }),
    ).toBeVisible();
    await expectNoAxeViolations(page);

    await (await hydrated(page.getByRole('button', { name: 'Complete project' }))).click();
    const dialog = page.getByRole('dialog', { name: `Complete ${projectNo}` });
    await expect(dialog.getByText('The project has no visits still to come.')).toBeVisible();
    await dialog.getByRole('button', { name: 'Complete project' }).click();
    await expect(page.getByText('Project completed.')).toBeVisible();

    // The tab is drawn again with the handover: each delivered pump's warranty starts today.
    const cards = tableOrCards(page, 'The warranty of each installed product');
    const prefix = HANDOVER_JOURNEY.serialPrefix[projectName()];
    for (const serial of [`${prefix}1`, `${prefix}2`]) {
      await expect(cards).toContainText(serial);
    }
    await expect(cards.getByText(todayInIndia()).first()).toBeVisible();
    await expect(page.getByText('The handover day')).toBeVisible();

    // No queue on this machine: the worker prints the kit in the app, often before the tab is
    // drawn again; otherwise the tab says it is being prepared and asks until it is ready.
    const kit = page.getByRole('region', { name: 'Handover kit', exact: true });
    const open = kit.getByRole('button', { name: 'Open the kit' });
    await expect(open).toBeVisible({ timeout: 90_000 });
    // The customer has no WhatsApp chat, so the tab says the kit did not reach them.
    await expect(
      page.getByText(
        'The kit did not reach the customer on WhatsApp. Open it to share it another way.',
      ),
    ).toBeVisible();
    await expectNoAxeViolations(page);
    await expect(page.locator('[data-sonner-toast]')).toHaveCount(0, { timeout: 30_000 });
    await snap(page, 'project-handover');

    // The new tab is sent to the file's signed address; the address itself is fetched here, since
    // a browser without a PDF viewer saves a PDF rather than showing it.
    const signed = page
      .context()
      .waitForEvent('request', (r) => r.url().includes('/api/v1/files/local/'));
    const opened = page.waitForEvent('popup');
    await open.click();
    const tab = await opened;
    const pdf = await page.request.get((await signed).url());
    expect(pdf.status()).toBe(200);
    expect(pdf.headers()['content-type']).toBe('application/pdf');
    expect((await pdf.body()).subarray(0, 5).toString('latin1')).toBe('%PDF-');
    await tab.close();

    // Prepared again: the kit attached before still opens while the new one is made.
    await kit.getByRole('button', { name: 'Prepare the kit again' }).click();
    await expect(
      page.getByText('The kit is being prepared again. The customer is not sent it again.'),
    ).toBeVisible();
    await expect(open).toBeVisible();
    await expectNoAxeViolations(page);
  });
});

test.describe('as the Project Manager, the way to the CMC register', () => {
  test.use(signedInAs('projectManager'));

  test('is a tab of Papers and approvals', async ({ page }) => {
    await page.goto('/home');
    const tabs = await papersAndApprovals(page);
    await (await hydrated(tabs.getByRole('link', { name: 'CMC register' }))).click();
    await expect(page.getByRole('heading', { name: 'CMC register', level: 1 })).toBeVisible();
  });
});

test.describe('as the General Manager, Projects › CMC register', () => {
  // One after the other: the second pictures the counts, which the first one's renewal changes.
  test.describe.configure({ mode: 'default' });
  test.use(signedInAs('gm'));

  test('lists the contracts due, and renews one, which then runs', async ({ page }) => {
    const projectNo = HANDOVER_JOURNEY.due[projectName()];
    await page.goto('/projects/cmc');
    await expect(page.getByRole('heading', { name: 'CMC register', level: 1 })).toBeVisible();
    const states = page.getByRole('navigation', { name: 'Contracts by status' });
    await expect(states.getByRole('link', { name: /^Due for renewal/ })).toHaveAttribute(
      'aria-current',
      'page',
    );
    const list = tableOrCards(page, 'Maintenance contracts');
    await expect(list).toContainText(projectNo);
    await expect(list).toContainText(HANDOVER_JOURNEY.rooftop[projectName()]);
    await expectNoAxeViolations(page);

    await (await hydrated(page.getByRole('button', { name: `Renew ${projectNo}` }))).click();
    const dialog = page.getByRole('dialog', {
      name: `Renew the maintenance contract of ${projectNo}`,
    });
    await expect(
      dialog.getByText('The new one starts the next day.', { exact: false }),
    ).toBeVisible();
    await expect(dialog.getByLabel('Renew for')).toHaveValue('1');
    await expectNoAxeViolations(page);
    await dialog.getByRole('button', { name: 'Renew', exact: true }).click();
    await expect(page.getByText('The maintenance contract was renewed.')).toBeVisible();
    await expect(page.getByRole('button', { name: `Renew ${projectNo}` })).toHaveCount(0);

    // The next term runs, and its project's Handover tab says so.
    await states.getByRole('link', { name: /^Running/ }).click();
    await expect(states.getByRole('link', { name: /^Running/ })).toHaveAttribute(
      'aria-current',
      'page',
    );
    const running = tableOrCards(page, 'Maintenance contracts');
    await running.getByRole('link', { name: projectNo }).click();
    await expect(page.getByRole('heading', { name: projectNo, level: 1 })).toBeVisible();
    const contract = page.getByRole('region', { name: 'Maintenance contract (CMC)' });
    await expect(contract.getByText('Running')).toBeVisible();
    await expect(contract.getByText('1 year')).toBeVisible();
  });

  test('lists the contracts that ended, each offered for renewal', async ({ page }) => {
    await page.goto(`/projects/cmc?company=${String(HANDOVER_JOURNEY.entityId)}&state=expired`);
    await expect(page.getByRole('heading', { name: 'CMC register', level: 1 })).toBeVisible();
    const list = tableOrCards(page, 'Maintenance contracts');
    await expect(list).toContainText(HANDOVER_JOURNEY.ended);
    await expect(list).toContainText(HANDOVER_JOURNEY.endedCustomer);
    await expect(
      page.getByRole('button', { name: `Renew ${HANDOVER_JOURNEY.ended}` }),
    ).toBeVisible();
    await expectNoAxeViolations(page);
    await snap(page, 'cmc-register');
  });
});

test.describe('as the General Manager, a PM Surya Ghar project’s handover', () => {
  test.use(signedInAs('gm'));

  const subsidyTab = (projectId: string) =>
    `/projects/${String(HANDOVER_JOURNEY.entityId)}/${projectId}?tab=subsidy`;

  test('the net meter’s approval names what the kit will print without, before it is made', async ({
    page,
  }) => {
    await page.goto(subsidyTab(HANDOVER_JOURNEY.netMeterId));
    const gate = page
      .getByRole('listitem')
      .filter({ has: page.getByRole('heading', { name: 'Net meter', level: 3 }) });
    await (await hydrated(gate.getByRole('button', { name: 'Record approval' }))).click();
    const dialog = page.getByRole('dialog', { name: 'Record the approval: Net meter' });
    const lacks = dialog.getByRole('note');
    await expect(lacks).toContainText(
      'The handover kit will print without these details, which are not recorded yet:',
    );
    await expect(lacks).toContainText(
      `On the item in the Catalogue: warranty months of ${DISPATCH_JOURNEY.panel.name}.`,
    );
    await expect(lacks).toContainText("In the project's documents: Commissioning report");
    // The approval stays possible.
    await expect(dialog.getByRole('button', { name: 'Record approval' })).toBeEnabled();
    await expectNoAxeViolations(page);
    await dialog.getByRole('button', { name: 'Go back' }).click();
    await expect(dialog).toBeHidden();

    // A return hands nothing over, so its dialog says nothing of the kit.
    await gate.getByRole('button', { name: 'Record return' }).click();
    const back = page.getByRole('dialog', { name: 'Record a return: Net meter' });
    await expect(back.getByLabel('Reason')).toBeVisible();
    await expect(back.getByRole('note')).toHaveCount(0);
  });

  test('the subsidy’s credit makes no kit, so its dialog names nothing', async ({ page }) => {
    await page.goto(subsidyTab(HANDOVER_JOURNEY.creditWaitsId));
    await (await hydrated(page.getByRole('button', { name: 'Subsidy received' }))).click();
    const dialog = page.getByRole('dialog', { name: 'Record the subsidy' });
    await expect(dialog.getByRole('button', { name: 'Record subsidy' })).toBeVisible();
    // A note would come a moment after the dialog, so it is looked for after the slower check.
    await expectNoAxeViolations(page);
    await expect(dialog.getByRole('note')).toHaveCount(0);
  });
});

test.describe('as the Field Engineer, on another project', () => {
  test.use(signedInAs('fieldEngineer'));

  test('sees no handover of a project they are not on, and no CMC register', async ({ page }) => {
    const other = HANDOVER_JOURNEY.completedIds[projectName()];
    await page.goto(`/projects/${String(HANDOVER_JOURNEY.entityId)}/${other}?tab=handover`);
    await expect(page.getByRole('heading', { name: NOT_FOUND })).toBeVisible();
    await page.goto('/projects/cmc');
    await expect(page.getByRole('heading', { name: NOT_FOUND })).toBeVisible();

    // Their own project's Handover tab says when the handover comes.
    const mine = PROJECT_JOURNEY.ids.engineered[projectName()];
    await page.goto(`/projects/${String(PROJECT_JOURNEY.entityId)}/${mine}?tab=handover`);
    await expect(
      page.getByRole('heading', { name: PROJECT_JOURNEY.engineered[projectName()], level: 1 }),
    ).toBeVisible();
    await expect(
      page.getByText('The handover is recorded when the project is completed.', { exact: false }),
    ).toBeVisible();
    await expectNoAxeViolations(page);
    await snap(page, 'project-handover-before');

    // The register is a tab of Papers and approvals, for whoever may open it.
    const tabs = await papersAndApprovals(page);
    await expect(tabs).toHaveCount(0);
    await expect(page.getByRole('link', { name: 'CMC register' })).toHaveCount(0);
  });
});
