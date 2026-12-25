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
import { FIELD_JOBS_JOURNEY } from './support/users';

// F3 field jobs in the app (docs/03-roadmap-appendix/phase4.md §8.4), on the website: the
// project page's Survey tab shows the survey a Field Engineer filled and submitted on the field
// app, its answers in the sizing form's words, and its photos with where and when each was taken
// (one with no position, said plainly); the Steps tab shows the customer's signature beside the
// handover step with its place and time; D2's dispatch sheet names who recorded a delivery's
// arrival in the app, with its photo's place and time. The seed writes the survey, the signature
// and the arrival as the app would have sent them (`e2e/setup/field-jobs.ts`). No name or figure
// here is client data.

function href(tab: 'survey'): string {
  return `/projects/${String(FIELD_JOBS_JOURNEY.entityId)}/${FIELD_JOBS_JOURNEY.ids[projectName()]}?tab=${tab}`;
}

test.describe('a survey and a signature from the field app, read by the Project Manager', () => {
  test.use(signedInAs('projectManager'));

  test('shows the answers, the photos with their place and time, and the handover signature', async ({
    page,
  }) => {
    await page.goto(href('survey'));
    await onProject(page, FIELD_JOBS_JOURNEY.customer, FIELD_JOBS_JOURNEY.projects[projectName()]);
    await expect(tabsOf(page).getByRole('link', { name: 'Survey' })).toHaveAttribute(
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
    // The photos stand beside the answers, one at a time: a site photo taken at a place, and one
    // with no position.
    const photos = page.getByRole('region', { name: 'Site photos' });
    await expect(photos.getByRole('img', { name: 'Site photo 1 of 2' })).toBeVisible();
    await expect(
      photos.getByText(/^Taken .+ at 26\.91234, 75\.78765, within 8 metres$/),
    ).toBeVisible();
    await expectNoAxeViolations(page);
    await snap(page, 'field-survey');
    await (await hydrated(photos.getByRole('button', { name: 'Next' }))).click();
    await expect(photos.getByText(/^Taken .+, with no position recorded$/)).toBeVisible();

    // The customer's signature is with the handover.
    await tabsOf(page).getByRole('link', { name: 'Handover' }).click();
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

test.describe('a delivery whose arrival was recorded in the field app, read by the office', () => {
  test.use(signedInAs('inventoryManager'));

  test('names who recorded the arrival in the app, with where and when its photo was taken', async ({
    page,
  }) => {
    await page.goto(`/inventory/dispatch/${FIELD_JOBS_JOURNEY.dispatchIds[projectName()]}`);
    await expect(page.getByText('Delivered', { exact: true }).first()).toBeVisible();
    const arrival = page
      .locator('dt', { hasText: /^Arrival recorded in the field app by$/ })
      .locator('xpath=following-sibling::dd[1]');
    await expect(arrival).toBeVisible();
    await expect(
      arrival.getByText(/^Taken .+ at 26\.91234, 75\.78765, within 6 metres$/),
    ).toBeVisible();
    await expectNoAxeViolations(page);
    // The dispatch's number is the company's next when the seed ran, and it was made then, so its
    // number and times are masked.
    await snap(page, 'field-arrival', {
      mask: [
        page.getByRole('heading', { level: 1 }),
        page.locator('time'),
        page
          .locator('dt', { hasText: /^Challan number$/ })
          .locator('xpath=following-sibling::dd[1]'),
      ],
    });
  });
});

test.describe('the survey of a job, read by the Field Engineer on it', () => {
  test.use(signedInAs('fieldEngineer'));

  test('shows the survey read-only, with the photos the engineer took', async ({ page }) => {
    await page.goto(href('survey'));
    await expect(page.getByText('Submitted', { exact: true })).toBeVisible();
    // Read-only on the website: no form.
    await expect(page.getByRole('textbox')).toHaveCount(0);
    await expect(
      page.getByRole('region', { name: 'Site photos' }).getByRole('img', { name: /^Site photo 1/ }),
    ).toBeVisible();
    await expectNoAxeViolations(page);
  });
});
