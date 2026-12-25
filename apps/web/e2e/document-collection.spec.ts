import {
  expect,
  expectNoAxeViolations,
  hydrated,
  projectName,
  signedInAs,
  snap,
  test,
} from './support/fixtures';
import { onProject, tabsOf } from './support/projects';
import { DOCUMENT_COLLECTION_JOURNEY } from './support/users';

// J7 document collection on WhatsApp (docs/03-roadmap-appendix/phase4.md §7.5): the Project
// Manager checks the papers customers sent back on WhatsApp, opens a masked copy, files one and
// rejects another, and asks a project's customer on WhatsApp for a step's papers; the Executive
// switches the company's trial off and on again.

// One after the other: the other companies' papers are looked for before any is filed or rejected,
// and the ask comes before the filing and the rejection, which change the project's Papers tab,
// so its picture is taken before them.
test.describe.configure({ mode: 'serial' });

const journey = () => DOCUMENT_COLLECTION_JOURNEY.projects[projectName()];

test.describe('documents waiting in another company, for the Executive', () => {
  test.use(signedInAs('executive'));

  test('are named with their company, and the company chosen stays in the address', async ({
    page,
  }) => {
    // Every paper the seed leaves waiting is company 1's.
    await page.goto('/projects/documents?company=2');
    await expect(page.getByLabel('Company', { exact: true })).toHaveValue('2');
    await expect(page.getByText('Papers are also waiting in:')).toBeVisible();
    await expectNoAxeViolations(page);
    await (await hydrated(page.getByRole('link', { name: /^Shakti Supreme \(\d+\)$/ }))).click();
    await expect(page).toHaveURL(/[?&]company=1(&|$)/);
    await expect(page.getByLabel('Company', { exact: true })).toHaveValue('1');
    await (await hydrated(page.getByLabel('Company', { exact: true }))).selectOption('2');
    await expect(page).toHaveURL(/[?&]company=2(&|$)/);
    await page.reload();
    await expect(page.getByLabel('Company', { exact: true })).toHaveValue('2');
  });
});

test.describe('documents waiting for a person, for the Project Manager', () => {
  test.use(signedInAs('projectManager'));

  test('asks the customer on WhatsApp for a step’s papers, once a day', async ({ page }) => {
    const { projectNo, customer } = journey();
    await page.goto(`/projects?view=going&q=${encodeURIComponent(projectNo)}`);
    await page
      .getByRole('link', { name: new RegExp(`^${customer}`) })
      .filter({ visible: true })
      .first()
      .click();
    await onProject(page, customer, projectNo);
    await (await hydrated(tabsOf(page).getByRole('link', { name: /^Papers/ }))).click();
    const now = page.getByRole('region', { name: 'Needed now' });
    await expect(now.getByText('The customer gives it.').first()).toBeVisible();
    // Papers that came in wait to be checked, and the way to them stands here.
    await expect(page.getByText('2 papers of this project wait to be checked')).toBeVisible();
    await expect(page.getByText('No paper is filed yet.')).toBeVisible();
    await expectNoAxeViolations(page);
    await snap(page, 'project-papers');

    const ask = now.getByRole('button', { name: /^Ask on WhatsApp/ });
    // A later test of this file that fails runs it again on the same database, where the step has
    // been asked for today already.
    if ((await ask.count()) > 0) {
      await (await hydrated(ask)).click();
      const question = page.getByRole('alertdialog', { name: `Ask ${customer} for papers?` });
      await expect(question).toContainText('You can ask again tomorrow.');
      // Our own photos of the site are not asked of the customer, and the question says so.
      await expect(question).toContainText('do not come from the customer: Site photos.');
      await expectNoAxeViolations(page);
      await question.getByRole('button', { name: 'Ask on WhatsApp' }).click();
      await expect(page.getByText('The message is on its way.')).toBeVisible();
    }
    // Once a day: the button is gone, and the page says since when and what comes next.
    await expect(now.getByText(/^Asked on /)).toContainText('You can ask again tomorrow.');
    await expect(ask).toHaveCount(0);
    await expectNoAxeViolations(page);
  });

  test('opens a masked copy, files one paper and rejects another', async ({ page }) => {
    const { projectNo } = journey();
    await page.goto('/projects/documents');
    await expect(page.getByRole('heading', { name: 'Documents to check', level: 1 })).toBeVisible();
    await expect(page).toHaveTitle(/^Documents to check · /);
    const items = page
      .getByRole('list', { name: 'Documents waiting for a person' })
      .getByRole('listitem')
      .filter({ hasText: projectNo });
    await expect(items).toHaveCount(2);
    const bill = items.filter({ hasText: 'We think this is Electricity bill (62% sure).' });
    const other = items.filter({ hasText: 'Not one of the documents we asked for' });
    await expect(bill.getByText('We are not sure what it is')).toBeVisible();
    await expectNoAxeViolations(page);
    await snap(page, 'documents-to-check');

    // The masked copy opens in a new tab through a short-lived address.
    const opened = page.waitForEvent('popup');
    await (await hydrated(bill.getByRole('button', { name: 'Open' }))).click();
    const tab = await opened;
    await expect.poll(() => tab.url()).toContain('/api/v1/files/local/');
    await tab.close();

    await bill.getByRole('button', { name: 'File it' }).click();
    const dialog = page.getByRole('dialog');
    await expect(dialog.getByRole('heading', { name: 'File this document' })).toBeVisible();
    // The suggestion is chosen; what it is filed as is the person's to choose.
    await expect(dialog.getByLabel('What the paper is')).toHaveValue('electricity_bill');
    await expect(dialog.getByLabel('Filed as')).toHaveValue('');
    await expectNoAxeViolations(page);
    const file = dialog.getByRole('button', { name: 'File document' });
    await file.click();
    await expect(dialog.getByText('Choose what it is filed as, or None of these.')).toBeVisible();
    // A paper that does not answer what was asked for is refused at that field, in plain words.
    await dialog.getByLabel('Filed as').selectOption('site_photos');
    await expect(dialog.getByText('Choose what it is filed as, or None of these.')).toBeHidden();
    await file.click();
    await expect(
      dialog.getByText('This requirement does not take that kind of document.', { exact: false }),
    ).toBeVisible();
    await expect(dialog.getByLabel('Filed as')).toBeFocused();
    await expectNoAxeViolations(page);
    await dialog.getByLabel('Filed as').selectOption('electricity_bill');
    await file.click();
    await expect(page.getByText('Document filed.')).toBeVisible();
    await expect(dialog).toBeHidden();
    await expect(items).toHaveCount(1);

    await other.getByRole('button', { name: 'Reject' }).click();
    await expect(dialog.getByRole('heading', { name: 'Reject this document' })).toBeVisible();
    await dialog.getByLabel('Why it is rejected').fill('An agreement, not the bill we asked for');
    await expectNoAxeViolations(page);
    await dialog.getByRole('button', { name: 'Reject document' }).click();
    await expect(page.getByText('Document rejected.')).toBeVisible();
    await expect(items).toHaveCount(0);
  });
});

test.describe('the trial, for the Executive', () => {
  test.use(signedInAs('executive'));

  test('switches every document waiting for a person off and on again', async ({ page }) => {
    await page.goto('/settings/document-requirements');
    await expect(page).toHaveTitle(/^Papers to collect · /);
    const trial = page.getByRole('region', { name: 'Papers sent on WhatsApp' });
    const look = trial.getByRole('switch', {
      name: 'A person looks at every paper before it is filed',
    });
    await expect(await hydrated(look)).toBeChecked();
    await expectNoAxeViolations(page);
    // Off asks first, since papers are then filed by themselves; saying no changes nothing.
    const question = page.getByRole('alertdialog', { name: 'File clear papers without a person?' });
    await trial.getByText('A person looks at every paper').click();
    await expect(question).toContainText('Identity papers');
    await expectNoAxeViolations(page);
    await question.getByRole('button', { name: 'Keep it on' }).click();
    await expect(look).toBeChecked();
    await trial.getByText('A person looks at every paper').click();
    await question.getByRole('button', { name: 'Switch it off' }).click();
    await expect(look).not.toBeChecked();
    await expect(
      trial.getByText("Off: clear papers from the customer's own number are filed by themselves."),
    ).toBeVisible();
    // Back on, as the seed leaves it, so every run starts in the trial.
    await trial.getByText('A person looks at every paper').click();
    await expect(look).toBeChecked();
    await expect(page.getByText('A person now looks at every paper.')).toBeVisible();
  });
});
