import {
  expect,
  expectNoAxeViolations,
  projectName,
  signedInAs,
  snap,
  test,
} from './support/fixtures';
import { FIELD_JOBS_JOURNEY } from './support/users';

// F3 field jobs in the app (docs/03-roadmap-appendix/phase4.md §8.4), on the website: the
// project page's Survey tab shows the survey a Field Engineer filled and submitted on the field
// app, its answers in the sizing form's words, and its photos with where and when each was taken
// (one with no position, said plainly); the Steps tab shows the customer's signature beside the
// handover step with its place and time. The seed writes the survey and the signature as the app
// would have sent them (`e2e/setup/field-jobs.ts`). No name or figure here is client data.

function href(tab: 'milestones' | 'survey'): string {
  return `/projects/${String(FIELD_JOBS_JOURNEY.entityId)}/${FIELD_JOBS_JOURNEY.ids[projectName()]}?tab=${tab}`;
}

test.describe('a survey and a signature from the field app, read by the Project Manager', () => {
  test.use(signedInAs('projectManager'));

  test('shows the answers, the photos with their place and time, and the handover signature', async ({
    page,
  }) => {
    const projectNo = FIELD_JOBS_JOURNEY.projects[projectName()];
    await page.goto(href('survey'));
    await expect(page.getByRole('heading', { name: projectNo, level: 1 })).toBeVisible();
    const tabs = page.getByRole('navigation', { name: 'Project sections' });
    await expect(tabs.getByRole('link', { name: 'Survey' })).toHaveAttribute(
      'aria-current',
      'page',
    );
    await expect(page.getByText('Submitted', { exact: true })).toBeVisible();
    await expect(page.getByText(/^Submitted on .+ by /)).toBeVisible();
    const answers = page.getByRole('definition');
    await expect(page.getByText('Water level at rest, below ground (m)')).toBeVisible();
    await expect(answers.filter({ hasText: /^30$/ })).toBeVisible();
    await expect(answers.filter({ hasText: 'Solar panels' })).toBeVisible();
    await expect(page.getByText('Borewell beside the gate, clear of trees')).toBeVisible();
    // The photos: a site photo taken at a place, and one with no position.
    await expect(page.getByText('Photo 1')).toBeVisible();
    await expect(page.getByText('Counts as a site photo')).toBeVisible();
    await expect(
      page.getByText(/^Taken .+ at 26\.91234, 75\.78765, within 8 metres$/),
    ).toBeVisible();
    await expect(page.getByText(/^Taken .+, with no position recorded$/)).toBeVisible();
    await expect(page.getByRole('button', { name: 'Open photo' })).toHaveCount(2);
    await expectNoAxeViolations(page);
    await snap(page, 'field-survey');

    await tabs.getByRole('link', { name: 'Steps' }).click();
    await expect(
      page.getByText(new RegExp(`^Signed by ${FIELD_JOBS_JOURNEY.signer} on .+, recorded by `)),
    ).toBeVisible();
    await expect(
      page.getByText(/^Taken .+ at 26\.91234, 75\.78765, within 12 metres$/),
    ).toBeVisible();
    await expect(page.getByRole('button', { name: 'Open signature' })).toBeVisible();
    await expectNoAxeViolations(page);
    await snap(page, 'field-signature');
  });
});

test.describe('the survey of a job, read by the Field Engineer on it', () => {
  test.use(signedInAs('fieldEngineer'));

  test('shows the survey read-only, with the photos the engineer took', async ({ page }) => {
    await page.goto(href('survey'));
    await expect(page.getByText('Submitted', { exact: true })).toBeVisible();
    // Read-only on the website: no form, no button but opening a photo.
    await expect(page.getByRole('textbox')).toHaveCount(0);
    await expect(page.getByRole('button', { name: 'Open photo' })).toHaveCount(2);
    await expectNoAxeViolations(page);
  });
});
