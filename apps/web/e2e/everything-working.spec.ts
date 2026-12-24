import type { Page } from '@playwright/test';
import {
  dataGrid,
  expect,
  expectNoAxeViolations,
  hydrated,
  rowOf,
  showCompany,
  signedInAs,
  snap,
  test,
} from './support/fixtures';
import { pickMore } from './support/more';
import { runLetters } from './support/run-letters';
import {
  computerCard,
  leaveKey,
  linkCompany,
  setUpComputer,
  stopComputer,
  TALLY,
} from './support/tally-computers';
import { SNAPSHOT_COMPANY } from './support/users';

// Settings › Is everything working? (docs/runs/phase7/vs-settings-systems.md point 1): the answer in
// the first line, what to do about it with one button a line, every connection, and the way to the
// details. The journeys' database always holds something that needs a person (the seed's held-back
// update and failed messages), so the answer here is a No; the Yes and each read that failed are
// in `src/app/(bos)/admin/integrations/page.test.tsx`, where the health check's answer is given.

const ADDRESS = '/admin/integrations';
const NO = /^No\. \d+ of \d+ connections? needs? a person\./;

const todo = (page: Page) => page.getByRole('list', { name: 'What to do' }).getByRole('listitem');

test.describe('as an Executive', () => {
  test.use(signedInAs('executive'));

  test('a No says what needs a person, each with its button', async ({ page }) => {
    await page.goto(ADDRESS);
    await showCompany(page, SNAPSHOT_COMPANY.name);
    await expect(
      page.getByRole('heading', { name: 'Is everything working?', level: 1 }),
    ).toBeVisible();
    await expect(page.getByRole('status').filter({ hasText: NO })).toContainText('Checked at');
    // The snapshot company's one update that was held back, and the connection it belongs to.
    const held = todo(page).filter({ hasText: '1 update was held back' });
    await expect(held.getByRole('button', { name: 'Send again' })).toBeVisible();
    await expect(rowOf(dataGrid(page, 'All connections'), 'Updates between screens')).toContainText(
      'Needs a person',
    );
    // From one company the messages filed under none are not handled again; the line says so.
    await expect(
      todo(page).filter({ hasText: 'Choose All companies at the top to handle them again.' }),
    ).not.toHaveCount(0);
    for (const line of await todo(page).all()) {
      expect(await line.getByRole('button').or(line.getByRole('link')).count()).toBeLessThan(2);
    }
    await expectNoAxeViolations(page);
    await snap(page, 'everything-working');
  });

  test('a computer that never answered is a line, until it is stopped', async ({
    page,
  }, testInfo) => {
    const run = String(Date.now()).slice(-6);
    const name = `Till ${testInfo.project.name} ${run}`;
    await setUpComputer(page, name);
    await leaveKey(page);
    // The health check counts a computer once it is to read a company.
    await linkCompany(page, {
      computer: name,
      company: 'RCREF',
      tally: `RCREF till ${testInfo.project.name} ${runLetters(run)}`,
    });
    try {
      await page.goto(ADDRESS);
      const line = todo(page).filter({ hasText: `${name} has not answered yet` });
      await expect(line).toHaveCount(1);
      await line.getByRole('link', { name: 'See the computer' }).click();
      await expect(computerCard(page, name)).toBeVisible();
    } finally {
      await page.goto(TALLY);
      await stopComputer(page, name);
    }
    await page.goto(ADDRESS);
    await expect(page.getByRole('status').filter({ hasText: NO })).toBeVisible();
    await expect(page.getByText(`${name} has not answered yet`)).toHaveCount(0);
  });

  test('times one message, and opens the details', async ({ page }) => {
    await page.goto(ADDRESS);
    await pickMore(page, 'More for the connections', 'Time one message');
    await expect(page.getByText(/^It arrived in [\d,]+ milliseconds\.$/)).toBeVisible();
    await (await hydrated(page.getByRole('button', { name: 'Check again' }))).click();
    await expect(page.getByRole('status').filter({ hasText: NO })).toBeVisible();
    await pickMore(page, 'More for the connections', 'See the details');
    await expect(
      page.getByRole('heading', { name: 'Connections in detail', level: 1 }),
    ).toBeVisible();
    await page.getByRole('link', { name: 'Is everything working?' }).last().click();
    await expect(
      page.getByRole('heading', { name: 'Is everything working?', level: 1 }),
    ).toBeVisible();
  });
});
