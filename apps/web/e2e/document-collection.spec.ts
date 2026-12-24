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
// papers; a Field Engineer finds there the papers of their own projects and no others; the
// Executive switches the company's trial off and on again.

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
    await expect(page.getByRole('heading', { name: 'Nothing matches' })).toBeVisible();
    await expectNoAxeViolations(page);
    await (await hydrated(page.getByLabel('Company', { exact: true }))).selectOption('1');
    await expect(page).toHaveURL(/[?&]company=1(&|$)/);
    await page
      .getByRole('searchbox', { name: 'Customer, village or project number' })
      .fill(projectNo);
    await expect(page).toHaveURL(/[?&]q=/);
    const rows = page.getByRole('row').filter({ hasText: customer });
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
    await expect(page.getByRole('row').filter({ hasText: customer })).toHaveCount(3);
    await expectNoAxeViolations(page);
    // Projects of the same company that they are not on.
    for (const other of [
      SUBSIDY_JOURNEY.projectNo[projectName()],
      PROJECT_VISIT_JOURNEY.projectNo[projectName()],
    ]) {
      for (const side of ['', '&side=waiting']) {
        await page.goto(`${queueOf(other)}${side}`);
        await expect(page.getByRole('heading', { name: 'Nothing matches' })).toBeVisible();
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
    const { projectNo } = journey();
    // Its rooftop projects only: the journeys' projects of company 1 fill more than the list's
    // first 50 rows.
    await page.goto('/projects?segment=residential_rooftop');
    await page.getByRole('link', { name: projectNo }).first().click();
    await expect(page.getByRole('heading', { name: projectNo, level: 1 })).toBeVisible();
    await page
      .getByRole('navigation', { name: 'Project sections' })
      .getByRole('link', { name: 'Documents' })
      .click();
    const tab = page.getByRole('region', { name: 'Documents asked for on WhatsApp' });
    await expect(tab).toBeVisible();
    const survey = tab.getByRole('listitem').filter({ hasText: 'Survey' });
    await expect(survey.getByText(/^Still needed: /)).toBeVisible();
    await expectNoAxeViolations(page);
    await snap(page, 'project-documents', { element: tab });

    const ask = await hydrated(survey.getByRole('button', { name: 'Ask on WhatsApp for Survey' }));
    await ask.click();
    await expect(page.getByText('Asked the customer on WhatsApp.')).toBeVisible();
    await expect(survey.getByText(/^Asked on /)).toBeVisible();
    // A second ask for the step the same day is refused, with what to do instead.
    await ask.click();
    await expect(
      page.getByText("You already asked the customer for this step's documents today", {
        exact: false,
      }),
    ).toBeVisible();
  });

  test('checks three papers one after another: files two and rejects one', async ({ page }) => {
    const { projectNo, customer } = journey();
    await page.goto(queueOf(projectNo));
    const rows = page
      .getByRole('table', { name: 'For you to do, the longest waiting first' })
      .getByRole('row')
      .filter({ hasText: customer });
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
    const reject = page.getByRole('dialog', { name: 'Reject this paper?' });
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
  });

  test('fits a phone 320 pixels wide', async ({ page }) => {
    test.skip(projectName() !== 'phone', 'the phone’s own check');
    await page.setViewportSize({ width: 320, height: 700 });
    for (const path of ['/projects/approvals', '/projects/approvals?side=waiting']) {
      await page.goto(path);
      await expect(page.getByRole('table').first()).toBeVisible();
      const over = await page.evaluate(
        () => document.documentElement.scrollWidth - document.documentElement.clientWidth,
      );
      expect(over, `${path} is wider than the screen`).toBeLessThanOrEqual(0);
    }
  });
});

test.describe('the trial, for the Executive', () => {
  test.use(signedInAs('executive'));

  test('switches every document waiting for a person off and on again', async ({ page }) => {
    await page.goto('/settings/document-requirements');
    await expect(page).toHaveTitle(/^Document requirements · /);
    const trial = page.getByRole('region', { name: 'Documents sent on WhatsApp' });
    await expect(trial.getByText('On: every document waits for a person.')).toBeVisible();
    await expectNoAxeViolations(page);
    await (await hydrated(trial.getByRole('button', { name: 'Switch off' }))).click();
    await expect(
      trial.getByText("Off: clear papers from the customer's own number are filed on their own."),
    ).toBeVisible();
    // Back on, as the seed leaves it, so every run starts in the trial.
    await trial.getByRole('button', { name: 'Switch on' }).click();
    await expect(trial.getByText('On: every document waits for a person.')).toBeVisible();
  });
});
