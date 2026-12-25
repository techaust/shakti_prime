import {
  expect,
  expectNoAxeViolations,
  hydrated,
  projectName,
  signedInAs,
  signedOut,
  snap,
  test,
} from './support/fixtures';
import { openCustomer, openView } from './support/customers';
import { linesOf, TO_DO, WAITING } from './support/lists';
import { onProject, tabsOf } from './support/projects';
import { signInThroughScreens } from './support/sign-in';
import { standInForTurnstile } from './support/turnstile';
import {
  DOCUMENT_COLLECTION_JOURNEY,
  emailFor,
  PROJECT_VISIT_JOURNEY,
  SUBSIDY_JOURNEY,
} from './support/users';

// J7 document collection on WhatsApp (docs/03-roadmap-appendix/phase4.md §7.5): the Project
// Manager checks the papers customers sent back on WhatsApp one after another under Papers and
// approvals, files two and rejects one, and asks a project's customer on WhatsApp for a step's
// papers; a Field Engineer finds there the papers of their own projects and no others, and no way
// to check those of a customer who is not theirs; the Executive switches the company's trial off
// and on again.

// One after the other: the papers are looked for by the Executive and by the engineer before any is
// filed or rejected, and the ask comes before the filing and the rejection, which change the
// project's papers, so their picture is taken before them.
test.describe.configure({ mode: 'serial' });

const journey = () => DOCUMENT_COLLECTION_JOURNEY.projects[projectName()];

/** Papers and approvals narrowed to the journey's own project, as its search box does it. */
const queueOf = (projectNo: string) => `/projects/approvals?q=${encodeURIComponent(projectNo)}`;

test.describe('Papers and approvals over the companies, for the Executive', () => {
  test.use(signedInAs('executive'));

  test('keeps the company, the kind and the search in its address', async ({ page }) => {
    const { projectNo, customer } = journey();
    // The two pages it took the place of still lead here, narrowed as they were.
    await page.goto('/projects/subsidy?company=1');
    await expect(page).toHaveURL(/\/projects\/approvals\?.*side=waiting/);
    await expect(page.getByRole('link', { name: /^Waiting for others/ })).toHaveAttribute(
      'aria-current',
      'page',
    );
    // Every paper the seed leaves waiting is company 1's.
    await page.goto('/projects/documents?company=2');
    await expect(
      page.getByRole('heading', { name: 'Papers and approvals', level: 1 }),
    ).toBeVisible();
    await expect(page).toHaveTitle(/^Papers and approvals · /);
    await expect(page.getByLabel('Company', { exact: true })).toHaveValue('2');
    await expect(page.getByLabel('Kind')).toHaveValue('paper');
    await expect(page.getByText('Nothing matches', { exact: true })).toBeVisible();
    await expectNoAxeViolations(page);
    await (await hydrated(page.getByLabel('Company', { exact: true }))).selectOption('1');
    await expect(page).toHaveURL(/[?&]company=1(&|$)/);
    await expect(page.getByLabel('Company', { exact: true })).toHaveValue('1');
    const search = page.getByRole('searchbox', { name: 'Customer, village or number' });
    await (await hydrated(search)).fill(projectNo);
    await expect(page).toHaveURL(/[?&]q=/);
    const rows = linesOf(page, TO_DO).filter({ hasText: customer });
    await expect(rows).toHaveCount(3);
    await page.reload();
    await expect(page.getByLabel('Company', { exact: true })).toHaveValue('1');
    await expect(rows).toHaveCount(3);
    await expectNoAxeViolations(page);
  });
});

test.describe('Papers and approvals for a Field Engineer', () => {
  test.use(signedOut);

  test('hold what waits on their own projects, and nothing of another’s', async ({
    page,
    context,
  }) => {
    if (process.env.E2E_REAL_TURNSTILE !== '1') await standInForTurnstile(context);
    await signInThroughScreens(page, emailFor(DOCUMENT_COLLECTION_JOURNEY.engineer.key));
    const { projectNo, customer } = journey();
    await page.goto(queueOf(projectNo));
    // The project is theirs and its customer is not, so someone else checks the papers.
    await expect(page.getByRole('link', { name: /^For you to do/ })).toHaveText(/0$/);
    await page.goto(`${queueOf(projectNo)}&side=waiting`);
    const papers = linesOf(page, WAITING).filter({ hasText: customer });
    await expect(papers).toHaveCount(3);
    await expect(papers.first()).toContainText('checks it');
    await expect(papers.getByRole('link', { name: /^Check/ })).toHaveCount(0);
    await expectNoAxeViolations(page);
    // Projects of the same company that they are not on.
    for (const other of [
      SUBSIDY_JOURNEY.projectNo[projectName()],
      PROJECT_VISIT_JOURNEY.projectNo[projectName()],
    ]) {
      for (const side of ['', '&side=waiting']) {
        await page.goto(`${queueOf(other)}${side}`);
        await expect(page.getByText('Nothing matches', { exact: true })).toBeVisible();
      }
    }
    // They book no visits, so the schedule is not theirs.
    await page.goto('/projects/schedule');
    await expect(
      page.getByRole('heading', { name: /^We couldn[’']t find this screen$/ }),
    ).toBeVisible();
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
    await expect(page.getByText('3 papers of this project wait to be checked')).toBeVisible();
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

    // The customer's own Papers say the same, with no button for a second time today.
    await openCustomer(page, customer);
    await openView(page, 'Papers');
    const wanted = page.getByRole('region', {
      name: new RegExp(`(is|are) missing for project ${projectNo}$`),
    });
    await expect(wanted.getByText(/Needed for: Site survey\. Asked on /)).toContainText(
      'You can ask again tomorrow.',
    );
    await expect(wanted.getByRole('button')).toHaveCount(0);
    await expectNoAxeViolations(page);
  });

  test('checks three papers one after another: files two and rejects one', async ({ page }) => {
    const { projectNo, customer } = journey();
    await page.goto(queueOf(projectNo));
    const rows = linesOf(page, TO_DO).filter({ hasText: customer });
    await expect(rows).toHaveCount(3);
    await expect(rows.first()).toContainText('Electricity bill');
    await expect(rows.first()).toContainText('Sent on WhatsApp');
    await expectNoAxeViolations(page);
    await snap(page, 'approvals', { element: page.getByRole('main') });

    // The first paper: the picture beside what it is, on our own guess, which may be wrong.
    await (
      await hydrated(
        rows.first().getByRole('link', { name: `Check: ${customer}, Electricity bill` }),
      )
    ).click();
    await expect(page.getByRole('heading', { name: customer, level: 1 })).toBeVisible();
    await expect(
      page.getByText('3 papers to check, with this one.', { exact: false }),
    ).toBeVisible();
    await expect(page.getByRole('img', { name: `The paper that ${customer} sent` })).toBeVisible();
    await expect(page.getByRole('radio', { name: 'Electricity bill' })).toBeChecked();
    await expect(page.getByText('It may be this one. Look at it closely.')).toBeVisible();
    await expectNoAxeViolations(page);
    await snap(page, 'approvals-paper', { element: page.getByRole('main') });
    // Another paper is chosen from the full list, and says what it will count for.
    const file = await hydrated(page.getByRole('button', { name: 'File this paper' }));
    await page.getByRole('radio', { name: 'Another paper' }).check();
    await file.click();
    await expect(page.getByText('Choose what the paper is.')).toBeVisible();
    await expect(page.getByLabel('Which paper it is')).toBeFocused();
    await expectNoAxeViolations(page);
    await page.getByRole('radio', { name: 'Electricity bill' }).check();
    await file.click();
    await expect(page.getByText('The paper is filed.')).toBeVisible();

    // The next one opens by itself: not one we asked for, so it is rejected, with a reason.
    await expect(
      page.getByText('2 papers to check, with this one.', { exact: false }),
    ).toBeVisible();
    await (await hydrated(page.getByRole('button', { name: 'Reject' }))).click();
    const reject = page.getByRole('alertdialog', { name: 'Reject this paper?' });
    await expect(reject).toContainText('the customer is not told');
    await reject.getByRole('button', { name: 'Reject the paper' }).click();
    await expect(reject.getByText('Write why it is rejected.')).toBeVisible();
    await reject.getByLabel('Why is it rejected?').fill('An agreement, not the bill we asked for');
    await expectNoAxeViolations(page);
    await reject.getByRole('button', { name: 'Reject the paper' }).click();
    await expect(page.getByText('The paper is rejected.')).toBeVisible();

    // The last one we are sure of; after it the list is back, with nothing of this customer's left.
    await expect(page.getByText('The last paper to check.', { exact: false })).toBeVisible();
    await expect(page.getByText('We are fairly sure it is this one.')).toBeVisible();
    await (await hydrated(page.getByRole('button', { name: 'File this paper' }))).click();
    await expect(page.getByText('The paper is filed.')).toBeVisible();
    await expect(
      page.getByRole('heading', { name: 'Papers and approvals', level: 1 }),
    ).toBeVisible();
    await expect(page.getByRole('link', { name: `Check: ${customer}` })).toHaveCount(0);

    // The paper the customer still owes waits for them, under the other list.
    await page.goto(`${queueOf(projectNo)}&side=waiting`);
    const waiting = linesOf(page, WAITING).filter({ hasText: customer });
    await expect(waiting).toHaveCount(1);
    await expect(waiting).toContainText('Asked on WhatsApp on');
    await expectNoAxeViolations(page);
    await snap(page, 'approvals-waiting', { element: page.getByRole('main') });
  });

  test('fits a phone 320 pixels wide', async ({ page }) => {
    test.skip(projectName() !== 'phone', 'the phone’s own check');
    await page.setViewportSize({ width: 320, height: 700 });
    for (const [path, list] of [
      ['/projects/approvals', TO_DO],
      ['/projects/approvals?side=waiting', WAITING],
    ] as const) {
      await page.goto(path);
      await expect(linesOf(page, list).first()).toBeVisible();
      const over = await page.evaluate(
        () => document.documentElement.scrollWidth - document.documentElement.clientWidth,
      );
      expect(over, `${path} is wider than the screen`).toBeLessThanOrEqual(0);
      // The search and its filters too, which on other lists slide inside themselves.
      for (const box of await page
        .getByRole('search', { name: 'Narrow the list' })
        .locator('input, select')
        .all()) {
        const at = await box.boundingBox();
        expect((at?.x ?? 0) + (at?.width ?? 999)).toBeLessThanOrEqual(320);
      }
    }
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
