import type { Page } from '@playwright/test';
import {
  ASSISTANTS,
  companyBox,
  openAssistant,
  openView,
  viewsOf,
  workLine,
} from './support/assistants';
import {
  expect,
  expectNoAxeViolations,
  hydrated,
  projectName,
  showCompany,
  signedInAs,
  snap,
  test,
} from './support/fixtures';
import { inboxRow, openInbox, openSuggestion, tenSeconds } from './support/inbox';
import { expectAllInSight } from './support/in-sight';
import { pickMore } from './support/more';
import { AUTONOMY, KILL_SWITCH } from './support/users';

// Settings › Assistants (docs/runs/phase7/vs-settings-systems.md points 4 and 5): one assistant is
// stopped, then all of them at one company, by keyboard; what waits in the Inbox is refused
// meanwhile; they start again, on a phone; and one Save keeps two choices and a limit together, and
// writes over nothing that was saved in another tab since.
// A stop reaches every journey on the database, so one project alone works it, at one company, and
// starts them again whatever happens.

const { company } = KILL_SWITCH;
const STOP = `Stop all at ${company.name}`;
const STOPPED = `All assistants are stopped at ${company.name}`;

/** Tries to carry out what waits there, which comes back while its assistant is stopped. */
async function carryOutRefused(page: Page): Promise<void> {
  await openInbox(page);
  const item = await openSuggestion(page, KILL_SWITCH.title, /^Call to /);
  await item.getByRole('button', { name: 'Add task' }).click();
  await tenSeconds(page);
  await expect(
    page
      .getByText('This assistant is switched off, so nothing it suggests can be carried out', {
        exact: false,
      })
      .first(),
  ).toBeVisible();
  await expect(inboxRow(page, KILL_SWITCH.title)).toHaveCount(1);
}

test.describe('stopping the assistants, as an Executive', () => {
  test.use(signedInAs('executive'));
  test.describe.configure({ mode: 'serial' });
  test.beforeEach(() => {
    test.skip(projectName() !== KILL_SWITCH.project, 'one project works the stops');
  });

  test('one is stopped from its own page and started again', async ({ page }) => {
    await openAssistant(page, company.name, 'Call notes');
    await pickMore(page, 'More for Call notes', 'Stop this assistant');
    const question = page.getByRole('alertdialog', { name: 'Stop Call notes?' });
    await expect(question).toContainText(`It stops at ${company.name} from its next step.`);
    await question.getByRole('button', { name: 'Stop this assistant' }).click();
    await expect(page.getByText(`Call notes is stopped at ${company.name}`)).toBeVisible();
    try {
      await expectNoAxeViolations(page);
      await carryOutRefused(page);
    } finally {
      await openAssistant(page, company.name, 'Call notes');
      await (await hydrated(page.getByRole('button', { name: 'Start it again' }))).click();
      await page.getByRole('alertdialog').getByRole('button', { name: 'Start it again' }).click();
      await expect(page.getByText('Call notes works again.')).toBeVisible();
    }
  });

  test('all are stopped by keyboard, and started again on a phone', async ({ page }) => {
    await page.goto(ASSISTANTS);
    await showCompany(page, company.name);
    const stop = await hydrated(page.getByRole('button', { name: STOP }));
    const question = page.getByRole('alertdialog', {
      name: `Stop all assistants at ${company.name}?`,
    });
    // Enter opens the question, whose way out holds the keyboard: a second Enter stops nothing.
    await stop.focus();
    await page.keyboard.press('Enter');
    await expect(question.getByRole('button', { name: 'Let them work' })).toBeFocused();
    await expect(question).toContainText('What already waits in the Inbox stays there');
    await expectNoAxeViolations(page);
    await page.keyboard.press('Enter');
    await expect(question).toHaveCount(0);
    await expect(stop).toBeFocused();
    await expect(page.getByText(STOPPED, { exact: true })).toHaveCount(0);

    await page.keyboard.press('Enter');
    await question.getByRole('button', { name: STOP }).focus();
    await page.keyboard.press('Enter');
    const band = page.getByText(STOPPED, { exact: true });
    await expect(band).toBeVisible();
    try {
      await expect(stop).toHaveCount(0);
      await expectNoAxeViolations(page);
      await carryOutRefused(page);
      // One assistant's page says so too, and leads back to where all are started.
      await page.goto(`/admin/agents/call-notes?company=${String(company.entityId)}`);
      await expect(band).toBeVisible();
      await expect(page.getByRole('link', { name: 'See all assistants' })).toBeVisible();
      await expect(page.getByRole('button', { name: 'More for Call notes' })).toHaveCount(0);
    } finally {
      await page.setViewportSize({ width: 390, height: 844 });
      await page.goto(ASSISTANTS);
      await (await hydrated(page.getByRole('button', { name: 'Start them again' }))).click();
      await page.getByRole('alertdialog').getByRole('button', { name: 'Start them again' }).click();
      await expect(page.getByText(`The assistants work again at ${company.name}.`)).toBeVisible();
    }
    await expect(band).toHaveCount(0);
    // On a phone the stop stands in the bar at the foot, reached without scrolling or a menu.
    await expect(page.getByRole('button', { name: STOP })).toBeInViewport();

    // Working again, the same suggestion goes through, as the Executive.
    await page.goto('/inbox');
    const item = await openSuggestion(page, KILL_SWITCH.title, /^Call to /);
    await item.getByRole('button', { name: 'Add task' }).click();
    await tenSeconds(page);
    await expect(page.getByText('The task is added.', { exact: true })).toBeVisible();
    await expect(inboxRow(page, KILL_SWITCH.title)).toHaveCount(0);
  });
});

test.describe('what an assistant may do, as an Executive', () => {
  test.use(signedInAs('executive'));

  const NAME = 'WhatsApp replies';
  const KINDS = ['Record details the customer gave', 'Add a follow-up task'] as const;

  test('one Save keeps two choices and a limit, and leaving asks first', async ({ page }) => {
    // The settings of this assistant at this company are no other journey's.
    test.skip(projectName() !== AUTONOMY.project, 'one project changes the settings');
    await openAssistant(page, AUTONOMY.company.name, NAME);
    const boxes = KINDS.map((kind) => workLine(page, kind).getByRole('combobox'));
    const limit = page.getByLabel('It stops for the day when it has spent');
    const save = page.getByRole('button', { name: 'Save changes' });
    await hydrated(limit);
    const kept = {
      choices: await Promise.all(boxes.map((box) => box.inputValue())),
      limit: await limit.inputValue(),
    };
    /** Fills the three boxes and saves them with one press. */
    const saveAs = async (choices: readonly string[], amount: string) => {
      for (const [at, box] of boxes.entries()) await box.selectOption(choices[at] ?? '');
      await limit.fill(amount);
      await save.click();
      await expect(page.getByText('Saved. It works by this from its next step on.')).toBeVisible();
    };
    try {
      await boxes[0]?.selectOption('suggest');
      await boxes[1]?.selectOption('shadow');
      await limit.fill('a lot');
      await expect(page.getByText('3 changes not saved').first()).toBeVisible();
      // Nothing goes until every box can be read, and nothing chosen is lost by leaving.
      await save.click();
      await expect(limit).toHaveAttribute('aria-invalid', 'true');
      await expect(limit).toBeFocused();
      await page.getByRole('link', { name: 'Assistants', exact: true }).last().click();
      const leaving = page.getByRole('dialog');
      await leaving.getByRole('button', { name: 'Keep editing' }).click();
      await expect(boxes[0] ?? limit).toHaveValue('suggest');

      await saveAs(['suggest', 'shadow'], '45');
      await page.reload();
      await expect(boxes[0] ?? limit).toHaveValue('suggest');
      await expect(boxes[1] ?? limit).toHaveValue('shadow');
      await expect(limit).toHaveValue(/^45(\.00)?$/);
      await expectNoAxeViolations(page);

      // Saved meanwhile in another tab: nothing is written over, and the page says what is new.
      const other = await page.context().newPage();
      await openAssistant(other, AUTONOMY.company.name, NAME);
      await (await hydrated(other.getByLabel('It stops for the day when it has spent'))).fill('60');
      await other.getByRole('button', { name: 'Save changes' }).click();
      await expect(other.getByText('Saved. It works by this from its next step on.')).toBeVisible();
      await other.close();
      await (await hydrated(boxes[1] ?? limit)).selectOption('suggest');
      await save.click();
      const news = page.getByRole('group', {
        name: 'This changed while it was open on your screen',
      });
      await expect(news).toBeFocused();
      await expect(news).toContainText('Daily limit');
      await expect(news).toContainText('₹60.00');
      await expect(limit).toHaveValue(/^60(\.00)?$/);
      await expect(boxes[1] ?? limit).toHaveValue('suggest');
      await expectNoAxeViolations(page);
      // Read and still right: the second press keeps both.
      await save.click();
      await expect(page.getByText('Saved. It works by this from its next step on.')).toBeVisible();
      await page.reload();
      await expect(limit).toHaveValue(/^60(\.00)?$/);
      await expect(boxes[1] ?? limit).toHaveValue('suggest');
    } finally {
      await page.reload();
      await hydrated(limit);
      if ((await limit.inputValue()) !== kept.limit) await saveAs(kept.choices, kept.limit);
    }
  });

  test('viewing several companies, each view turns to another in its own box', async ({ page }) => {
    await page.goto('/admin/agents/whatsapp-replies');
    const box = await hydrated(companyBox(page));
    // What holds for every company comes first, and each company has its own.
    await expect(box).toHaveValue('');
    await box.selectOption({ label: company.name });
    await expect(page).toHaveURL(new RegExp(`[?&]company=${String(company.entityId)}`));
    await expect(page.getByText(`For ${company.name} only.`, { exact: false })).toBeVisible();
    // The company goes along from view to view, and another is chosen there too.
    await openView(page, 'Its record');
    await expect(box).toHaveValue(String(company.entityId));
    await box.selectOption({ label: 'RCREF' });
    await expect(page.getByText(/^RCREF, \d{2}-\d{2}-\d{4} to /)).toBeAttached();
    await openView(page, 'What it did');
    await expect(box.locator('option:checked')).toHaveText('RCREF');
    await expectNoAxeViolations(page);
  });

  test('its page reads the same in every layout', async ({ page }) => {
    await openAssistant(page, 'Agro Solar Hub', NAME);
    await expectAllInSight(page, viewsOf(page));
    await expectNoAxeViolations(page);
    await snap(page, 'assistant-settings', { element: page.locator('main') });
  });
});
