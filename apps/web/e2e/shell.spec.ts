import type { Locator, Page } from '@playwright/test';
import {
  dataGrid,
  expect,
  expectNoAxeViolations,
  hydrated,
  projectName,
  showCompany,
  signedInAs,
  test,
} from './support/fixtures';
import {
  QUOTE_JOURNEY_COMPANY,
  SNAPSHOT_COMPANY,
  SNAPSHOT_DEALER,
  SNAPSHOT_QUOTE_LEAD,
  SNAPSHOT_VENDORS,
  seededUsers,
} from './support/users';

// The shell's search box, a change of company and a part of the shell that fails
// (docs/08-design-system.md §5, §6). The records are the snapshot company's own dealer and order.

/** A customer of a tele-caller in the Sales Team Lead's team of company 1 (seed.ts). */
const teammateCustomer = () => `Leaver customer team ${projectName()} 1`;

const isPhone = () => projectName() === 'phone';

/** Opens the search box and gives back its dialog. */
async function openPalette(page: Page) {
  await (await hydrated(page.getByRole('button', { name: /^Search or go to/ }).first())).click();
  const palette = page.getByRole('dialog', { name: 'Search or go to a page' });
  await expect(palette.getByRole('combobox')).toBeFocused();
  return palette;
}

/**
 * Fails every script the page asks for from now on, until the returned function is called. The
 * region the messages show in arrives once the page is idle, and is waited for first.
 */
async function loseScripts(page: Page): Promise<() => Promise<void>> {
  await page.getByRole('region', { name: /^Notifications/ }).waitFor({ state: 'attached' });
  const scripts = '**/_next/static/chunks/**';
  await page.route(scripts, (route) => route.abort());
  return () => page.unroute(scripts);
}

/** Holds every server action of the page until the returned function is called. */
async function holdActions(page: Page): Promise<() => void> {
  let release: () => void = () => undefined;
  const held = new Promise<void>((resolve) => {
    release = resolve;
  });
  await page.route('**/*', async (route) => {
    if (route.request().method() === 'POST') await held;
    await route.fallback();
  });
  return () => {
    release();
  };
}

/**
 * The search box as the browser hands it to a screen reader (its accessibility tree): the item the
 * box says is chosen, and the item that is, by name.
 */
async function readBox(page: Page): Promise<{ says: string; chosen: string[] }> {
  const session = await page.context().newCDPSession(page);
  try {
    const { nodes } = await session.send('Accessibility.getFullAXTree');
    const names = new Map(nodes.map((n) => [n.backendDOMNodeId, String(n.name?.value)]));
    const property = (node: (typeof nodes)[number], name: string) =>
      node.properties?.find((p) => p.name === name)?.value;
    const box = nodes.find((n) => n.role?.value === 'combobox');
    const active = box && property(box, 'activedescendant')?.relatedNodes?.[0]?.backendDOMNodeId;
    return {
      says: active === undefined ? 'nothing' : (names.get(active) ?? 'an item that is gone'),
      chosen: nodes
        .filter((n) => n.role?.value === 'option' && property(n, 'selected')?.value === true)
        .map((n) => String(n.name?.value)),
    };
  } finally {
    await session.detach();
  }
}

test.describe('the search box, as an Executive', () => {
  test.use(signedInAs('executive'));

  test('Enter opens the customer typed for, on their own page', async ({ page }) => {
    await page.goto('/home');
    const palette = await openPalette(page);
    await palette.getByRole('combobox').fill(SNAPSHOT_DEALER.slice(0, 12));
    const best = palette.getByRole('option').first();
    await expect(best).toContainText(SNAPSHOT_DEALER);
    await expect(best).toHaveAttribute('aria-selected', 'true');
    await expectNoAxeViolations(page);
    await page.keyboard.press('Enter');
    await expect(page).toHaveURL(new RegExp(`/customers/${seededUsers().orders.snapshotDealerId}`));
    await expect(page.getByRole('heading', { name: SNAPSHOT_DEALER, level: 1 })).toBeVisible();
  });

  test('part of a mobile number finds the customer (UAT, Executive, step 12)', async ({ page }) => {
    await page.goto('/home');
    const palette = await openPalette(page);
    await palette.getByRole('combobox').fill(SNAPSHOT_QUOTE_LEAD.phone.slice(-5));
    const hit = palette.getByRole('option', { name: SNAPSHOT_QUOTE_LEAD.name });
    await expect(hit).toBeVisible({ timeout: 15_000 });
    await hit.click();
    await expect(page).toHaveURL(/\/customers\/[0-9a-f-]+\?company=3$/);
    await expect(
      page.getByRole('heading', { name: SNAPSHOT_QUOTE_LEAD.name, level: 1 }),
    ).toBeVisible();
  });

  test('a vendor found opens with their sheet', async ({ page }) => {
    await page.goto('/home');
    const palette = await openPalette(page);
    await palette.getByRole('combobox').fill(SNAPSHOT_VENDORS.solar);
    const hit = palette.getByRole('option', { name: SNAPSHOT_VENDORS.solar });
    await expect(hit).toBeVisible({ timeout: 15_000 });
    await hit.click();
    await expect(page).toHaveURL(/\/procurement\/vendors\?vendor=/);
    const sheet = page.getByRole('dialog', { name: SNAPSHOT_VENDORS.solar });
    await expect(sheet).toBeVisible();
    // Closed, and found again: the sheet opens again, and the list keeps what was typed in it.
    await sheet.getByRole('button', { name: 'Close' }).click();
    await expect(sheet).toHaveCount(0);
    await expect(page).toHaveURL(/\/procurement\/vendors$/);
    const list = page.getByRole('main').getByRole('searchbox');
    await list.fill(SNAPSHOT_VENDORS.search);
    for (const again of [1, 2]) {
      const box = await openPalette(page);
      await box.getByRole('combobox').fill(SNAPSHOT_VENDORS.solar);
      const found = box.getByRole('option', { name: SNAPSHOT_VENDORS.solar });
      await expect(found).toBeVisible({ timeout: 15_000 });
      await found.click();
      await expect(sheet, `time ${String(again)}`).toBeVisible();
      await page.keyboard.press('Escape');
      await expect(sheet).toHaveCount(0);
      await expect(list).toHaveValue(SNAPSHOT_VENDORS.search);
    }
  });

  test('offers no page for letters that only sit inside its name', async ({ page }) => {
    await page.goto('/home');
    const palette = await openPalette(page);
    await palette.getByRole('combobox').fill('suresh');
    await expect(palette.getByRole('status')).toHaveText(/match(es)? found$/, { timeout: 15_000 });
    await expect(palette.getByRole('option', { name: 'Incentive rules' })).toHaveCount(0);
    await expect(palette.getByRole('option', { name: 'Visit schedule' })).toHaveCount(0);
  });

  test('keeps the choice the arrow keys made when the records arrive', async ({ page }) => {
    await page.goto('/home');
    const palette = await openPalette(page);
    // The named pages show at once; the records come below them.
    await palette.getByRole('combobox').fill('stock');
    await page.keyboard.press('ArrowDown');
    const second = palette.getByRole('option').nth(1);
    await expect(second).toHaveAttribute('aria-selected', 'true');
    await expect(palette.getByRole('status')).toHaveText(/found$/, { timeout: 15_000 });
    await expect(second).toHaveAttribute('aria-selected', 'true');
  });

  test('tells a screen reader the item that Enter opens, at every press', async ({ page }) => {
    await page.goto('/home');
    const palette = await openPalette(page);
    // Where the two still differ a second after a press, every one of them named at the end.
    const wrong: string[] = [];
    const agrees = async (after: string) => {
      const until = Date.now() + 1_000;
      for (;;) {
        const { says, chosen } = await readBox(page);
        if (chosen.length === 1 && says === chosen[0]) return;
        if (Date.now() > until) {
          wrong.push(`${after}: it says ${says}, and ${chosen.join() || 'nothing'} is chosen`);
          return;
        }
      }
    };
    await agrees('opened');
    for (const text of ['stock', 'marudhar']) {
      await palette.getByRole('combobox').fill(text);
      await agrees(`${text}, before the records`);
      await expect(palette.getByRole('status')).toHaveText(/found$/, { timeout: 15_000 });
      await agrees(`${text}, with the records`);
      const heard = new Set<string>();
      for (const key of [
        'ArrowDown',
        'ArrowDown',
        'ArrowUp',
        'End',
        'ArrowDown',
        'ArrowUp',
        'Home',
        'ArrowDown',
      ]) {
        await page.keyboard.press(key);
        await agrees(`${text}, ${key}`);
        heard.add((await readBox(page)).says);
      }
      expect(heard.size).toBeGreaterThan(1);
    }
    expect(wrong).toEqual([]);
    const { says } = await readBox(page);
    const chosen = palette.getByRole('option', { selected: true });
    expect(says.replace(/\s+/g, '')).toBe((await chosen.innerText()).replace(/\s+/g, ''));
  });

  test('the choice stays in view while the arrow keys move it', async ({ page }) => {
    await page.goto('/home');
    const palette = await openPalette(page);
    await expect(palette.getByRole('option').first()).toBeVisible();
    for (let press = 0; press < 15; press += 1) {
      await page.keyboard.press('ArrowDown');
      await expect(palette.getByRole('option', { selected: true })).toBeInViewport({ ratio: 0.9 });
    }
  });

  for (const [hand, move] of [
    [
      'the mouse moves over the box',
      async (box: Locator) => {
        await box.hover({ position: { x: 20, y: 10 } });
        await box.hover({ position: { x: 60, y: 20 } });
      },
    ],
    ['an arrow key is pressed', (box: Locator) => box.press('ArrowDown')],
  ] as const) {
    test(`Enter opens the customer though ${hand} before they are found`, async ({ page }) => {
      await page.goto('/home');
      const palette = await openPalette(page);
      const answer = await holdActions(page);
      await palette.getByRole('combobox').fill(SNAPSHOT_DEALER.slice(0, 12));
      await expect(palette.getByRole('option')).toHaveCount(0);
      await move(palette.getByRole('combobox'));
      answer();
      const best = palette.getByRole('option').first();
      await expect(best).toContainText(SNAPSHOT_DEALER, { timeout: 15_000 });
      await expect(best).toHaveAttribute('aria-selected', 'true');
      await page.keyboard.press('Enter');
      await expect(page).toHaveURL(
        new RegExp(`/customers/${seededUsers().orders.snapshotDealerId}`),
      );
    });
  }

  test('on a phone a number is shown whole, however long the words beside it', async ({ page }) => {
    test.skip(!isPhone());
    await page.goto('/home');
    const palette = await openPalette(page);
    await palette.getByRole('combobox').fill('/PO/');
    const orders = palette.getByRole('option').filter({ hasText: 'Purchase order to' });
    await expect(orders.first()).toBeVisible({ timeout: 15_000 });
    /** How much of the name of an item, its first words, is cut off, in pixels. */
    const cut = (item: Element) => {
      const name = item.querySelector('span');
      return name === null ? NaN : name.scrollWidth - name.clientWidth;
    };
    for (const order of await orders.all()) expect(await order.evaluate(cut)).toBe(0);
    // The same with words as long as a village's name can make them.
    const order = orders.first();
    await order.evaluate((item) => {
      const words = item.querySelectorAll('span')[1];
      if (words) words.textContent = 'Purchase order to '.repeat(8);
    });
    expect(await order.evaluate(cut)).toBe(0);
    expect(await order.evaluate((item) => item.scrollWidth - item.clientWidth)).toBe(0);
  });

  test('a team member found opens on their own row', async ({ page }) => {
    await page.goto('/home');
    const palette = await openPalette(page);
    await palette.getByRole('combobox').fill('Neha Saini');
    await palette
      .getByRole('option', { name: /^Neha Saini.*Team member$/ })
      .first()
      .click();
    await expect(page).toHaveURL(/\/admin\/users\?person=/);
    const team = dataGrid(page, 'Team members');
    await expect(team).toContainText('Neha Saini');
    await expect(team).not.toContainText('Arvind Mehta');
    await expectNoAxeViolations(page);
    await page.getByRole('link', { name: 'Show everyone' }).click();
    await expect(dataGrid(page, 'Team members')).toContainText('Arvind Mehta');
  });

  test('says on the screen that a search failed, with the pages that match', async ({ page }) => {
    await page.goto('/home');
    const palette = await openPalette(page);
    // The search is a server action of the page; nothing else is asked for while the box is open.
    await page.route('**/home', (route) =>
      route.request().method() === 'POST' ? route.abort() : route.fallback(),
    );
    await palette.getByRole('combobox').fill('warehouse');
    const sentence = "We couldn't search just now. Please try again in a minute.";
    await expect(palette.getByRole('paragraph').filter({ hasText: sentence })).toBeVisible();
    await expect(palette.getByRole('option', { name: 'Hubs and bins' })).toBeVisible();
    await expectNoAxeViolations(page);
  });
});

test.describe('the search box, as a Sales Team Lead of two companies', () => {
  test.use(signedInAs('teamLead'));

  test('Enter opens a teammate’s customer with All companies chosen', async ({ page }) => {
    const customer = teammateCustomer();
    await page.goto('/home');
    await expect(
      page.getByRole('button', { name: 'Showing All companies. Choose a company' }),
    ).toBeVisible();
    const palette = await openPalette(page);
    await palette.getByRole('combobox').fill(customer);
    await expect(palette.getByRole('option').first()).toContainText(customer, {
      timeout: 15_000,
    });
    await page.keyboard.press('Enter');
    await expect(page).toHaveURL(/\/customers\/[0-9a-f-]+\?company=1$/);
    await expect(page.getByRole('heading', { name: customer, level: 1 })).toBeVisible();
  });
});

test.describe('the search box says what it finds', () => {
  test.describe('as HR Admin', () => {
    test.use(signedInAs('hrAdmin'));
    test('pages only, by name or by an everyday word', async ({ page }) => {
      await page.goto('/home');
      const palette = await openPalette(page);
      await expect(palette.getByPlaceholder('Type the name of a page')).toBeVisible();
      await palette.getByRole('combobox').fill('password');
      await expect(palette.getByRole('option').first()).toContainText('Change password');
      await page.keyboard.press('Enter');
      await expect(page).toHaveURL(/\/settings\/profile#change-password$/);
      const again = await openPalette(page);
      await again.getByRole('combobox').fill('zzzz');
      await expect(again.getByText('No page matches that. Try another word for it.')).toBeVisible();
    });
  });

  test.describe('as a Field Engineer', () => {
    test.use(signedInAs('fieldEngineer'));
    test('customers, numbers and pages', async ({ page }) => {
      await page.goto('/home');
      const palette = await openPalette(page);
      await expect(
        palette.getByPlaceholder('Type a name, village, phone number or page'),
      ).toBeVisible();
    });
  });
});

test.describe('changing company', () => {
  test.use(signedInAs('executive'));

  test('on a record of another company says whose it is, and offers the list or the way back', async ({
    page,
  }) => {
    const { snapshotOrderId, snapshotOrderNo } = seededUsers().orders;
    const address = `/orders/${String(SNAPSHOT_COMPANY.entityId)}/${snapshotOrderId}`;
    const title = `This order belongs to ${SNAPSHOT_COMPANY.name}`;
    await page.goto(address);
    await expect(page.getByRole('heading', { name: snapshotOrderNo, level: 1 })).toBeVisible();
    await showCompany(page, QUOTE_JOURNEY_COMPANY.name);
    await expect(page.getByRole('heading', { name: title, level: 1 })).toBeVisible();
    await expect(page.getByRole('main')).toHaveCount(1);
    // The page never says the link is wrong, and the change itself is no failure of the switcher.
    await expect(page.getByText("We couldn't find this screen")).toHaveCount(0);
    await expect(page.getByText(/ didn't open\./)).toHaveCount(0);
    await expectNoAxeViolations(page);

    await page.getByRole('button', { name: `Back to ${SNAPSHOT_COMPANY.name}` }).click();
    await expect(page.getByRole('heading', { name: snapshotOrderNo, level: 1 })).toBeVisible();
    await expect(page).toHaveURL(address);

    await showCompany(page, QUOTE_JOURNEY_COMPANY.name);
    await page.getByRole('link', { name: 'Go to Orders' }).click();
    await expect(page.getByRole('heading', { name: 'Orders', level: 1 })).toBeVisible();
    await expect(page.getByRole('main')).not.toContainText(snapshotOrderNo);
  });

  test('leaves the keyboard on the company list, on a list and on a record', async ({ page }) => {
    const switcher = (company: string) =>
      page.getByRole('button', { name: `Showing ${company}. Choose a company` });
    await page.goto('/leads/board');
    await showCompany(page, QUOTE_JOURNEY_COMPANY.name);
    await expect(switcher(QUOTE_JOURNEY_COMPANY.name)).toBeFocused();

    const { snapshotOrderId, snapshotOrderNo } = seededUsers().orders;
    await page.goto(`/orders/${String(SNAPSHOT_COMPANY.entityId)}/${snapshotOrderId}`);
    await page.getByRole('button', { name: `Back to ${SNAPSHOT_COMPANY.name}` }).press('Enter');
    await expect(page.getByRole('heading', { name: snapshotOrderNo, level: 1 })).toBeVisible();
    await expect(switcher(SNAPSHOT_COMPANY.name)).toBeFocused();

    await page.keyboard.press('Enter');
    await page.getByRole('menuitemradio', { name: 'All companies' }).press('Enter');
    await expect(switcher('All companies')).toBeFocused();
  });

  test('one region says that a page is looked for and then what was found', async ({ page }) => {
    const { snapshotDealerId } = seededUsers().orders;
    const title = `This customer belongs to ${SNAPSHOT_COMPANY.name}`;
    for (const [address, says] of [
      [`/customers/${snapshotDealerId}?company=1`, title],
      ['/customers/01990000-0000-7000-8000-00000000dead', "We couldn't find this screen"],
    ] as const) {
      const answer = await holdActions(page);
      await page.goto(address);
      const region = page.getByRole('main').getByRole('status');
      await expect(region).toHaveText('Looking for this page');
      const spoken = await region.elementHandle();
      answer();
      await expect(page.getByRole('heading', { name: says, level: 1 })).toBeVisible();
      expect(await spoken?.evaluate((el) => (el.isConnected ? el.textContent : 'gone'))).toContain(
        says,
      );
      await expectNoAxeViolations(page);
    }
  });

  test('keeps the business line of the leads board', async ({ page }) => {
    await page.goto('/leads/board?company=1&pipeline=solar_rooftop');
    await showCompany(page, QUOTE_JOURNEY_COMPANY.name);
    await expect(page).toHaveURL('/leads/board?pipeline=solar_rooftop');
  });

  test('an address of nothing shows the not-found page in the shell, with one main region', async ({
    page,
  }) => {
    await page.goto('/orders/1/01990000-0000-7000-8000-00000000dead');
    await expect(
      page.getByRole('heading', { name: "We couldn't find this screen", level: 1 }),
    ).toBeVisible();
    await expect(page.getByRole('main')).toHaveCount(1);
    await expect(page.getByRole('button', { name: /^Search or go to/ }).first()).toBeVisible();
    await expectNoAxeViolations(page);
  });
});

test.describe('a part of the shell that does not load', () => {
  test.use(signedInAs('executive'));

  /** Each part: what opens it, what it says when it fails, and what shows once it is here. */
  const PARTS = [
    {
      part: 'search',
      says: "Search didn't open.",
      open: (page: Page) => page.getByRole('button', { name: /^Search or go to/ }).first(),
      shows: (page: Page) => page.getByRole('dialog', { name: 'Search or go to a page' }),
      on: 'every width',
    },
    {
      part: 'the company list',
      says: "The company list didn't open.",
      open: (page: Page) => page.getByRole('button', { name: /Choose a company$/ }),
      shows: (page: Page) => page.getByRole('menuitemradio', { name: 'All companies' }),
      on: 'every width',
    },
    {
      part: 'notifications',
      says: "Notifications didn't open.",
      open: (page: Page) => page.getByRole('button', { name: /^Notifications/ }),
      shows: (page: Page) => page.getByRole('dialog', { name: 'Notifications' }),
      on: 'every width',
    },
    {
      part: 'the account menu',
      says: "Your account menu didn't open.",
      open: (page: Page) => page.getByRole('button', { name: 'Your account' }),
      shows: (page: Page) => page.getByRole('menuitem', { name: 'Your profile' }),
      on: 'every width',
    },
    {
      part: 'help',
      says: "Help didn't open.",
      open: (page: Page) => page.getByRole('button', { name: 'Help', exact: true }),
      shows: (page: Page) => page.getByRole('dialog'),
      on: 'desktop',
    },
    {
      part: 'the phone menu',
      says: "The menu didn't open.",
      open: (page: Page) => page.getByRole('button', { name: 'Open menu' }),
      shows: (page: Page) => page.getByRole('dialog', { name: 'Main menu' }),
      on: 'phone',
    },
  ] as const;

  for (const { part, says, open, shows, on } of PARTS) {
    test(`${part} says so and opens on another try, and a half-filled form stays`, async ({
      page,
    }) => {
      test.skip(on === 'desktop' ? isPhone() : on === 'phone' && !isPhone());
      await page.goto('/leads/new');
      const name = page.getByLabel('Customer name');
      await (await hydrated(name)).fill('Half a form');
      await hydrated(open(page));
      const found = await loseScripts(page);
      await open(page).click();
      const message = page.getByRole('listitem').filter({ hasText: says });
      await expect(message).toBeVisible();
      await expect(name).toHaveValue('Half a form');
      await expectNoAxeViolations(page);
      await found();
      await message.getByRole('button', { name: 'Try again' }).click();
      await expect(shows(page)).toBeVisible();
      await expect(message).toHaveCount(0);
      await page.keyboard.press('Escape');
      await expect(name).toHaveValue('Half a form');
    });
  }

  test('its message closes, and the next press tries again', async ({ page }) => {
    await page.goto('/leads/new');
    const search = page.getByRole('button', { name: /^Search or go to/ }).first();
    await hydrated(search);
    const found = await loseScripts(page);
    await search.click();
    const message = page.getByRole('listitem').filter({ hasText: "Search didn't open." });
    await message.getByRole('button', { name: 'Close' }).click();
    await expect(message).toHaveCount(0);
    await found();
    await search.click();
    await expect(page.getByRole('dialog', { name: 'Search or go to a page' })).toBeVisible();
  });
});

test.describe('the list of the settings', () => {
  const settings = (page: Page) =>
    page.getByRole('main').getByRole('region').getByRole('link').locator('span > span:first-child');

  for (const [role, names] of [
    ['hrAdmin', ['Shifts, leave and holidays', 'Offices', 'Incentive rules']],
    ['gm', ['Privacy cases', 'Activity log', 'Bring in a file', 'Assistants']],
    ['accounts', ['Prices and tax', 'Activity log']],
  ] as const) {
    test.describe(`as ${role}`, () => {
      test.use(signedInAs(role));

      test('holds what the role may open, and leads there', async ({ page }) => {
        await page.goto('/settings');
        await expect(page.getByRole('heading', { level: 1, name: 'Settings' })).toBeVisible();
        await expect(settings(page)).toHaveText([...names]);
        await expectNoAxeViolations(page);
        await (await hydrated(page.getByRole('main').getByRole('link').first())).click();
        await expect(page).not.toHaveURL(/\/settings$/);
        await expect(page.getByRole('heading', { level: 1 })).toBeVisible();
        await expect(page.getByRole('link', { name: 'Go to the home screen' })).toHaveCount(0);
      });
    });
  }

  test.describe('as an Executive', () => {
    test.use(signedInAs('executive'));

    test('names every group, and stays inside a small phone', async ({ page }) => {
      await page.goto('/settings');
      await expect(page.getByRole('main').getByRole('heading', { level: 2 })).toHaveText([
        'Company',
        'Sales',
        'Projects',
        'People',
        'Safety',
        'Connections',
      ]);
      await expect(settings(page)).toHaveCount(21);
      await expectNoAxeViolations(page);
      if (!isPhone()) return;
      // The page itself, not the top bar above it, which the shell's own journeys measure.
      await page.setViewportSize({ width: 320, height: 640 });
      const main = await page
        .getByRole('main')
        .evaluate((el) => ({ wide: el.scrollWidth, room: el.clientWidth }));
      expect(main.wide).toBeLessThanOrEqual(main.room);
    });
  });

  test.describe('as a tele-caller', () => {
    test.use(signedInAs('teleCaller'));

    test('is not there for a role with no setting', async ({ page }) => {
      await page.goto('/settings');
      await expect(page.getByRole('link', { name: 'Go to the home screen' })).toBeVisible();
      await expect(page).not.toHaveTitle(/Settings/);
    });
  });
});
