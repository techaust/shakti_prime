import type { Locator, Page } from '@playwright/test';
import {
  accountButton,
  dataGrid,
  expect,
  expectNoAxeViolations,
  hydrated,
  signedInAs,
  test,
} from './support/fixtures';

// The menus beside and inside the grids load their code on first use (`DeferredMenu` in
// packages/ui), so they stay out of the page's first load. These journeys hold what a person must
// not notice: the keyboard, the focus, and a download that fails.

const FAILED = 'This did not open. Check your connection, then try again or refresh the page.';

/** The app's own code from now on cannot be fetched, as on a lost connection; answers the undo. */
async function blockDownloads(page: Page): Promise<() => Promise<void>> {
  // The toast's own code comes once the page is idle: a person who presses a button has it.
  await page.waitForLoadState('networkidle');
  const code = '**/_next/static/**';
  await page.route(code, (route) => route.abort('internetdisconnected'));
  return () => page.unroute(code);
}

/** The app's own code from now on arrives only once the answer is called, as on a weak signal. */
async function holdDownloads(page: Page): Promise<() => Promise<void>> {
  await page.waitForLoadState('networkidle');
  let release: () => void = () => undefined;
  const released = new Promise<void>((resolve) => (release = resolve));
  const code = '**/_next/static/**';
  await page.route(code, async (route) => {
    await released;
    await route.continue();
  });
  return async () => {
    const waiting = page.waitForLoadState('networkidle');
    release();
    await waiting;
  };
}

/** Presses `button` with the download blocked, then again once it works. */
async function failsThenOpens(page: Page, button: Locator): Promise<Locator> {
  await hydrated(button);
  const unblock = await blockDownloads(page);
  await button.click();
  await expect(page.getByText(FAILED)).toBeVisible();
  await expect(page.getByRole('menu')).toHaveCount(0);
  await expect(button).toBeEnabled();
  await expect(button).not.toHaveAttribute('aria-busy');
  await unblock();
  await button.click();
  const menu = page.getByRole('menu');
  await expect(menu).toBeVisible();
  return menu;
}

test.describe('the menus of a grid', () => {
  test.use(signedInAs('executive'));

  test('Columns opens from the keyboard on its first item and gives the focus back', async ({
    page,
  }) => {
    await page.goto('/catalogue');
    await expect(dataGrid(page, 'Items in the catalogue')).toBeVisible();
    const columns = await hydrated(page.getByRole('button', { name: 'Columns' }));
    await expect(columns).toHaveAttribute('aria-haspopup', 'menu');
    await expect(columns).toHaveAttribute('aria-expanded', 'false');
    await columns.focus();
    await page.keyboard.press('Enter');
    const menu = page.getByRole('menu', { name: 'Columns' });
    await expect(menu).toBeVisible();
    // The name column is never hidden, so its item is off and the focus starts after it.
    await expect(menu.getByRole('menuitemcheckbox', { disabled: false }).first()).toBeFocused();
    await expectNoAxeViolations(page, { include: '[role="menu"]' });
    await page.keyboard.press('Escape');
    await expect(menu).toBeHidden();
    await expect(page.getByRole('button', { name: 'Columns' })).toBeFocused();
  });

  test('Columns says so when its menu cannot be fetched, and opens on the next press', async ({
    page,
  }) => {
    await page.goto('/catalogue');
    const menu = await failsThenOpens(page, page.getByRole('button', { name: 'Columns' }));
    await expect(menu.getByRole('menuitemradio', { name: 'Comfortable' })).toBeVisible();
  });

  test('Views says so when its menu cannot be fetched, and opens on the next press', async ({
    page,
  }) => {
    await page.goto('/catalogue');
    const menu = await failsThenOpens(page, page.getByRole('button', { name: 'Views' }));
    await expect(menu.getByRole('menuitem', { name: 'Save as a new view' })).toBeVisible();
    await expectNoAxeViolations(page, { include: '[role="menu"]' });
  });

  test('a Views dialog says so when it cannot be fetched, then opens and gives the focus back', async ({
    page,
  }) => {
    await page.goto('/catalogue');
    const views = await hydrated(page.getByRole('button', { name: 'Views' }));
    // Reaching the button fetches the menu, so only the dialogs' code is still to come.
    await views.focus();
    const unblock = await blockDownloads(page);
    const save = page.getByRole('menuitem', { name: 'Save as a new view' });
    await views.click();
    await save.click();
    await expect(page.getByText(FAILED)).toBeVisible();
    await expect(page.getByRole('dialog')).toHaveCount(0);
    await unblock();
    await views.click();
    await save.click();
    const dialog = page.getByRole('dialog', { name: 'Save this view' });
    await expect(dialog).toBeVisible();
    await expect(dialog.getByLabel('View name')).toBeVisible();
    await page.keyboard.press('Escape');
    await expect(dialog).toBeHidden();
    await expect(views).toBeFocused();
  });

  test("a row's Actions says so when its menu cannot be fetched, and opens on the next press", async ({
    page,
  }) => {
    await page.goto('/admin/teams');
    const actions = page.getByRole('button', { name: /^More actions for / }).first();
    const menu = await failsThenOpens(page, actions);
    await menu.getByRole('menuitem', { name: 'Rename' }).click();
    const dialog = page.getByRole('dialog');
    await expect(dialog).toBeVisible();
    await page.keyboard.press('Escape');
    await expect(dialog).toBeHidden();
    await expect(actions).toBeFocused();
  });

  test('a menu on its way shows on its button, and opens once for several presses', async ({
    page,
  }) => {
    await page.goto('/catalogue');
    const views = await hydrated(page.getByRole('button', { name: 'Views' }));
    const asked: string[] = [];
    page.on('request', (request) => {
      if (request.method() === 'POST') asked.push(request.url());
    });
    const arrive = await holdDownloads(page);
    asked.length = 0;
    await views.click();
    await expect(views).toHaveAttribute('aria-busy', 'true');
    await expect(views).toBeFocused();
    await expectNoAxeViolations(page);
    // Each press on a waiting button is the same press again.
    await views.click({ force: true });
    await page.keyboard.press('Enter');
    await arrive();
    await expect(page.getByRole('menuitem', { name: 'Save as a new view' })).toBeVisible();
    await expect(views).not.toHaveAttribute('aria-busy');
    // The saved views were read once.
    await page.waitForLoadState('networkidle');
    expect(asked).toHaveLength(1);
  });

  test('presses without a connection say so once', async ({ page }) => {
    await page.goto('/catalogue');
    const columns = await hydrated(page.getByRole('button', { name: 'Columns' }));
    await page.waitForLoadState('networkidle');
    let fail: () => void = () => undefined;
    const failing = new Promise<void>((resolve) => (fail = resolve));
    await page.route('**/_next/static/**', async (route) => {
      await failing;
      await route.abort('internetdisconnected');
    });
    await columns.click();
    await columns.click({ force: true });
    await columns.click({ force: true });
    fail();
    await expect(page.getByText(FAILED)).toBeVisible();
    await expect(columns).not.toHaveAttribute('aria-busy');
    await expect(page.getByText(FAILED)).toHaveCount(1);
  });

  test('a menu that arrives after the person went elsewhere stays shut', async ({ page }) => {
    await page.goto('/catalogue');
    const columns = await hydrated(page.getByRole('button', { name: 'Columns' }));
    const search = await hydrated(page.getByRole('searchbox').first());
    const arrive = await holdDownloads(page);
    await columns.click();
    await expect(columns).toHaveAttribute('aria-busy', 'true');
    await search.click();
    await page.keyboard.type('abc');
    await arrive();
    await expect(columns).not.toHaveAttribute('aria-busy');
    await page.keyboard.type('def');
    await expect(search).toHaveValue('abcdef');
    await expect(search).toBeFocused();
    await expect(page.getByRole('menu')).toHaveCount(0);
    // It is there for the next press.
    await columns.click();
    await expect(page.getByRole('menu', { name: 'Columns' })).toBeVisible();
  });

  test('a Views dialog on its way shows on the button, and stays shut once the person has left', async ({
    page,
  }) => {
    await page.goto('/catalogue');
    const views = await hydrated(page.getByRole('button', { name: 'Views' }));
    const search = await hydrated(page.getByRole('searchbox').first());
    // Reaching the button fetches the menu, so only the dialogs' code is still to come.
    await views.focus();
    const arrive = await holdDownloads(page);
    const save = page.getByRole('menuitem', { name: 'Save as a new view' });
    await views.click();
    await save.click();
    await expect(views).toHaveAttribute('aria-busy', 'true');
    await expect(views).toBeFocused();
    // The menu stays shut while the dialog it asked for is on its way.
    await views.click({ force: true });
    await expect(page.getByRole('menu')).toHaveCount(0);
    await search.click();
    await arrive();
    await expect(views).not.toHaveAttribute('aria-busy');
    await expect(search).toBeFocused();
    await expect(page.getByRole('dialog')).toHaveCount(0);
    await views.click();
    await save.click();
    await expect(page.getByRole('dialog', { name: 'Save this view' })).toBeVisible();
  });

  test('a Views dialog that arrives late opens for a person who waited', async ({ page }) => {
    await page.goto('/catalogue');
    const views = await hydrated(page.getByRole('button', { name: 'Views' }));
    await views.focus();
    const arrive = await holdDownloads(page);
    await views.press('Enter');
    const save = page.getByRole('menuitem', { name: 'Save as a new view' });
    await save.press('Enter');
    await expect(views).toBeFocused();
    await arrive();
    await expect(page.getByRole('dialog', { name: 'Save this view' })).toBeVisible();
  });

  test('a menu first opened by a key does not start on its first item for a mouse', async ({
    page,
    isMobile,
  }) => {
    test.skip(isMobile, 'a phone has no mouse');
    await page.goto('/catalogue');
    const columns = await hydrated(page.getByRole('button', { name: 'Columns' }));
    const menu = page.getByRole('menu', { name: 'Columns' });
    await columns.press('Enter');
    await expect(menu.getByRole('menuitemcheckbox', { disabled: false }).first()).toBeFocused();
    await page.keyboard.press('Escape');
    await expect(menu).toBeHidden();
    await columns.click();
    await expect(menu).toBeFocused();
    await page.keyboard.press('Escape');
    await expect(menu).toBeHidden();
    // By key again it does, as any menu.
    await columns.press('Enter');
    await expect(menu.getByRole('menuitemcheckbox', { disabled: false }).first()).toBeFocused();
  });
});

test.describe('the menus of the shell', () => {
  test.use(signedInAs('executive'));

  const MENUS = [
    {
      name: 'the company list',
      opener: (page: Page) => hydrated(page.getByRole('button', { name: /Choose a company$/ })),
      first: (page: Page) => page.getByRole('menuitemradio', { name: 'All companies' }),
      inSheet: false,
    },
    {
      name: "the person's menu",
      opener: accountButton,
      first: (page: Page) => page.getByRole('menuitemcheckbox', { name: /^Shakti Supreme/ }),
      inSheet: true,
    },
  ] as const;

  for (const { name, opener: find, first, inSheet } of MENUS) {
    test(`${name} stays shut when it arrives after the person went elsewhere`, async ({
      page,
      isMobile,
    }) => {
      await page.goto('/leads/new');
      if (isMobile && inSheet) {
        // On a phone the person's button is in the menu's sheet, and elsewhere is a line of it. The
        // sheet is opened by key: a pointer would rest where the button then is, and fetch early.
        await (
          await hydrated(page.getByRole('button', { name: 'Menu', exact: true }))
        ).press('Enter');
        const opener = await hydrated(page.getByRole('button', { name: /^Your account: / }));
        const area = page.getByRole('button', { name: 'Stock', exact: true });
        const arrive = await holdDownloads(page);
        await opener.click();
        await expect(opener).toHaveAttribute('aria-busy', 'true');
        await area.click();
        await arrive();
        await expect(opener).not.toHaveAttribute('aria-busy');
        await expect(page.getByRole('link', { name: 'Dispatch' })).toBeVisible();
        await expect(page.getByRole('menu')).toHaveCount(0);
        await opener.click();
        await expect(first(page)).toBeVisible();
        return;
      }
      const opener = await find(page);
      const field = await hydrated(page.getByLabel('Customer name'));
      const arrive = await holdDownloads(page);
      await opener.click();
      await expect(opener).toHaveAttribute('aria-busy', 'true');
      await field.click();
      await page.keyboard.type('Half');
      await arrive();
      await expect(opener).not.toHaveAttribute('aria-busy');
      await page.keyboard.type(' a name');
      await expect(field).toHaveValue('Half a name');
      await expect(field).toBeFocused();
      await expect(page.getByRole('menu')).toHaveCount(0);
      // It is there for the next press.
      await opener.click();
      await expect(first(page)).toBeVisible();
    });

    test(`${name} opens from the keyboard on its first item and gives the focus back`, async ({
      page,
    }) => {
      await page.goto('/leads/new');
      const opener = await find(page);
      await opener.focus();
      await page.keyboard.press('Enter');
      await expect(first(page)).toBeFocused();
      await expectNoAxeViolations(page, { include: '[role="menu"]' });
      await page.keyboard.press('Escape');
      await expect(page.getByRole('menu')).toHaveCount(0);
      await expect(opener).toBeFocused();
    });
  }
});
