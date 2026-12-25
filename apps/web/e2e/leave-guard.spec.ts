import type { Page } from '@playwright/test';
import { browserHistory } from './support/browser-history';
import {
  expect,
  expectNoAxeViolations,
  hydrated,
  openPhoneMenu,
  signedInAs,
  test,
} from './support/fixtures';

// Leaving a page with changes nobody has saved (docs/runs/phase7/fu-settings-safety.md, the review
// of 23-12-2026): every way out inside the app asks, however often Back is pressed, with no signal
// and in a browser without the Navigation API; Leave goes where the person was going; and a page
// with nothing unsaved is left in one press. Nobody saves here, so the role and the outcomes stay
// as the seed left them.

const ROLE = '/admin/roles/store_manager';
/** Long enough for a Back to land and be put right, with nothing asked of the page meanwhile. */
const LANDED = 700;

/** The question before unsaved changes are left. */
function question(page: Page) {
  return page.getByRole('dialog', { name: 'Leave without saving?' });
}

const onPhone = () => test.info().project.name === 'phone';

/**
 * Goes from one setting to another inside the app: by the list beside it on a screen wide enough
 * for one, or on a phone by the way back to all of them, where each name has its line of
 * explanation after it.
 */
async function goToSetting(page: Page, name: string) {
  if (!onPhone()) await page.setViewportSize({ width: 1536, height: 800 });
  const main = page.getByRole('main');
  if (onPhone()) {
    await (await hydrated(main.getByRole('link', { name: 'Settings', exact: true }))).click();
    await expect(page.getByRole('heading', { name: 'Settings', level: 1 })).toBeVisible();
  }
  const setting = onPhone()
    ? main.getByRole('link', { name: `${name} ` })
    : main.getByRole('navigation', { name: 'Settings' }).getByRole('link', { name, exact: true });
  await (await hydrated(setting)).click();
}

/** The page a person came to Roles from: People, or on a phone all the settings. */
function beforeRoles(page: Page) {
  const name = onPhone() ? 'Settings' : 'People';
  return page.getByRole('heading', { name, level: 1 });
}

/** The way back over a role's name; on a wide screen the list of the settings has a Roles too. */
function backToRoles(page: Page) {
  return page.locator('[data-form-page]').getByRole('link', { name: 'Roles', exact: true });
}

/** Opens a role from the Roles page, reached from People, all inside the app. */
async function openRole(page: Page) {
  await page.goto('/admin/users');
  await goToSetting(page, 'Roles');
  await page.getByRole('link', { name: 'Store Manager', exact: true }).click();
  return hydrated(page.getByLabel('See leads'));
}

/** Changes what the role may do with leads, by the keyboard, and answers the new choice. */
async function change(page: Page): Promise<string> {
  const leads = page.getByLabel('See leads');
  const before = await leads.inputValue();
  await leads.focus();
  await page.keyboard.press(before === 'none' ? 'ArrowDown' : 'Home');
  await expect(leads).not.toHaveValue(before);
  await expect(page.getByRole('button', { name: 'Undo changes' })).toBeEnabled();
  return leads.inputValue();
}

test.describe("leaving a role's changes, for the Executive", () => {
  test.use(signedInAs('executive'));

  test('Back pressed again and again asks, and Leave goes to the page before', async ({ page }) => {
    const leads = await openRole(page);
    const history = await browserHistory(page);
    const before = await history.pages();
    const chosen = await change(page);
    // Nothing is asked of the page between the presses, since that would count as one.
    for (let press = 0; press < 3; press += 1) {
      await history.back();
      await page.waitForTimeout(LANDED);
    }
    await expect(question(page)).toBeVisible();
    await expect(leads).toHaveValue(chosen);
    expect(new URL(page.url()).pathname).toBe(ROLE);
    // The guard adds no page of its own, so Leave and the next Back each go one page back.
    expect(await history.pages()).toEqual(before);
    await question(page).getByRole('button', { name: 'Leave' }).click();
    await expect(page.getByRole('heading', { name: 'Roles', level: 1 })).toBeVisible();
    await expect(question(page)).toHaveCount(0);
    expect(await history.pages()).toEqual({ ...before, at: before.at - 1 });
    await history.back();
    await expect(beforeRoles(page)).toBeVisible();
  });

  test('Back after Escape asks again', async ({ page }) => {
    const leads = await openRole(page);
    const history = await browserHistory(page);
    const chosen = await change(page);
    await history.back();
    await page.waitForTimeout(LANDED);
    // Escape puts the question away, and Chrome does not count it as a press on the page.
    await page.keyboard.press('Escape');
    await page.waitForTimeout(LANDED);
    await history.back();
    await page.waitForTimeout(LANDED);
    await expect(question(page)).toBeVisible();
    await expect(leads).toHaveValue(chosen);
    await question(page).getByRole('button', { name: 'Keep editing' }).click();
    await expect(question(page)).toHaveCount(0);
    await expect(leads).toHaveValue(chosen);
    await expect(leads).toBeFocused();
    expect(new URL(page.url()).pathname).toBe(ROLE);
  });

  test('two quick Backs, and Back by two pages at once, ask', async ({ page }) => {
    const leads = await openRole(page);
    const history = await browserHistory(page);
    const before = await history.pages();
    const chosen = await change(page);
    await history.back();
    await history.back();
    await page.waitForTimeout(LANDED);
    await expect(question(page)).toBeVisible();
    await expect(leads).toHaveValue(chosen);
    await expect.poll(() => history.pages()).toEqual(before);
    await question(page).getByRole('button', { name: 'Keep editing' }).click();
    await history.back(2);
    await page.waitForTimeout(LANDED);
    await expect(question(page)).toBeVisible();
    await expect(leads).toHaveValue(chosen);
    // Leave goes both pages back, as the person asked.
    await question(page).getByRole('button', { name: 'Leave' }).click();
    await expect(beforeRoles(page)).toBeVisible();
  });

  test('a role put back as it was is left in one press, and so is one read again', async ({
    page,
  }) => {
    await openRole(page);
    const history = await browserHistory(page);
    const before = await history.pages();
    await change(page);
    await history.back();
    await question(page).getByRole('button', { name: 'Keep editing' }).click();
    await page.getByRole('button', { name: 'Undo changes' }).click();
    await expect.poll(() => history.pages()).toEqual(before);

    // A reload the person allows gives the changes up, and the first Back after it leaves.
    const leads = page.getByLabel('See leads');
    const saved = await leads.inputValue();
    await change(page);
    let asked = 0;
    page.on('dialog', (dialog) => {
      asked += 1;
      void dialog.accept();
    });
    await page.reload();
    expect(asked).toBe(1);
    await expect(await hydrated(leads)).toHaveValue(saved);
    expect(await history.pages()).toEqual(before);
    await history.back();
    await expect(page.getByRole('heading', { name: 'Roles', level: 1 })).toBeVisible();
    await expect(question(page)).toHaveCount(0);
    expect(asked).toBe(1);
  });

  test('Back asks in a browser without the Navigation API', async ({ page }) => {
    await page.addInitScript(() => {
      Object.defineProperty(window, 'navigation', { value: undefined, configurable: true });
    });
    const leads = await openRole(page);
    const history = await browserHistory(page);
    const chosen = await change(page);
    await history.back();
    await page.waitForTimeout(LANDED);
    await history.back();
    await page.waitForTimeout(LANDED);
    await expect(question(page)).toBeVisible();
    await expect(leads).toHaveValue(chosen);
    expect(new URL(page.url()).pathname).toBe(ROLE);
    await question(page).getByRole('button', { name: 'Leave' }).click();
    await expect(page.getByRole('heading', { name: 'Roles', level: 1 })).toBeVisible();
  });

  test('with no signal the changes are kept and the question still comes', async ({
    page,
    context,
  }) => {
    const leads = await openRole(page);
    // The question's own code came with the page, before anything was changed or asked.
    await page.waitForLoadState('networkidle');
    await context.setOffline(true);
    const chosen = await change(page);
    await backToRoles(page).click();
    await expect(question(page)).toBeVisible();
    await question(page).getByRole('button', { name: 'Keep editing' }).click();
    await expect(leads).toHaveValue(chosen);
    // Leave cannot go anywhere either: the page stays, still guarded, and says why.
    await page.getByRole('link', { name: 'All roles' }).click();
    await question(page).getByRole('button', { name: 'Leave' }).click();
    await expect(page.getByText('You have no signal.')).toBeVisible();
    await expect(leads).toHaveValue(chosen);
    await context.setOffline(false);
    await backToRoles(page).click();
    await question(page).getByRole('button', { name: 'Leave' }).click();
    await expect(page.getByRole('heading', { name: 'Roles', level: 1 })).toBeVisible();
  });

  test('a question whose code did not arrive holds the page and comes at the next press', async ({
    page,
  }) => {
    await page.goto('/admin/roles');
    const role = await hydrated(page.getByRole('link', { name: 'Store Manager', exact: true }));
    await page.waitForLoadState('networkidle');
    let lost = true;
    let stopped = 0;
    await page.route('**/_next/static/chunks/*.js', async (route) => {
      const answer = await route.fetch();
      // The question's words are read from the catalogue under this name, by its code alone.
      if (lost && (await answer.text()).includes('("unsaved")')) {
        stopped += 1;
        return route.abort('connectionfailed');
      }
      return route.fulfill({ response: answer });
    });
    await role.click();
    const leads = await hydrated(page.getByLabel('See leads'));
    const chosen = await change(page);
    // The browser code of Next.js tries a piece twice before it gives up, and the page may have asked
    // for it once more by now.
    await expect.poll(() => stopped).toBeGreaterThanOrEqual(2);
    await page.waitForLoadState('networkidle');
    const before = stopped;
    await backToRoles(page).click();
    // The press asked for it again, and both tries were stopped again.
    await expect.poll(() => stopped).toBeGreaterThanOrEqual(before + 2);
    await expect(question(page)).toHaveCount(0);
    await expect(leads).toHaveValue(chosen);
    expect(new URL(page.url()).pathname).toBe(ROLE);
    lost = false;
    await backToRoles(page).click();
    await expect(question(page)).toBeVisible();
    await expect(leads).toHaveValue(chosen);
  });

  test("a link in the phone's menu asks and closes the menu", async ({ page }) => {
    test.skip(test.info().project.name !== 'phone', 'the menu is a sheet on a phone only');
    const leads = await openRole(page);
    const chosen = await change(page);
    const menu = await openPhoneMenu(page);
    await menu.getByRole('link', { name: 'Home', exact: true }).click();
    await expect(question(page)).toBeVisible();
    await expect(menu).toHaveCount(0);
    await expectNoAxeViolations(page);
    await question(page).getByRole('button', { name: 'Keep editing' }).click();
    await expect(page.getByRole('dialog')).toHaveCount(0);
    await expect(leads).toHaveValue(chosen);
    // The link went with the menu, so the keyboard's place is at the start of the page's content.
    await expect(page.locator('body')).not.toBeFocused();
    await openPhoneMenu(page);
    await menu.getByRole('link', { name: 'Home', exact: true }).click();
    await question(page).getByRole('button', { name: 'Leave' }).click();
    await expect(page).toHaveURL(/\/home$/);
  });
});

test.describe('leaving call results and scores not saved, for the Executive', () => {
  test.use(signedInAs('executive'));

  for (const { part, open } of [
    { part: 'Call results', open: 'Change call results' },
    { part: 'Lead score', open: /^(Change|Set) the score$/ },
  ]) {
    test(`${part}: a link, Back or a reload asks before they are lost`, async ({ page }) => {
      await page.goto('/admin/users');
      await goToSetting(page, 'Call results and scores');
      await (await hydrated(page.getByRole('link', { name: open }))).click();
      await expect(page.getByRole('heading', { name: part, level: 1 })).toBeVisible();
      const results = part === 'Call results';
      const box = page.getByLabel(results ? 'Call result' : 'Points', { exact: true }).last();
      if (!results) {
        await (await hydrated(page.getByRole('button', { name: 'Add a line' }))).click();
      }
      const typed = results ? 'Spoke to the family' : '7';
      await (await hydrated(box)).fill(typed);
      const history = await browserHistory(page);

      await history.back();
      await page.waitForTimeout(LANDED);
      await history.back();
      await page.waitForTimeout(LANDED);
      await expect(question(page)).toBeVisible();
      await question(page).getByRole('button', { name: 'Keep editing' }).click();
      await expect(box).toHaveValue(typed);

      let asked = 0;
      page.on('dialog', (dialog) => {
        asked += 1;
        void dialog.dismiss();
      });
      await page.evaluate(() => {
        window.location.reload();
      });
      await expect.poll(() => asked).toBe(1);
      await expect(box).toHaveValue(typed);

      // Leave gives them up and saves nothing.
      const saves: string[] = [];
      page.on('request', (request) => {
        if (request.headers()['next-action'] !== undefined) saves.push(request.url());
      });
      const next = onPhone() ? 'Call results and scores' : 'Roles';
      await page.getByRole('main').getByRole('link', { name: next, exact: true }).click();
      await expect(question(page)).toHaveCount(1);
      await question(page).getByRole('button', { name: 'Leave' }).click();
      await expect(page.getByRole('heading', { name: next, level: 1 })).toBeVisible();
      expect(saves).toEqual([]);
      expect(asked).toBe(1);
    });
  }
});
