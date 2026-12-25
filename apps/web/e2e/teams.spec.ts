import type { Browser, Page } from '@playwright/test';
import {
  dataGrid,
  expect,
  expectNoAxeViolations,
  hydrated,
  projectName,
  rowOf,
  showCompany,
  signedInAs,
  signedOut,
  snap,
  tableOrCards,
  test,
} from './support/fixtures';
import { setPasswordLinkFor } from './support/mail';
import { runLetters } from './support/run-letters';
import { signInThroughScreens } from './support/sign-in';
import { standInForTurnstile } from './support/turnstile';
import { E2E_PASSWORD, SNAPSHOT_COMPANY, SNAPSHOT_TEAM } from './support/users';
import { saveNewLead } from './support/new-lead';

// Admin › Teams and the first set-up of a company (docs/07-security.md §3.1). The
// team, its people and their leads are made through the screens alone, as on the first day of a
// real company: the seed writes nothing of them, and each person opens the link their invitation
// mailed. They work in RCREF, where no journey counts leads or team leads.

const COMPANY = 'RCREF';

/** The team and the people of one run, named by the first journey for the ones after it. */
interface Run {
  team: string;
  lead: string;
  caller: string;
  later: string;
}
let run: Run;

const emailOf = (name: string) => `${name.toLowerCase().replaceAll(' ', '-')}@shakti.test`;

/** People, narrowed to the company; the switcher keeps it for the pages after. */
async function openAdmin(page: Page, path: '/admin/teams' | '/admin/users'): Promise<void> {
  await page.goto(path);
  const showing = page.getByRole('button', { name: `Showing ${COMPANY}. Choose a company` });
  if (!(await showing.isVisible())) await showCompany(page, COMPANY);
}

/** Invites a person with a role, and with a team when one is named. */
async function invite(page: Page, name: string, role: string, team?: string): Promise<void> {
  await openAdmin(page, '/admin/users');
  await page.getByRole('link', { name: 'Invite a person' }).click();
  await expect(page.getByRole('heading', { name: 'Invite a person', level: 1 })).toBeVisible();
  const dialog = page.getByRole('main');
  await (await hydrated(dialog.getByLabel('Full name'))).fill(name);
  await dialog.getByLabel('Work email').fill(emailOf(name));
  await dialog.getByLabel(COMPANY, { exact: true }).selectOption({ label: role });
  const choice = dialog.getByLabel(`Team in ${COMPANY}`);
  await expect(choice).toHaveValue('');
  if (role === 'Sales Team Lead') {
    await expect(
      dialog.getByText('Without a team, this person sees only their own work.'),
    ).toBeVisible();
    await expectNoAxeViolations(page);
  }
  if (team !== undefined) await choice.selectOption({ label: team });
  await dialog.getByRole('button', { name: 'Send invitation' }).click();
  await expect(page.getByText(`Invitation sent to ${emailOf(name)}.`)).toBeVisible();
  await expect(page.getByRole('heading', { name: 'People', level: 1 })).toBeVisible();
}

/** A new person's first sign-in: the password from the mailed link, then the sign-in screen. */
async function firstSignIn(browser: Browser, name: string): Promise<Page> {
  const context = await browser.newContext(signedOut);
  await standInForTurnstile(context);
  const page = await context.newPage();
  await page.goto(await setPasswordLinkFor(emailOf(name)));
  await page.getByLabel('New password').fill(E2E_PASSWORD);
  await page.getByLabel('Type it again').fill(E2E_PASSWORD);
  await page.getByRole('button', { name: 'Save password' }).click();
  await expect(page.getByRole('heading', { name: 'Your password is saved' })).toBeVisible();
  await signInThroughScreens(page, emailOf(name));
  return page;
}

test.describe('a company’s first team, made through the screens alone', () => {
  // Each journey goes on with the first one's team; a mailed link works once.
  test.describe.configure({ mode: 'serial', retries: 0 });
  test.use(signedInAs('executive'));

  test('a team lead sees the lead of a caller in their team, and sets them a target', async ({
    page,
    browser,
  }) => {
    test.setTimeout(240_000);
    const tag = runLetters(String(Date.now()).slice(-7));
    const mine = (what: string) => `${what} ${projectName().replace('-', ' ')} ${tag}`;
    run = { team: mine('Team'), lead: mine('Lead'), caller: mine('Caller'), later: mine('Later') };

    // The team, from the keyboard.
    await openAdmin(page, '/admin/teams');
    await expect(page.getByRole('heading', { name: 'Teams', level: 1 })).toBeVisible();
    const add = page.getByRole('button', { name: 'Add a team' }).first();
    await add.press('Enter');
    const dialog = page.getByRole('dialog', { name: 'Add a team' });
    await expect(dialog).toBeVisible();
    await expectNoAxeViolations(page, { include: '[role="dialog"]' });
    await dialog.getByRole('button', { name: 'Add the team' }).press('Enter');
    await expect(dialog.getByText('Enter a name for the team.')).toBeVisible();
    await dialog.getByLabel('Team name').fill(run.team);
    await dialog.getByLabel('Team name').press('Enter');
    await expect(page.getByText(`${run.team} is added.`)).toBeVisible();
    await expect(add).toBeFocused();
    const teams = dataGrid(page, `Teams of ${COMPANY}`);
    await expect(rowOf(teams, run.team)).toContainText('No team lead');

    // Its people, by invitation.
    await invite(page, run.lead, 'Sales Team Lead', run.team);
    await invite(page, run.caller, 'Tele-Caller (Cold Calling)', run.team);
    await openAdmin(page, '/admin/teams');
    // Nobody leads the team until the invited team lead has signed in.
    await expect(rowOf(teams, run.team)).toContainText(`${run.lead} (invited)`);
    await expect(rowOf(teams, run.team)).toContainText('2 people');
    await page.getByRole('button', { name: `Open the people of ${run.team}` }).click();
    const people = page.getByRole('dialog', { name: `People in ${run.team}` });
    await expect(people.getByRole('link', { name: run.caller })).toBeVisible();
    await expectNoAxeViolations(page, { include: '[role="dialog"]' });
    // A person's name opens their own page, where the team is changed.
    await people.getByRole('link', { name: run.caller }).press('Enter');
    await expect(page.getByRole('heading', { name: run.caller, level: 1 })).toBeVisible();
    await expect(page.getByRole('link', { name: 'Change roles' })).toBeVisible();
    await expect(page.getByRole('link', { name: `In the team ${run.team}` })).toBeVisible();

    // A new name shows on the list at once, with the people still in the team.
    await openAdmin(page, '/admin/teams');
    await page.getByRole('button', { name: `More actions for ${run.team}` }).click();
    await page.getByRole('menuitem', { name: 'Rename' }).click();
    const rename = page.getByRole('dialog', { name: `Rename ${run.team}` });
    await expect(rename.getByLabel('Team name')).toHaveValue(run.team);
    await expectNoAxeViolations(page, { include: '[role="dialog"]' });
    run.team = `New ${run.team}`;
    await rename.getByLabel('Team name').fill(run.team);
    await rename.getByRole('button', { name: 'Save name' }).click();
    await expect(page.getByText(`The team is now called ${run.team}.`)).toBeVisible();
    await expect(rowOf(teams, run.team)).toContainText(run.lead);

    // A team with people in it is not archived, and the refusal says how many.
    await page.getByRole('button', { name: `More actions for ${run.team}` }).click();
    await page.getByRole('menuitem', { name: 'Archive' }).click();
    const archive = page.getByRole('alertdialog', { name: `Archive ${run.team}?` });
    await expect(archive).toBeVisible();
    await expectNoAxeViolations(page, { include: '[role="alertdialog"]' });
    // The question says so before it is pressed, and the refusal says it again.
    await expect(archive.getByText('2 people are still in this team.')).toBeVisible();
    await archive.getByRole('button', { name: 'Archive team' }).click();
    await expect(archive.getByRole('alert')).toContainText('2 people are still in this team.');
    await expectNoAxeViolations(page, { include: '[role="alertdialog"]' });
    await page.keyboard.press('Escape');
    await expect(page.getByRole('button', { name: `More actions for ${run.team}` })).toBeFocused();

    // The caller adds a lead; the team lead sees it and sets the caller's target.
    const customer = mine('Kheti');
    const caller = await firstSignIn(browser, run.caller);
    await saveNewLead(caller, { name: customer });
    await caller.context().close();
    const lead = await firstSignIn(browser, run.lead);
    await lead.goto('/leads?view=open');
    await expect(rowOf(dataGrid(lead, 'Leads'), customer)).toBeVisible();
    await lead.goto('/targets?each=day');
    const target = lead.locator(`input[aria-label="${run.caller}, Calls: target"]`);
    if (projectName() === 'phone') {
      const measures = lead.getByRole('button', { name: `Add a target for ${run.caller}` });
      await (await hydrated(measures)).click();
    }
    await (await hydrated(target)).fill('10');
    await lead.getByRole('button', { name: 'Save 1 change' }).click();
    await expect(lead.getByText('The target is saved.')).toBeVisible();
    await expect(
      rowOf(
        tableOrCards(lead, 'Targets changed lately, newest first'),
        new RegExp(`${run.caller}, Calls`),
      ),
    ).toBeVisible();
    await lead.context().close();
  });

  test('a lead added before the caller had a team is seen once they are in it', async ({
    page,
    browser,
  }) => {
    test.setTimeout(240_000);
    await invite(page, run.later, 'Tele-Caller (Cold Calling)');
    const customer = `Early ${run.later}`;
    const caller = await firstSignIn(browser, run.later);
    await saveNewLead(caller, { name: customer });
    await caller.context().close();

    // Out of the team lead's sight, and the Executive is told why a target cannot be set.
    const context = await browser.newContext(signedOut);
    await standInForTurnstile(context);
    const lead = await context.newPage();
    await signInThroughScreens(lead, emailOf(run.lead));
    await lead.goto('/leads?view=open');
    await expect(dataGrid(lead, 'Leads')).toBeVisible();
    await expect(lead.getByText(customer)).toHaveCount(0);
    await openAdmin(page, '/admin/teams');
    const without = page.getByRole('list', { name: 'People who need a team' });
    await expect(page.getByText('No target can be set for them')).toBeVisible();
    await expectNoAxeViolations(page);
    // The band leads to them, and each name to its own page.
    await page.getByRole('link', { name: 'See them in People' }).click();
    await expect(page.getByRole('heading', { name: 'People', level: 1 })).toBeVisible();
    await expect(page.getByRole('link', { name: /^Needs you/ })).toHaveAttribute(
      'aria-current',
      'page',
    );
    await expect(page).toHaveURL(/view=needs_you&company=\d+$/);
    await page.goBack();
    await without.getByRole('link', { name: run.later }).click();
    await expect(page.getByText(`${run.later} needs a team at ${COMPANY}`)).toBeVisible();

    // Change roles: the role stays, the team is chosen, and the form says what goes along.
    await page.getByRole('link', { name: 'Choose a team' }).click();
    const later = page.getByRole('heading', { name: `Change roles for ${run.later}`, level: 1 });
    await expect(later).toBeVisible();
    const dialog = page.getByRole('main');
    await dialog.getByLabel(`Team in ${COMPANY}`).selectOption({ label: run.team });
    await expect(dialog.getByText('Their 1 open lead goes along')).toBeVisible();
    await expectNoAxeViolations(page);
    await dialog.getByRole('button', { name: 'Save roles' }).click();
    await expect(later).toHaveCount(0);
    await expect(page.getByRole('link', { name: `In the team ${run.team}` })).toBeVisible();
    await expect(page.getByText(/needs a team at/)).toHaveCount(0);

    await lead.goto('/leads?view=open');
    await expect(rowOf(dataGrid(lead, 'Leads'), customer)).toBeVisible();
    await context.close();
  });

  test('a team is archived once the leads somebody left on it are moved', async ({ page }) => {
    test.setTimeout(180_000);
    const second = `Second ${run.team}`;
    await openAdmin(page, '/admin/teams');
    await page.getByRole('button', { name: 'Add a team' }).first().click();
    const add = page.getByRole('dialog', { name: 'Add a team' });
    await expect(add.getByText(`The team will belong to ${COMPANY}.`)).toBeVisible();
    await add.getByLabel('Team name').fill(second);
    await add.getByRole('button', { name: 'Add the team' }).click();
    await expect(page.getByText(`${second} is added.`)).toBeVisible();

    // The caller goes to it with their lead, and then to another company without it.
    const rolesOf = async () => {
      await page.getByRole('link', { name: 'Change roles' }).click();
      await expect(changing).toBeVisible();
      return page.getByRole('main');
    };
    const changing = page.getByRole('heading', {
      name: `Change roles for ${run.caller}`,
      level: 1,
    });
    const people = (team: string) => page.getByRole('dialog', { name: `People in ${team}` });
    const teams = dataGrid(page, `Teams of ${COMPANY}`);
    await openAdmin(page, '/admin/teams');
    await expect(rowOf(teams, run.team).filter({ hasNotText: second })).toContainText('3 people');
    await page.getByRole('button', { name: `Open the people of ${run.team}`, exact: true }).click();
    await people(run.team).getByRole('link', { name: run.caller }).click();
    let dialog = await rolesOf();
    await dialog.getByLabel(`Team in ${COMPANY}`).selectOption({ label: second });
    await expect(dialog.getByText('This team has no team lead yet')).toBeVisible();
    await dialog.getByRole('button', { name: 'Save roles' }).click();
    await expect(changing).toHaveCount(0);
    await showCompany(page, 'All companies');
    dialog = await rolesOf();
    await dialog
      .getByLabel('Shakti Supreme', { exact: true })
      .selectOption({ label: 'Tele-Caller (Cold Calling)' });
    await dialog.getByLabel(COMPANY, { exact: true }).selectOption({ label: 'No access' });
    await dialog.getByRole('button', { name: 'Save roles' }).click();
    await expect(changing).toHaveCount(0);

    // The lead is in the way of the archive, which says so and what to do.
    await openAdmin(page, '/admin/teams');
    const row = rowOf(teams, second);
    await expect(row).toContainText('1 open lead left behind');
    const archive = page.getByRole('alertdialog', { name: `Archive ${second}?` });
    const openArchive = async () => {
      await page.getByRole('button', { name: `More actions for ${second}` }).click();
      await page.getByRole('menuitem', { name: 'Archive' }).click();
      await archive.getByRole('button', { name: 'Archive team' }).click();
    };
    await openArchive();
    await expect(archive.getByText('1 open lead is still on this team.')).toBeVisible();
    await expectNoAxeViolations(page, { include: '[role="alertdialog"]' });
    await page.keyboard.press('Escape');

    // Moved from the people of the team, though the person works in another company now.
    await expect(row).toContainText('No one');
    await page.getByRole('button', { name: `Open the people of ${second}` }).click();
    await expectNoAxeViolations(page, { include: '[role="dialog"]' });
    await people(second)
      .getByRole('button', { name: `Move all leads of ${run.caller}` })
      .click();
    const move = page.getByRole('dialog', { name: `Move all leads from ${run.caller}` });
    await move.getByLabel('Give the leads to').selectOption({ label: run.later });
    await expectNoAxeViolations(page, { include: '[role="dialog"]' });
    await move.getByRole('button', { name: 'Move leads' }).click();
    const moved = page.getByText(`1 lead moved from ${run.caller}.`);
    await expect(moved).toBeVisible();
    // It goes by itself once no pointer rests on it, and would lie across the menu opened next.
    await page.mouse.move(0, 0);
    await expect(moved).toHaveCount(0);
    await expect(row).not.toContainText('left behind');

    // Archived, and focus is where the next team is added.
    await openArchive();
    await expect(page.getByText(`${second} is archived.`)).toBeVisible();
    await expect(page.getByRole('button', { name: 'Add a team' }).first()).toBeFocused();
  });

  test('a second save of one person’s roles says what changed meanwhile', async ({
    page,
    context,
  }) => {
    test.setTimeout(180_000);
    await openAdmin(page, '/admin/teams');
    await rowOf(dataGrid(page, 'Teams'), run.team)
      .getByRole('button', { name: /in New Team/ })
      .click();
    await page
      .getByRole('dialog', { name: `People in ${run.team}` })
      .getByRole('link', { name: run.later })
      .click();
    await page.waitForURL('**/admin/users?person=*');
    const rolesIn = async (tab: Page) => {
      await (await hydrated(tab.getByRole('button', { name: `Actions for ${run.later}` }))).click();
      await tab.getByRole('menuitem', { name: 'Change roles' }).click();
      return tab.getByRole('dialog', { name: `Change roles for ${run.later}` });
    };
    const second = await context.newPage();
    await second.goto(page.url());
    const mine = await rolesIn(second);
    await mine
      .getByLabel(COMPANY, { exact: true })
      .selectOption({ label: 'Tele-Caller (Lead Calling)' });

    // The first tab takes the person out of their team while the second one's form is open.
    const theirs = await rolesIn(page);
    await theirs.getByLabel(`Team in ${COMPANY}`).selectOption({ label: 'No team' });
    await theirs.getByRole('button', { name: 'Save roles' }).click();
    await expect(theirs).toBeHidden();

    await mine.getByRole('button', { name: 'Save roles' }).click();
    await expect(
      mine.getByText('Someone else changed this person', { exact: false }),
    ).toBeVisible();
    await expect(
      mine.getByText(
        `${COMPANY}: before, Tele-Caller (Cold Calling) in ${run.team}. Now, Tele-Caller (Cold Calling), no team.`,
      ),
    ).toBeVisible();
    // The role chosen here is kept, and the team left alone follows the change.
    await expect(mine.getByLabel(`Team in ${COMPANY}`)).toHaveValue('');
    await expectNoAxeViolations(second, { include: '[role="dialog"]' });
    await mine.getByRole('button', { name: 'Save roles' }).click();
    await expect(mine).toBeHidden();
    const row = rowOf(dataGrid(second, 'Team members'), run.later);
    await expect(row).toContainText('Tele-Caller (Lead Calling)');
    await expect(row).not.toContainText(run.team);
  });
});

test.describe('the Teams page of the snapshot company', () => {
  test.use(signedInAs('executive'));

  // Only the seed writes to this company (users.ts), so the picture shows its own rows.
  test('lists its team and who has none', async ({ page }) => {
    await page.goto('/admin/teams');
    await showCompany(page, SNAPSHOT_COMPANY.name);
    await expect(
      dataGrid(page, `Teams of ${SNAPSHOT_COMPANY.name}`).getByText(SNAPSHOT_TEAM.name),
    ).toBeVisible();
    await expect(page.getByRole('link', { name: 'Geeta Kumari' })).toBeVisible();
    await expectNoAxeViolations(page);
    await snap(page, 'teams');
  });
});
