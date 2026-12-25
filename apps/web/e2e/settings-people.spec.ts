import type { Browser, Locator, Page } from '@playwright/test';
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
  test,
} from './support/fixtures';
import { setPasswordLinkFor } from './support/mail';
import { runLetters } from './support/run-letters';
import { chooseFromMore, openCompany } from './support/settings';
import { signInThroughScreens, submitSignIn } from './support/sign-in';
import { standInForTurnstile } from './support/turnstile';
import { E2E_PASSWORD, SNAPSHOT_COMPANY } from './support/users';

// Admin › People (docs/runs/phase7/vs-settings.md, points 6 and 7): the four things that make a
// person need somebody, each made and ended through the screens alone, and a person's own page. The
// people are this run's own and work in RCREF, whose people stand in no picture.

const COMPANY = 'RCREF';
interface Run {
  caller: string;
  other: string;
  team: string;
}
let run: Run;

const emailOf = (name: string) => `${name.toLowerCase().replaceAll(' ', '-')}@shakti.test`;
const freshMobile = () => `9${String(Math.floor(Math.random() * 1e9)).padStart(9, '0')}`;
const octet = () => String(1 + Math.floor(Math.random() * 250));

/** People, narrowed to the company and to one person, in a view. */
async function find(page: Page, name: string, view = 'all') {
  await page.goto(`/admin/users?view=${view}&q=${encodeURIComponent(name)}`);
  const showing = page.getByRole('button', { name: `Showing ${COMPANY}. Choose a company` });
  if (!(await showing.isVisible())) await showCompany(page, COMPANY);
  return rowOf(dataGrid(page, 'People'), name);
}

async function openPerson(page: Page, name: string): Promise<void> {
  await (await find(page, name)).getByRole('link', { name, exact: true }).click();
  await expect(page.getByRole('heading', { name, level: 1 })).toBeVisible();
}

async function invite(page: Page, name: string): Promise<void> {
  await find(page, name);
  await page.getByRole('link', { name: 'Invite a person' }).click();
  await (await hydrated(page.getByLabel('Full name'))).fill(name);
  await page.getByLabel('Work email').fill(emailOf(name));
  await page
    .getByLabel(COMPANY, { exact: true })
    .selectOption({ label: 'Tele-Caller (Cold Calling)' });
  await page.getByRole('button', { name: 'Send invitation' }).click();
  await expect(page.getByText(`Invitation sent to ${emailOf(name)}.`)).toBeVisible();
}

/** A visitor with an address of their own, whose sign-ins count apart from every other's. */
async function visitor(browser: Browser): Promise<Page> {
  const context = await browser.newContext({
    ...signedOut,
    extraHTTPHeaders: { 'x-forwarded-for': `10.${octet()}.${octet()}.${octet()}` },
  });
  await standInForTurnstile(context);
  return context.newPage();
}

async function firstSignIn(browser: Browser, name: string): Promise<Page> {
  const page = await visitor(browser);
  await page.goto(await setPasswordLinkFor(emailOf(name)));
  await page.getByLabel('New password').fill(E2E_PASSWORD);
  await page.getByLabel('Type it again').fill(E2E_PASSWORD);
  await page.getByRole('button', { name: 'Save password' }).click();
  await expect(page.getByRole('heading', { name: 'Your password is saved' })).toBeVisible();
  await signInThroughScreens(page, emailOf(name));
  return page;
}

test.describe('who needs somebody, and what ends it', () => {
  // Each goes on with the first one's people; a mailed link works once.
  test.describe.configure({ mode: 'serial', retries: 0 });
  test.use(signedInAs('executive'));

  test('an invitation nobody used, and the team a caller’s role wants', async ({
    page,
    browser,
  }) => {
    test.setTimeout(240_000);
    const tag = runLetters(String(Date.now()).slice(-7));
    const mine = (what: string) => `${what} ${projectName().replace('-', ' ')} ${tag}`;
    run = { caller: mine('Asha'), other: mine('Binod'), team: mine('Crew') };

    await invite(page, run.caller);
    const row = await find(page, run.caller, 'needs_you');
    await expect(row).toContainText('Not signed in yet');
    await expect(row).toContainText(`At ${COMPANY} no target can be set for them`);
    await expect(page.getByRole('link', { name: /^Needs you 1/ })).toBeVisible();
    await expectNoAxeViolations(page);

    // The invitation goes out once more from their own page, with a link that takes the first one's
    // place, which is the one they use below.
    await row.getByRole('link', { name: run.caller, exact: true }).click();
    const again = await hydrated(page.getByRole('button', { name: 'Send invitation again' }));
    await again.click();
    const asked = page.getByRole('alertdialog', {
      name: `Send ${run.caller} the invitation again?`,
    });
    await expect(asked).toContainText(`A new email goes to ${emailOf(run.caller)}`);
    await expectNoAxeViolations(page, { include: '[role="alertdialog"]' });
    await asked.getByRole('button', { name: 'Not now' }).click();
    await expect(again).toBeFocused();
    await again.click();
    await asked.getByRole('button', { name: 'Send invitation' }).click();
    await expect(page.getByText(`Invitation sent to ${emailOf(run.caller)}.`)).toBeVisible();

    // Signed in, the invitation is no longer asked about; the team still is.
    await (await firstSignIn(browser, run.caller)).context().close();
    await find(page, run.caller, 'needs_you');
    await expect(row).toContainText('Needs a team');
    await expect(row).not.toContainText('Not signed in yet');

    // A team made for the company, then chosen from the row itself.
    await page.goto('/admin/teams');
    await (await hydrated(page.getByRole('button', { name: 'Add a team' }).first())).click();
    const add = page.getByRole('dialog', { name: 'Add a team' });
    await add.getByLabel('Team name').fill(run.team);
    await add.getByRole('button', { name: 'Add the team' }).click();
    await expect(page.getByText(`${run.team} is added.`)).toBeVisible();
    await find(page, run.caller, 'needs_you');
    await row.getByRole('link', { name: `Choose a team for ${run.caller}` }).click();
    const team = await hydrated(page.getByLabel(`Team in ${COMPANY}`));
    await team.selectOption({ label: run.team });
    // The count stands in the header, or in the bar on a phone, and leaving asks.
    await expect(page.getByText('1 change not saved').filter({ visible: true })).toBeVisible();
    await page.getByRole('link', { name: 'Cancel' }).click();
    const question = page.getByRole('dialog', { name: 'Leave without saving?' });
    await question.getByRole('button', { name: 'Keep editing' }).click();
    await expectNoAxeViolations(page);
    await page.getByRole('button', { name: 'Save roles' }).click();
    await expect(page.getByRole('link', { name: `In the team ${run.team}` })).toBeVisible();
    await find(page, run.caller, 'needs_you');
    await expect(row).toHaveCount(0);
    await expect(page.getByText('Nobody matches.', { exact: false })).toBeVisible();
  });

  test('a person the sign-in turned away is let in again', async ({ page, browser }) => {
    test.setTimeout(180_000);
    const caller = await visitor(browser);
    const email = emailOf(run.caller);
    // Five wrong passwords from one place, and the sixth try is not looked at any more.
    for (let attempt = 0; attempt < 6; attempt += 1) {
      await submitSignIn(caller, email, 'not the password at all');
      await expect(caller.getByRole('alert').filter({ hasText: /\S/ }).first()).toBeVisible();
    }
    const row = await find(page, run.caller, 'needs_you');
    await expect(row).toContainText('Could not sign in');
    await row.getByRole('link', { name: run.caller, exact: true }).click();
    await expect(
      page.getByText('Sign-in was refused after too many wrong passwords'),
    ).toBeVisible();
    await expectNoAxeViolations(page);

    const letIn = await hydrated(page.getByRole('button', { name: 'Let them try again' }));
    await letIn.click();
    const question = page.getByRole('alertdialog', { name: `Have you spoken to ${run.caller}?` });
    await expect(question).toBeVisible();
    await expectNoAxeViolations(page, { include: '[role="alertdialog"]' });
    await question.getByRole('button', { name: 'Not yet' }).click();
    await expect(letIn).toBeFocused();
    await letIn.click();
    await question.getByRole('button', { name: 'Let them try again' }).click();
    await expect(page.getByText(`${run.caller} can try signing in again.`)).toBeVisible();
    await expect(page.getByText('Sign-in was refused after too many wrong passwords')).toHaveCount(
      0,
    );
    // From the same place, with the right password.
    await signInThroughScreens(caller, email);
    await caller.context().close();
  });

  test('a suspended person’s leads are moved, and they are reactivated', async ({
    page,
    browser,
  }) => {
    test.setTimeout(240_000);
    await invite(page, run.other);
    await (await firstSignIn(browser, run.other)).context().close();
    const caller = await visitor(browser);
    await signInThroughScreens(caller, emailOf(run.caller));
    await caller.goto('/leads/new');
    await caller.getByLabel('Customer name').fill(`Kheti ${run.caller}`);
    await caller.getByLabel('Mobile number').fill(freshMobile());
    await caller.getByLabel('Line of business').selectOption({ index: 1 });
    await caller.getByLabel('Type of customer').selectOption({ label: 'Farm' });
    await caller.getByRole('button', { name: 'Save lead' }).click();
    await expect(caller.getByText(/^Lead saved for/)).toBeVisible();

    await openPerson(page, run.caller);
    await expect(page.getByText(/, with 1 open lead$/)).toBeVisible();
    await chooseFromMore(page, 'Suspend');
    const suspend = page.getByRole('alertdialog', { name: `Suspend ${run.caller}?` });
    await expect(suspend).toBeVisible();
    await expectNoAxeViolations(page, { include: '[role="alertdialog"]' });
    await suspend.getByRole('button', { name: 'Suspend', exact: true }).click();
    await expect(page.getByText(`${run.caller} is suspended.`)).toBeVisible();
    // Signed out everywhere, and the leads are what is left to do.
    await expect(page.getByText('Not signed in on any browser now.')).toBeVisible();
    const band = page.getByText(`1 open lead is still with ${run.caller}`);
    await expect(band).toBeVisible();
    await caller.goto('/home');
    await caller.waitForURL(/\/sign-in/);
    await caller.context().close();

    await (await hydrated(page.getByRole('button', { name: 'Move all leads' }))).click();
    const move = page.getByRole('dialog', { name: `Move all leads from ${run.caller}` });
    await move.getByLabel('Give the leads to').selectOption({ label: run.other });
    await move.getByRole('button', { name: 'Move leads' }).click();
    await expect(page.getByText(`1 lead moved from ${run.caller}.`)).toBeVisible();
    await expect(band).toHaveCount(0);

    await chooseFromMore(page, 'Reactivate');
    const again = page.getByRole('alertdialog', { name: `Reactivate ${run.caller}?` });
    await again.getByRole('button', { name: 'Reactivate' }).click();
    await expect(page.getByText(`${run.caller} can sign in again.`)).toBeVisible();
    await expect(page.getByRole('main').getByText('Suspended', { exact: true })).toHaveCount(0);
  });

  test('from one of their two companies nothing is offered that would be refused', async ({
    page,
  }) => {
    test.setTimeout(120_000);
    await openPerson(page, run.caller);
    const change = page.getByRole('link', { name: 'Change roles' });
    const note = page.getByRole('note').filter({ hasText: 'also works in a company' });
    await expect(change).toBeVisible();
    await expect(note).toHaveCount(0);

    await showCompany(page, 'All companies');
    await change.click();
    await (
      await hydrated(page.getByLabel('Shakti Supreme', { exact: true }))
    ).selectOption({ label: 'Accounts' });
    // Their page comes slowly after Save. A company chosen meanwhile is not held up by the form,
    // which has nothing left to lose.
    const { pathname } = new URL(page.url());
    const theirs = (url: URL) => url.pathname === pathname && !url.searchParams.has('change');
    await page.route(theirs, async (route) => {
      await new Promise((resolve) => setTimeout(resolve, 1_500));
      await route.continue();
    });
    await page.getByRole('button', { name: 'Save roles' }).click();
    await expect(page.getByText(`Roles changed for ${run.caller}.`)).toBeVisible();
    await expect(
      page.getByRole('heading', { name: `Change roles for ${run.caller}`, level: 1 }),
    ).toBeVisible();
    await showCompany(page, COMPANY);
    await page.unroute(theirs);
    await expect(
      page.getByRole('heading', { name: run.caller, exact: true, level: 1 }),
    ).toBeVisible();
    await expect(note).toContainText('choose All companies at the top of the screen first');
    await expect(change).toHaveCount(0);
    // The other company is named nowhere on the page, nor in what the page was sent.
    const role = 'Accounts';
    await expect(page.getByRole('main').getByText(role)).toHaveCount(0);
    // Asked for by its address, the form is not there either.
    await page.goto(`${new URL(page.url()).pathname}?change=roles`);
    await expect(page.getByRole('heading', { name: run.caller, level: 1 })).toBeVisible();
    await expect(page.getByRole('button', { name: 'Save roles' })).toHaveCount(0);
    await expectNoAxeViolations(page);

    // Back to one company, so that nothing of this run stands in another.
    await showCompany(page, 'All companies');
    // The address still asks for the form, which can be had from here.
    await (
      await hydrated(page.getByLabel('Shakti Supreme', { exact: true }))
    ).selectOption({ label: 'No access' });
    await page.getByRole('button', { name: 'Save roles' }).click();
    await expect(page.getByText(`Roles changed for ${run.caller}.`)).toBeVisible();
  });
});

test.describe('the pages of people on a phone', () => {
  test.use(signedInAs('executive'));

  test('do not slide sideways with text at twice its size (L6)', async ({ page }) => {
    test.skip(projectName() !== 'phone', 'the cards of a phone');
    for (const address of [
      '/admin/teams',
      '/settings/whatsapp-templates',
      '/admin/users?view=all',
    ]) {
      await page.goto(address);
      await expect(page.getByRole('heading', { level: 1 })).toBeVisible();
      await page.addStyleTag({ content: 'html { font-size: 200% !important; }' });
      await expect
        .poll(() =>
          page.evaluate(
            () => document.documentElement.scrollWidth - document.documentElement.clientWidth,
          ),
        )
        .toBe(0);
    }
  });

  test('have the buttons of their bar one under another where large text leaves no room', async ({
    page,
  }) => {
    test.skip(projectName() !== 'phone', 'Only a phone has the bar.');
    await openCompany(page, SNAPSHOT_COMPANY.name);
    const company = new URL(page.url()).pathname;
    for (const width of [400, 320]) {
      await page.setViewportSize({ width, height: 800 });
      for (const [address, other, main] of [
        [company, 'Print a proof page', 'Edit details'],
        [`${company}?edit=details`, 'Cancel', 'Save changes'],
        ['/admin/users?view=all', 'Roles', 'Invite a person'],
      ] as const) {
        await page.goto(address);
        const bar = page.locator('[data-action-bar]');
        await expect(bar).toBeVisible();
        await page.addStyleTag({ content: 'html { font-size: 200% !important; }' });
        const at = `${address} at ${String(width)}`;
        for (const name of [other, main]) {
          const button = bar.getByRole(/Print|Save/.test(name) ? 'button' : 'link', { name });
          const cut = () =>
            button.evaluate((el) => {
              const words = document.createRange();
              words.selectNodeContents(el);
              const { left, right } = words.getBoundingClientRect();
              const box = el.getBoundingClientRect();
              // How far the words, and then the button, reach past what holds them.
              return Math.ceil(
                Math.max(right - box.right, box.left - left, box.right - window.innerWidth, 0),
              );
            });
          await expect.poll(cut, `${name}, ${at}`).toBe(0);
        }
        // The page still ends above the bar, however many lines it has.
        await page.evaluate(() => {
          window.scrollTo(0, document.documentElement.scrollHeight);
        });
        const ends = () =>
          page.getByRole('main').evaluate((part) => {
            const top = part.querySelector('[data-action-bar]')?.getBoundingClientRect().top ?? 0;
            const last = [...part.querySelectorAll('a, button, input, li, dd')]
              .filter((el) => el.closest('[data-action-bar]') === null && el.checkVisibility())
              .map((el) => el.getBoundingClientRect().bottom);
            return Math.ceil(Math.max(...last) - top);
          });
        await expect.poll(ends, at).toBeLessThanOrEqual(0);
      }
    }
  });

  test('a role stands on the line of its company’s name (L7)', async ({ page }) => {
    test.skip(projectName() !== 'phone', 'the room for a finger');
    await page.goto('/admin/users?view=all');
    await showCompany(page, SNAPSHOT_COMPANY.name);
    await dataGrid(page, 'People')
      .getByRole('link', { name: 'Snapshot Executive', exact: true })
      .click();
    const region = page.getByRole('region', { name: 'What they can do' });
    const role = region.getByRole('link', { name: 'Executive', exact: true });
    const middle = async (part: Locator) => {
      const box = await part.boundingBox();
      if (box === null) throw new Error('nothing is drawn there');
      return box.y + box.height / 2;
    };
    const name = region.getByText(SNAPSHOT_COMPANY.name, { exact: true });
    expect(Math.abs((await middle(role)) - (await middle(name)))).toBeLessThanOrEqual(2);
    expect((await role.boundingBox())?.height).toBeGreaterThanOrEqual(44);
  });
});

test.describe('the pictures of People, in the snapshot company', () => {
  test.use(signedInAs('executive'));

  // Only the seed writes to this company (users.ts).
  test('who needs somebody, a person’s page and the two forms', async ({ page }) => {
    await page.goto('/admin/users');
    await showCompany(page, SNAPSHOT_COMPANY.name);
    const people = dataGrid(page, 'People');
    await expect(people).toBeVisible();
    await expectNoAxeViolations(page);
    await snap(page, 'people-needs-you');

    await page.goto('/admin/users?view=all');
    await people.getByRole('link', { name: 'Geeta Kumari', exact: true }).click();
    await expect(page.getByRole('heading', { name: 'Geeta Kumari', level: 1 })).toBeVisible();
    await expectNoAxeViolations(page);
    // Her sign-in is this run's own: its address, and the days her phone last did something.
    const own = [
      page.getByText(/^Network address /),
      page
        .getByRole('region', { name: 'Phones with the field app' })
        .getByText(/\d{2}-\d{2}-\d{4}/),
    ];
    await snap(page, 'person', { mask: own });
    await page.getByRole('link', { name: 'Change roles' }).click();
    await hydrated(page.getByLabel(SNAPSHOT_COMPANY.name, { exact: true }));
    await expectNoAxeViolations(page);
    await snap(page, 'person-roles');

    // Somebody who needs nothing has no band.
    await page.goto('/admin/users?view=working');
    await people.getByRole('link', { name: 'Snapshot Team Lead', exact: true }).click();
    await expect(page.getByRole('heading', { name: 'Snapshot Team Lead', level: 1 })).toBeVisible();
    await expect(page.getByText(/needs a team at/)).toHaveCount(0);
    await snap(page, 'person-fine', { mask: own });

    // An invitation with no role says so on the box, and nothing is sent.
    await page.goto('/admin/users?invite=1');
    await (await hydrated(page.getByLabel('Full name'))).fill('Someone New');
    await page.getByRole('button', { name: 'Send invitation' }).click();
    await expect(page.getByText('Give this person a role in at least one company.')).toBeVisible();
    await expectNoAxeViolations(page);
    await snap(page, 'invite-error');
  });
});
