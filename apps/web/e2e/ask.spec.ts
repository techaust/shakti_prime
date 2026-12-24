import type { Locator, Page } from '@playwright/test';
import {
  expect,
  expectNoAxeViolations,
  hydrated,
  projectName,
  signedInAs,
  snap,
  test,
} from './support/fixtures';

// Ask (docs/03-roadmap-appendix/phase2.md §6.5, PRD AI-02). The journeys' app runs
// with the fake AI transport (`AI_TRANSPORT=fake`), which plays Ask's stand-in recording: the
// model asks for the open leads by stage and answers with the first stage that has any, citing it.
// The lookup, the grounding filter, the stored conversation and the screen are all real.

/** The stand-in's answer: a cited stage with open leads (the seed gives each company some). */
const ANSWERED = /has \d+ open leads/;

/** The answer's source, and its amount: one that nothing names stands in its sentence, on no card. */
async function expectSourceAndAmount(open: Locator): Promise<void> {
  await expect(
    open
      .getByRole('region', { name: 'Where this comes from' })
      .first()
      .getByText('Stage of a lead'),
  ).toBeVisible();
  await expect(open.getByRole('article').first()).toContainText(/₹[\d,]+\.\d{2}/);
  await expect(open.getByRole('region', { name: 'Figures in this answer' })).toHaveCount(0);
}

/** Goes to Files through the search box, which goes there without loading the page anew. */
async function goToFiles(page: Page): Promise<void> {
  await page
    .getByRole('button', { name: /^Search or go to/ })
    .first()
    .click();
  await page.getByRole('combobox').fill('Files');
  await page.getByRole('option', { name: 'Files', exact: true }).click();
  await expect(page.getByRole('heading', { name: 'Files', level: 1 })).toBeVisible();
}

/** The person's earlier questions: beside the answer, or on a phone a view of the page. */
const earlierOnes = (page: Page): Locator =>
  page.getByRole('navigation', { name: 'Earlier questions' });

/** Deletes the open conversation through More, which asks first. */
async function deleteIt(page: Page): Promise<void> {
  await page.getByRole('button', { name: 'More for this question' }).click();
  await page.getByRole('menuitem', { name: 'Delete this question' }).click();
  const question = page.getByRole('alertdialog', { name: 'Delete this question?' });
  await question.getByRole('button', { name: 'Delete it' }).click();
  await expect(page.getByText('The question is deleted.', { exact: true }).first()).toBeVisible();
}

const ON_A_PHONE = () => projectName() === 'phone';

test.describe('as a General Manager', () => {
  test.use(signedInAs('gm'));

  test('asks a question, sees the answer with its sources, follows it up, and deletes the conversation', async ({
    page,
  }) => {
    test.setTimeout(90_000);
    await page.goto('/ask');
    await expect(
      page.getByRole('heading', { name: 'What would you like to know?', level: 1 }),
    ).toBeVisible();
    // Only questions Ask can look up are offered, and the pages that answer beside it are named.
    await expect(page.getByRole('heading', { name: 'To start with' })).toBeVisible();
    await expect(page.getByRole('main').getByRole('link', { name: 'Playbook' })).toBeVisible();
    await expectNoAxeViolations(page);

    const question = `How many open leads are in each stage, ${projectName()} ${Date.now().toString(36)}?`;
    const box = await hydrated(page.getByLabel('Your question'));
    await box.fill(question);
    await page.getByRole('button', { name: 'Ask', exact: true }).click();
    const open = page.getByRole('region', { name: question });
    await expect(open.getByRole('article').first()).toContainText(ANSWERED, { timeout: 45_000 });
    // The citation is a numbered link to its record, never the raw mark.
    await expect(open).not.toContainText('[ref:');
    await expect(open).not.toContainText('[unsourced]');
    await expectSourceAndAmount(open);
    await expectNoAxeViolations(page);

    await expect(page.getByRole('heading', { name: question, level: 1 })).toBeVisible();
    const again = page.getByLabel('Ask something more about this');
    await expect(again).toHaveValue('');

    // The question is among the earlier ones, and one more stays with it; Enter asks it.
    if (ON_A_PHONE()) {
      await page.getByRole('button', { name: 'Earlier questions' }).click();
      await expect(earlierOnes(page).getByRole('button', { name: question })).toBeVisible();
      await expectNoAxeViolations(page);
      await page.getByRole('button', { name: 'Back to the question' }).click();
    } else {
      await expect(earlierOnes(page).getByRole('button', { name: question })).toBeVisible();
    }
    await again.fill('And again?');
    await again.press('Enter');
    await expect(open.getByRole('article')).toHaveCount(2, { timeout: 45_000 });

    // The address keeps the open conversation. Back from another page of the app returns to it,
    // though the page there was first read without one, and so does Back from a source, which
    // loads the page anew; Ask is ready.
    await expect(page).toHaveURL(/\/ask\?conversation=[0-9a-f-]{36}$/);
    await goToFiles(page);
    await page.goBack();
    await expect(open.getByRole('article')).toHaveCount(2);
    const sources = open.getByRole('region', { name: 'Where this comes from' }).first();
    await sources.getByRole('link').first().click();
    await expect(page).not.toHaveURL(/\/ask/);
    await page.goBack();
    await expect(open.getByRole('article')).toHaveCount(2);
    await page.reload();
    await expect(open.getByRole('article')).toHaveCount(2);
    await (await hydrated(again)).fill('And once more?');
    await expect(page.getByRole('button', { name: 'Ask', exact: true })).toBeEnabled();

    // Deleting asks first, then removes it from the list.
    await deleteIt(page);
    await expect(earlierOnes(page).getByRole('button', { name: question })).toHaveCount(0);
    await expect(page).toHaveURL(/\/ask$/);
  });

  test('says so when the address names a conversation that is not theirs', async ({ page }) => {
    await page.goto('/ask?conversation=01990000-0000-7000-8000-00000000d001');
    await expect(
      page.getByRole('heading', { name: 'What would you like to know?', level: 1 }),
    ).toBeVisible();
    await expect(page.getByRole('main').getByRole('alert')).toBeVisible();
    await expect(page.getByLabel('Your question')).toBeVisible();
  });
});

// As the Executive: Ask takes six questions a minute from one person, and the General Manager's
// journey above asks two in each project.
test.describe('as an Executive', () => {
  test.use(signedInAs('executive'));

  test('an answer that comes after leaving Ask leaves the next page’s address alone', async ({
    page,
  }) => {
    test.setTimeout(90_000);
    // The answer is held back until the person is on another page of the app.
    let release: () => void = () => undefined;
    const left = new Promise<void>((resolve) => {
      release = resolve;
    });
    let held = false;
    let delivered = false;
    await page.route('**/api/v1/ask', async (route) => {
      const response = await route.fetch();
      held = true;
      await left;
      await route.fulfill({ response });
      delivered = true;
    });
    await page.goto('/ask');
    const box = await hydrated(page.getByLabel('Your question'));
    await box.fill(`Which stages have open leads, ${projectName()}?`);
    await page.getByRole('button', { name: 'Ask', exact: true }).click();
    await goToFiles(page);
    await expect.poll(() => held, { timeout: 45_000 }).toBe(true);
    release();
    await expect.poll(() => delivered).toBe(true);
    // Two frames for the page to take the answer in; `ask-screen.test.tsx` holds an answer back and
    // proves the rest.
    await page.evaluate(
      () =>
        new Promise((resolve) => {
          requestAnimationFrame(() => requestAnimationFrame(resolve));
        }),
    );
    await expect(page).toHaveURL(/\/knowledge$/);
  });
});

test.describe('as a tele-caller', () => {
  test.use(signedInAs('teleCaller'));

  test('does not see Ask', async ({ page }) => {
    await page.goto('/ask');
    await expect(page.getByRole('heading').first()).toBeVisible();
    await expect(page.getByLabel('Your question')).toHaveCount(0);
    await expect(page.getByRole('link', { name: 'Ask', exact: true })).toHaveCount(0);
  });
});

test.describe('as the snapshot company’s Executive', () => {
  test.use(signedInAs('snapshotExecutive'));

  test('reads an answer with its figures and sources', async ({ page }) => {
    test.setTimeout(90_000);
    await page.goto('/ask');
    const box = await hydrated(page.getByLabel('Your question'));
    await expectNoAxeViolations(page);
    // The list grows with every project's run of this journey, so it is no part of the pictures.
    await snap(page, 'ask-new', { mask: [earlierOnes(page)] });
    const question = 'How many open leads are in each stage?';
    await box.fill(question);
    await page.getByRole('button', { name: 'Ask', exact: true }).click();
    const open = page.getByRole('region', { name: question });
    await expect(open.getByRole('article')).toContainText(ANSWERED, { timeout: 45_000 });
    await expectSourceAndAmount(open);
    await expectNoAxeViolations(page);
    await snap(page, 'ask', { mask: [earlierOnes(page), page.locator('main time')] });
    await deleteIt(page);
  });
});
