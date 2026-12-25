import type { Locator, Page } from '@playwright/test';
import {
  expect,
  expectNoAxeViolations,
  hydrated,
  projectName,
  rowOf,
  signedInAs,
  snap,
  tableOrCards,
  test,
} from './support/fixtures';
import type { ProjectName } from './support/users';

// A pipeline changed as a whole and saved once (docs/runs/phase7/vs-settings-work.md, point 2).

/**
 * The pipeline each project's journeys change. Run locally, the projects share one database, and a
 * save is refused when somebody else changed the pipeline meanwhile. Farmer pumps is left alone:
 * the leads board's picture shows its stages (leads.spec.ts).
 */
const PIPELINE: Record<ProjectName, { key: string; name: string }> = {
  'desktop-light': { key: 'commercial_epc', name: 'Commercial solar projects' },
  'desktop-dark': { key: 'residential_rooftop', name: 'Home rooftop solar' },
  phone: { key: 'dealer_wholesale', name: 'Dealers' },
};

/** Every stage these journeys make starts so, and the seed archives any a stopped run left. */
const stageName = () => `Site survey ${String(Date.now()).slice(-6)}`;

const nameBoxes = (page: Page): Locator => page.getByLabel(/^Name of stage \d+$/);
const names = (page: Page) =>
  nameBoxes(page).evaluateAll((boxes) => boxes.map((box) => (box as HTMLInputElement).value));
const count = (page: Page, text: string) =>
  page.getByRole('status').filter({ hasText: text, visible: true });

async function openForm(page: Page): Promise<void> {
  await page.goto(`/settings/pipelines/${PIPELINE[projectName()].key}/edit`);
  await hydrated(page.getByRole('button', { name: 'Add a stage' }));
}

async function addStage(page: Page, name: string): Promise<void> {
  await page.getByRole('button', { name: 'Add a stage' }).click();
  const box = nameBoxes(page).last();
  await expect(box).toBeFocused();
  await box.fill(name);
}

/** Takes the journey's stages out again, so the pipeline is as it was found. */
async function removeStage(page: Page, name: string): Promise<void> {
  await page.getByRole('button', { name: `Remove ${name}`, exact: true }).click();
  await expect(page.getByRole('list', { name: 'Removed when you save' })).toContainText(name);
  await page.getByRole('button', { name: 'Save changes' }).click();
  const question = page.getByRole('alertdialog', { name: `Remove ${name}?` });
  await expect(question).toContainText('Leads that passed through keep their history.');
  await expectNoAxeViolations(page);
  await question.getByRole('button', { name: 'Save and remove' }).click();
  await expect(tableOrCards(page, /^Stages of /)).toBeVisible({ timeout: 30_000 });
}

test.describe('a pipeline changed by an Executive', () => {
  test.use(signedInAs('executive'));
  // Each changes the project's one pipeline.
  test.describe.configure({ mode: 'serial' });

  test('three changes are saved at once, and the form says how many wait', async ({ page }) => {
    const { key, name: line } = PIPELINE[projectName()];
    const stage = stageName();
    await page.goto(`/settings/pipelines?pipeline=${key}`);
    await (await hydrated(page.getByRole('link', { name: 'Change this pipeline' }))).click();
    await expect(page.getByRole('heading', { name: line, level: 1 })).toBeVisible();
    await hydrated(page.getByRole('button', { name: 'Add a stage' }));

    // What cannot go says why beside it, before anything is pressed.
    await expect(page.getByText('Every pipeline keeps this stage.').first()).toBeVisible();
    await expect(page.getByRole('button', { name: 'Remove New', exact: true })).toHaveCount(0);

    await page.getByRole('button', { name: 'Save changes' }).click();
    await expect(page.getByText('Nothing has changed, so there is nothing to save.')).toBeVisible();

    // One: a new stage with a need. Two: its place. Three: a time.
    await addStage(page, stage);
    await expect(count(page, '1 change not saved')).toBeVisible();
    const row = page
      .getByRole('list', { name: `Stages of ${line}` })
      .getByRole('listitem')
      .filter({ has: page.getByRole('button', { name: `Remove ${stage}`, exact: true }) });
    await row.getByRole('button', { name: /^Change what a lead needs/ }).click();
    const needs = page.getByRole('dialog', { name: `What a lead needs to leave ${stage}` });
    await needs.getByLabel('PIN code').check();
    await expectNoAxeViolations(page);
    await needs.getByRole('button', { name: 'Use these details' }).click();
    await expect(row).toContainText('Needs: PIN code');
    const before = await names(page);
    const up = page.getByRole('button', { name: `Move ${stage} up` });
    await up.click();
    await expect(up).toBeFocused();
    const at = before.length - 1;
    expect(await names(page)).toEqual([
      ...before.slice(0, at - 1),
      stage,
      ...before.slice(at - 1, at),
    ]);
    const hours = page.getByLabel('Hours a lead stays with its caller');
    const was = await hours.inputValue();
    const now = was === '72' ? '48' : '72';
    await hours.fill(now);
    await expect(count(page, '2 changes not saved')).toBeVisible();
    await expectNoAxeViolations(page);

    await page.getByRole('button', { name: 'Save changes' }).click();
    await expect(page.getByText(`${line} is saved.`)).toBeVisible();
    const stages = tableOrCards(page, `Stages of ${line}`);
    await expect(rowOf(stages, stage)).toContainText('PIN code');
    await expect(page.getByText(`${now} hours`)).toBeVisible();

    // Put back as it was found: the stage goes with a question, and the time with it.
    await openForm(page);
    await page.getByLabel('Hours a lead stays with its caller').fill(was);
    await removeStage(page, stage);
    await expect(rowOf(stages, stage)).toHaveCount(0);
    await expect(page.getByText(`${was} hours`)).toBeVisible();
  });

  test('a second Executive is told, and keeps what was typed', async ({ page, context }) => {
    const stage = stageName();
    const second = await context.newPage();
    await openForm(page);
    await openForm(second);
    await addStage(page, stage);
    await page.getByRole('button', { name: 'Save changes' }).click();
    await expect(tableOrCards(page, /^Stages of /)).toBeVisible({ timeout: 30_000 });

    // The second one's form was opened before that save. Both windows are one person's, so the
    // sentence says "You"; another person is named (`settings-opened.test.ts`).
    const name = second.getByLabel('Name of the stage for won leads');
    await name.fill('Order won');
    await second.getByRole('button', { name: 'Save changes' }).click();
    const told = second
      .getByRole('alert')
      .filter({ hasText: 'You changed this pipeline after you opened it on this page.' });
    await expect(told).toContainText(`Added: ${stage}.`);
    await expect(name).toHaveValue('Order won');
    await expect(count(second, '1 change not saved')).toBeVisible();
    await expectNoAxeViolations(second);
    await second.close({ runBeforeUnload: false });

    await openForm(page);
    // Nothing of the second one was saved, and the stage of the first stands.
    await expect(page.getByLabel('Name of the stage for won leads')).toHaveValue('Won');
    expect(await names(page)).toContain(stage);
    await removeStage(page, stage);
  });

  test('Qualified moved up says what callers lose, at its row and before it is saved', async ({
    page,
  }) => {
    await openForm(page);
    const up = page.getByRole('button', { name: 'Move Qualified up' });
    const row = page.getByRole('listitem').filter({ has: up });
    await expect(row).toContainText('Callers get the leads in the stages above it.');
    await expect(row).not.toContainText('queue');
    const steps = (await names(page)).indexOf('Qualified');
    for (let i = 0; i < steps; i += 1) await up.click();
    const lost = "New leads no longer come into the callers' queue.";
    await expect(row).toContainText(/New.*(leave|no longer come)/);
    await expect(row).toContainText(lost);
    await expectNoAxeViolations(page);

    await page.getByRole('button', { name: 'Save changes' }).click();
    const question = page.getByRole('alertdialog', { name: 'Change which leads callers get?' });
    await expect(question).toContainText(lost);
    await expectNoAxeViolations(page);
    await question.getByRole('button', { name: 'Keep editing' }).click();

    // Back where it stood, nothing is lost and nothing is asked.
    const down = page.getByRole('button', { name: 'Move Qualified down' });
    for (let i = 0; i < steps; i += 1) await down.click();
    await expect(row).not.toContainText('queue');
    await expect(page.getByText(/ changes? not saved/).filter({ visible: true })).toHaveCount(0);
  });

  test('a removed stage can be kept, wrong names are said in place, and leaving asks', async ({
    page,
  }) => {
    const long = 'Waiting for the customer to choose between two pump sizes';
    await openForm(page);
    const before = await names(page);
    await addStage(page, long);
    await addStage(page, 'new');
    await page.getByRole('button', { name: 'Save changes' }).click();
    await expect(page.getByText('Another stage has this name.')).toBeVisible();
    await expect(nameBoxes(page).last()).toBeFocused();
    await expectNoAxeViolations(page);
    // A new one is simply gone; one the pipeline has waits for Save and can be kept.
    await page.getByRole('button', { name: 'Remove new', exact: true }).click();
    const removable = page.getByRole('button', { name: 'Remove Contacted', exact: true });
    if ((await removable.count()) > 0) {
      await removable.click();
      const gone = page.getByRole('list', { name: 'Removed when you save' });
      await expect(gone).toContainText('Contacted');
      await page.getByRole('button', { name: 'Keep Contacted' }).click();
      await expect(gone).toHaveCount(0);
    }
    expect(await names(page)).toEqual([...before, long]);
    await snap(page, 'settings-pipeline-edit');

    await page.getByRole('link', { name: 'Cancel' }).click();
    const question = page.getByRole('dialog', { name: 'Leave without saving?' });
    await question.getByRole('button', { name: 'Keep editing' }).click();
    expect(await names(page)).toEqual([...before, long]);
    await page.getByRole('link', { name: 'Cancel' }).click();
    await question.getByRole('button', { name: 'Leave' }).click();
    await expect(tableOrCards(page, /^Stages of /)).toBeVisible();
    await expect(page.getByText(long)).toHaveCount(0);
  });
});
