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
import { noticeGone, onProject, projectHref, tabsOf } from './support/projects';
import { DISPATCH_JOURNEY, HANDOVER_JOURNEY, PROJECT_JOURNEY } from './support/users';

// J11's handover, warranty and maintenance contracts (docs/runs/phase7/vs-projects.md, points 6 and
// 19). The seed
// (`e2e/setup/project-handover.ts`) gives each journey project, in company 1, a standard project
// with every step done whose order delivered two pumps by serial, and a PM Surya Ghar project whose
// maintenance contract is due. The Project Manager completes the first: the handover is recorded,
// each pump's warranty starts that day, and the handover kit is printed and opens, and still opens
// while it is prepared again. The General
// Manager renews the second under Projects › Maintenance contracts, and is told what the kit will lack before
// recording a net meter's approval, which hands a PM Surya Ghar project over. The Field Engineer, on
// another project, can open neither the handover nor the contracts.
// No name or figure here is client data.

const NOT_HERE = "We couldn't find this project";
const NOT_FOUND = /^We couldn[’']t find this screen$/;
const J = HANDOVER_JOURNEY;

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

test.describe('as the Project Manager, a project whose pumps were delivered', () => {
  test.use(signedInAs('projectManager'));

  test('is completed: each pump’s warranty starts that day, and the kit is printed and opens', async ({
    page,
  }) => {
    const number = { 'desktop-light': 1, 'desktop-dark': 2, phone: 3 }[projectName()];
    const customer = `${J.customer} ${String(number)}, ${J.village}`;
    await page.goto(projectHref(J.entityId, J.completedIds[projectName()], 'handover'));
    await onProject(page, customer, J.completed[projectName()]);
    await expect(tabsOf(page).getByRole('link', { name: 'Handover' })).toHaveAttribute(
      'aria-current',
      'page',
    );
    await expect(page.getByText('Not handed over yet')).toBeVisible();
    await expect(
      page.getByText('The handover is recorded when the project is completed.', { exact: false }),
    ).toBeVisible();
    await expectNoAxeViolations(page);

    // Every step is done, so finishing it is what the page asks for; it asks first.
    await expect(page.getByText('Every step is done').first()).toBeVisible();
    await (await hydrated(page.getByRole('button', { name: 'Complete the project' }))).click();
    const dialog = page.getByRole('alertdialog', {
      name: `Complete the project of ${customer}?`,
    });
    await expect(dialog.getByText('The project has no visits still to come.')).toBeVisible();
    await expectNoAxeViolations(page);
    await dialog.getByRole('button', { name: 'Complete the project' }).click();
    await expect(page.getByText('Project completed.')).toBeVisible();
    await expect(page.getByText('This project is finished')).toBeVisible();

    // The tab is drawn again with the handover: each delivered pump's warranty starts today.
    const cards = dataGrid(page, 'The warranty of each installed product');
    const prefix = J.serialPrefix[projectName()];
    for (const serial of [`${prefix}1`, `${prefix}2`]) {
      await expect(cards).toContainText(serial);
    }
    await expect(cards.getByText(todayInIndia()).first()).toBeVisible();
    await expect(page.getByText(`From the handover day, ${todayInIndia()}`)).toBeVisible();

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
    // The button to open it stands once on the page.
    await expect(page.getByRole('button', { name: 'Open the kit' })).toHaveCount(1);
    await noticeGone(page);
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

    // It stands among the finished ones, with how and when it ended.
    await page.goto(`/projects?view=finished&q=${encodeURIComponent(J.completed[projectName()])}`);
    await expect(page.getByRole('main').getByText('Completed').first()).toBeAttached();
    await expectNoAxeViolations(page);
    await snap(page, 'projects-finished', {
      mask: [page.getByRole('navigation', { name: 'Views of the projects' }).locator('span')],
    });
  });
});

test.describe('as the General Manager, Projects › Maintenance contracts', () => {
  // One after the other: the second pictures the counts, which the first one's renewal changes.
  test.describe.configure({ mode: 'default' });
  test.use(signedInAs('gm'));

  test('lists the contracts due, and renews one, which then runs', async ({ page }) => {
    const projectNo = J.due[projectName()];
    const customer = `${J.rooftop[projectName()]}, ${J.village}`;
    // The register's old address opens the view.
    await page.goto('/projects/cmc');
    await expect(page).toHaveURL(/\/projects\?view=contracts/);
    const views = page.getByRole('navigation', { name: 'Views of the projects' });
    await expect(views.getByRole('link', { name: /^Maintenance contracts/ })).toHaveAttribute(
      'aria-current',
      'page',
    );
    const list = dataGrid(page, 'Maintenance contracts');
    const row = rowOf(list, projectNo);
    await expect(row).toContainText(J.rooftop[projectName()]);
    await expect(row).toContainText('Due for renewal');
    await expectNoAxeViolations(page);

    await (
      await hydrated(row.getByRole('button', { name: `Renew the contract of ${customer}` }))
    ).click();
    const dialog = page.getByRole('alertdialog', { name: `Renew the contract of ${customer}?` });
    await expect(
      dialog.getByText('The new one starts the next day.', { exact: false }),
    ).toBeVisible();
    await expect(dialog.getByLabel('Renew for')).toHaveValue('1');
    await expectNoAxeViolations(page);
    await dialog.getByRole('button', { name: 'Renew the contract' }).click();
    await expect(page.getByText('The maintenance contract was renewed.')).toBeVisible();
    await expect(row).toHaveCount(0);

    // The next term runs, and its project's Handover tab says so.
    await page.goto('/projects?view=contracts&contracts=active');
    await expect(rowOf(list, projectNo)).toContainText('Running');
    await rowOf(list, projectNo).getByRole('link', { name: customer }).click();
    await onProject(page, customer, projectNo);
    const contract = page.getByRole('region', { name: 'Maintenance contract' });
    await expect(contract.getByText('Running')).toBeVisible();
    await expect(contract.getByText('1 year')).toBeVisible();
    await expectNoAxeViolations(page);
  });

  test('lists the contracts that ended, each offered for renewal', async ({ page }) => {
    await page.goto(`/projects?view=contracts&contracts=expired&company=${String(J.entityId)}`);
    const list = dataGrid(page, 'Maintenance contracts');
    const row = rowOf(list, J.ended);
    await expect(row).toContainText(J.endedCustomer);
    await expect(row).toContainText('Ended');
    await expect(row.getByRole('button', { name: /^Renew the contract of / })).toBeVisible();
    await expectNoAxeViolations(page);
    await snap(page, 'projects-contracts');
  });
});

test.describe('as the General Manager, a PM Surya Ghar project’s handover', () => {
  test.use(signedInAs('gm'));

  test('the net meter’s approval names what the kit will print without, before it is made', async ({
    page,
  }) => {
    await page.goto(projectHref(J.entityId, J.netMeterId));
    await (await hydrated(page.getByRole('link', { name: 'Record the answer' }))).click();
    const approve = page.getByRole('button', { name: 'Record the approval' });
    await expect(approve).toBeEnabled();
    const lacks = page.getByRole('main').getByRole('note');
    await expect(lacks).toContainText(
      'The handover kit will print without these details, which are not recorded yet:',
    );
    await expect(lacks).toContainText(
      `On the item in the Catalogue: warranty months of ${DISPATCH_JOURNEY.panel.name}.`,
    );
    await expect(lacks).toContainText("In the project's papers: Commissioning report");
    await expectNoAxeViolations(page);

    // A return hands nothing over, so its form says nothing of the kit.
    await (await hydrated(page.getByRole('radio', { name: 'Sent back' }))).check();
    await expect(page.getByLabel('What did they say?')).toBeVisible();
    await expect(lacks).toHaveCount(0);
  });

  test('the subsidy’s credit makes no kit, so its question names nothing', async ({ page }) => {
    await page.goto(projectHref(J.entityId, J.creditWaitsId));
    await expect(page.getByText('The subsidy is on its way to the customer')).toBeVisible();
    await (await hydrated(page.getByRole('button', { name: 'Record the subsidy' }))).click();
    const dialog = page.getByRole('alertdialog');
    await expect(dialog).toBeVisible();
    // A note would come a moment after the question, so it is looked for after the slower check.
    await expectNoAxeViolations(page);
    await expect(dialog.getByRole('note')).toHaveCount(0);
  });
});

test.describe('as the Field Engineer, on another project', () => {
  test.use(signedInAs('fieldEngineer'));

  test('sees no handover of a project they are not on, and no contracts', async ({ page }) => {
    await page.goto(projectHref(J.entityId, J.completedIds[projectName()], 'handover'));
    await expect(page.getByRole('heading', { name: NOT_HERE })).toBeVisible();

    // The contracts are the company's, at the old address and the new one.
    for (const address of ['/projects?view=contracts', '/projects/cmc']) {
      await page.goto(address);
      await expect(page.getByRole('heading', { name: NOT_FOUND })).toBeVisible();
    }

    // Their own project's Handover tab says when the handover comes.
    const mine = PROJECT_JOURNEY.ids.engineered[projectName()];
    await page.goto(projectHref(PROJECT_JOURNEY.entityId, mine, 'handover'));
    await onProject(page, PROJECT_JOURNEY.customer, PROJECT_JOURNEY.engineered[projectName()]);
    await expect(
      page.getByText('The handover is recorded when the project is completed.', { exact: false }),
    ).toBeVisible();
    await expectNoAxeViolations(page);
    await snap(page, 'project-handover-before');
  });
});
