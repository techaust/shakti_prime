import type { Locator, Page, Route } from '@playwright/test';
import {
  accountButton,
  dataGrid,
  expect,
  expectNoAxeViolations,
  hydrated,
  openPhoneMenu,
  projectName,
  showCompany,
  signedInAs,
  snap,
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

// The shell's menu, bars and header, its search box, a change of company, a part that fails and the
// list of the settings
// (docs/08-design-system.md §5, §6). The records are the snapshot company's own dealer and order.

/** A customer of a tele-caller in the Sales Team Lead's team of company 1 (seed.ts). */
const teammateCustomer = () => `Leaver customer team ${projectName()} 1`;

const isPhone = () => projectName() === 'phone';

/**
 * The screen the menu's own pictures are taken on, taller than the Executive's menu with a section
 * open: the menu is as tall as the screen, and the page behind it as long as its rows.
 */
const MENU_SCREEN = 1200;

/** Opens the search box and gives back its dialog. */
async function openPalette(page: Page) {
  await (await hydrated(page.getByRole('button', { name: /^Find a / }).first())).click();
  const palette = page.getByRole('dialog', { name: 'Search', exact: true });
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

  test('a vendor found opens with its page', async ({ page }) => {
    await page.goto('/home');
    const palette = await openPalette(page);
    await palette.getByRole('combobox').fill(SNAPSHOT_VENDORS.solar);
    const hit = palette.getByRole('option', { name: SNAPSHOT_VENDORS.solar });
    await expect(hit).toBeVisible({ timeout: 15_000 });
    await hit.click();
    await expect(page).toHaveURL(/\/procurement\/vendors\/[0-9a-f-]{36}$/);
    await expect(
      page.getByRole('heading', { name: SNAPSHOT_VENDORS.solar, level: 1 }),
    ).toBeVisible();
    const vendor = new URL(page.url()).pathname;
    // The address a vendor had before it had a page of its own still leads to it.
    await page.goto(`/procurement/vendors?vendor=${vendor.split('/').at(-1) ?? ''}`);
    await expect(page).toHaveURL(new RegExp(`${vendor}$`));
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
    // "Open" at the end of its line is for the eye alone.
    const words = await chosen.evaluate((item) =>
      [...item.children]
        .map((part) => (part.ariaHidden === 'true' ? '' : part.textContent))
        .join(''),
    );
    expect(says.replace(/\s+/g, '')).toBe(words.replace(/\s+/g, ''));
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
      const words = [...item.querySelectorAll('span')].find(
        (s) => s.textContent.startsWith('Purchase order to') && s.children.length === 0,
      );
      if (words) words.textContent = 'Purchase order to '.repeat(8);
    });
    expect(await order.evaluate(cut)).toBe(0);
    expect(await order.evaluate((item) => item.scrollWidth - item.clientWidth)).toBe(0);
  });

  test('a team member found opens on their own page', async ({ page }) => {
    await page.goto('/home');
    const palette = await openPalette(page);
    await palette.getByRole('combobox').fill('Neha Saini');
    await palette
      .getByRole('option', { name: /^Neha Saini.*Team member$/ })
      .first()
      .click();
    await expect(page).toHaveURL(/\/admin\/users\/[0-9a-f-]{36}$/);
    await expect(page.getByRole('heading', { name: 'Neha Saini', level: 1 })).toBeVisible();
    await expectNoAxeViolations(page);
    // A link kept from before a person had a page leads to the same one.
    const id = new URL(page.url()).pathname.split('/').at(-1) ?? '';
    await page.goto(`/admin/users?person=${id}`);
    await expect(page.getByRole('heading', { name: 'Neha Saini', level: 1 })).toBeVisible();
    await page.goto('/admin/users?person=01990000-0000-7000-8000-0000000000ff');
    await expect(
      page.getByText(/^This person has no role in the company you are viewing/),
    ).toBeVisible();
    await page.getByRole('link', { name: /^All \d/ }).click();
    await (await hydrated(page.getByRole('searchbox', { name: 'Name or email' }))).fill('Arvind');
    await expect(dataGrid(page, 'People')).toContainText('Arvind Mehta');
  });

  test('says on the screen that a search failed, with the pages that match', async ({ page }) => {
    await page.goto('/home');
    const palette = await openPalette(page);
    // The search is a server action of the page; nothing else is asked for while the box is open.
    await page.route('**/home', (route) =>
      route.request().method() === 'POST' ? route.abort() : route.fallback(),
    );
    await palette.getByRole('combobox').fill('warehouse');
    await expect(palette.getByRole('alert')).toContainText(
      "We couldn't search for people and records",
    );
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
    test('screens by name or by an everyday word, and the staff', async ({ page }) => {
      await page.goto('/home');
      const palette = await openPalette(page);
      await expect(palette.getByPlaceholder('Name, number or screen')).toBeVisible();
      await palette.getByRole('combobox').fill('password');
      await expect(palette.getByRole('option').first()).toContainText('Password and devices');
      await page.keyboard.press('Enter');
      await expect(page).toHaveURL(/\/settings\/profile$/);
      const again = await openPalette(page);
      await again.getByRole('combobox').fill('zzzz');
      await expect(again.getByText('Nothing matches “zzzz”')).toBeVisible();
      await expect(again.getByText('Try part of the name or the number.')).toBeVisible();
      // HR writes no leads, so the box offers none.
      await expect(again.getByRole('button', { name: 'Add as a new lead' })).toHaveCount(0);
    });
  });

  test.describe('as a Field Engineer', () => {
    test.use(signedInAs('fieldEngineer'));
    test('customers, numbers and pages', async ({ page }) => {
      await page.goto('/home');
      const palette = await openPalette(page);
      await expect(palette.getByPlaceholder('Name, village, phone or number')).toBeVisible();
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
    await expect(page.getByRole('heading', { name: SNAPSHOT_DEALER, level: 1 })).toBeVisible();
    await showCompany(page, QUOTE_JOURNEY_COMPANY.name);
    await expect(page.getByRole('heading', { name: title, level: 1 })).toBeVisible();
    await expect(page.getByRole('main')).toHaveCount(1);
    // The page never says the link is wrong, and the change itself is no failure of the switcher.
    await expect(page.getByText("We couldn't find this screen")).toHaveCount(0);
    await expect(page.getByText(/ didn't open\./)).toHaveCount(0);
    await expectNoAxeViolations(page);

    await page.getByRole('button', { name: `Back to ${SNAPSHOT_COMPANY.name}` }).click();
    await expect(page.getByRole('heading', { name: SNAPSHOT_DEALER, level: 1 })).toBeVisible();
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

    const { snapshotOrderId } = seededUsers().orders;
    await page.goto(`/orders/${String(SNAPSHOT_COMPANY.entityId)}/${snapshotOrderId}`);
    await page.getByRole('button', { name: `Back to ${SNAPSHOT_COMPANY.name}` }).press('Enter');
    await expect(page.getByRole('heading', { name: SNAPSHOT_DEALER, level: 1 })).toBeVisible();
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
      ['/customers/01990000-0000-7000-8000-00000000dead', "We couldn't find this customer"],
    ] as const) {
      const answer = await holdActions(page);
      await page.goto(address);
      const region = page.getByRole('main').getByRole('status');
      await expect(region).toHaveText('Looking for this page');
      const spoken = await region.elementHandle();
      answer();
      await expect(page.getByRole('heading', { name: says, level: 1 })).toBeVisible();
      expect(await spoken.evaluate((el) => (el.isConnected ? el.textContent : 'gone'))).toContain(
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
      page.getByRole('heading', { name: "We couldn't find this order", level: 1 }),
    ).toBeVisible();
    await expect(page.getByRole('link', { name: 'Go to Orders' })).toHaveAttribute(
      'href',
      '/orders',
    );
    await expect(page.getByRole('main')).toHaveCount(1);
    await expect(page.getByRole('button', { name: /^Find a / }).first()).toBeVisible();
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
      open: (page: Page) => page.getByRole('button', { name: /^Find a / }).first(),
      shows: (page: Page) => page.getByRole('dialog', { name: 'Search', exact: true }),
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
      open: (page: Page) => page.getByRole('button', { name: /^Your account: / }),
      shows: (page: Page) => page.getByRole('menuitem', { name: 'Password and devices' }),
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
      open: (page: Page) => page.getByRole('button', { name: 'Menu', exact: true }),
      shows: (page: Page) => page.getByRole('dialog', { name: 'Menu' }),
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
      // On a phone the person's button is in the menu's sheet.
      const inSheet = isPhone() && part === 'the account menu';
      if (inSheet) await openPhoneMenu(page);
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
      if (inSheet) await page.keyboard.press('Escape');
      await expect(name).toHaveValue('Half a form');
    });
  }

  test('its message closes, and the next press tries again', async ({ page }) => {
    await page.goto('/leads/new');
    const search = page.getByRole('button', { name: /^Find a / }).first();
    await hydrated(search);
    const found = await loseScripts(page);
    await search.click();
    const message = page.getByRole('listitem').filter({ hasText: "Search didn't open." });
    await message.getByRole('button', { name: 'Close' }).click();
    await expect(message).toHaveCount(0);
    await found();
    await search.click();
    await expect(page.getByRole('dialog', { name: 'Search', exact: true })).toBeVisible();
  });
});

/** The menu at the side of a wide screen, or in a phone's sheet once it is open. */
const mainMenu = (page: Page) => page.getByRole('navigation', { name: 'Main menu' });

/** How far the page is wider than the screen, in pixels. */
const tooWide = (page: Page) =>
  page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth);

/** Text at twice its size, as a phone's own setting makes it: every size of the app is in `rem`. */
const doubleTheText = (page: Page) =>
  page.addStyleTag({ content: 'html { font-size: 200% !important; }' });

/** The controls of a bar that stand over one another, or are cut off by the screen's edge. */
const overlaps = (bar: Locator) =>
  bar.evaluate((el) => {
    const boxes = [...el.querySelectorAll('a, button')]
      .map((control) => ({
        name: control.getAttribute('aria-label') ?? control.textContent,
        box: control.getBoundingClientRect(),
      }))
      .filter(({ box }) => box.width > 0);
    const wrong = boxes.flatMap(({ name, box }, i) => {
      const next = boxes[i + 1];
      const over = next !== undefined && box.bottom > next.box.top && box.right > next.box.left + 1;
      const cut = box.left < -1 || box.right > document.documentElement.clientWidth + 1;
      return over || cut
        ? [`${name}${cut ? ' is cut off' : ` stands over ${next?.name ?? ''}`}`]
        : [];
    });
    return { count: boxes.length, wrong };
  });

test.describe('the menu of a role with areas, as an Executive', () => {
  test.use(signedInAs('executive'));

  test('is walked by keyboard, with one area open at a time', async ({ page }) => {
    test.skip(isPhone(), 'a phone has no side menu');
    await page.goto('/leads');
    const menu = mainMenu(page);
    const area = (name: string) => menu.getByRole('button', { name, exact: true });
    await expect(menu.getByRole('link')).toHaveText([
      'Home',
      'Orders',
      'Payments due',
      'Leads',
      'Reports',
      'Settings',
    ]);
    await expect(menu.getByRole('link', { name: 'Leads' })).toHaveAttribute('aria-current', 'page');
    // Leads is pinned, so no area is open.
    await expect(menu.getByRole('button', { expanded: true })).toHaveCount(0);
    await expect(menu.getByRole('button')).toHaveText([
      'Sales',
      'Stock',
      'Buying',
      'Projects',
      'Money',
      'People',
      'Knowledge',
    ]);

    await (await hydrated(area('Stock'))).focus();
    await page.keyboard.press('Enter');
    await expect(area('Stock')).toHaveAttribute('aria-expanded', 'true');
    await expectNoAxeViolations(page);
    await page.keyboard.press('Tab');
    await expect(menu.getByRole('link', { name: 'Stock', exact: true })).toBeFocused();
    await area('Buying').press('Space');
    await expect(menu.getByRole('button', { expanded: true })).toHaveText(['Buying']);
    await expect(menu.getByRole('link', { name: 'Dispatch' })).toHaveCount(0);
    await page.keyboard.press('Tab');
    await page.keyboard.press('Tab');
    await expect(menu.getByRole('link', { name: 'Vendors' })).toBeFocused();
    await page.keyboard.press('Enter');
    await expect(page.getByRole('heading', { name: 'Vendors', level: 1 })).toBeVisible();
    await expect(menu.getByRole('link', { name: 'Vendors' })).toHaveAttribute(
      'aria-current',
      'page',
    );
    await expect(menu.getByRole('link', { name: 'Purchase orders' })).not.toHaveAttribute(
      'aria-current',
    );
  });

  test('keeps its place, with the open page in sight on a low screen', async ({ page }) => {
    test.skip(isPhone(), 'a phone has no side menu');
    await page.setViewportSize({ width: 1280, height: 560 });
    await page.goto('/hr/salary-sheets');
    const menu = mainMenu(page);
    const open = menu.locator('[aria-current="page"]');
    await expect(open).toHaveText('Salary sheets');
    await expect(open).toBeInViewport({ ratio: 1 });
    await page.reload();
    await expect(open).toBeInViewport({ ratio: 1 });
    await expect(menu.getByRole('link', { name: 'Settings' })).toBeInViewport({ ratio: 1 });

    // Following a link moves nothing under the pointer.
    const staff = await hydrated(menu.getByRole('link', { name: 'Staff' }));
    const before = await staff.boundingBox();
    await staff.click();
    await expect(open).toHaveText('Staff');
    await expect(page.getByRole('heading', { level: 1 })).toBeVisible();
    expect(await staff.boundingBox()).toEqual(before);
  });

  test('folded to icons it names each one, and an area opens it there', async ({ page }) => {
    test.skip(isPhone(), 'a phone has no side menu');
    await page.goto('/orders');
    await (await hydrated(page.getByRole('button', { name: 'Collapse menu' }))).click();
    const menu = mainMenu(page);
    // The name is for the eye: the control says its own.
    const shown = (name: string) =>
      page.getByRole('complementary').locator('span.fixed').filter({ hasText: name });
    await menu.getByRole('link', { name: 'Payments due' }).hover();
    await expect(shown('Payments due')).toBeVisible();
    await page.keyboard.press('Tab');
    await menu.getByRole('link', { name: 'Leads' }).focus();
    await page.keyboard.press('Tab');
    await expect(menu.getByRole('button', { name: 'Sales' })).toBeFocused();
    await expect(shown('Sales')).toBeVisible();
    await page.keyboard.press('Escape');
    await expect(shown('Sales')).toHaveCount(0);
    await expectNoAxeViolations(page);

    // It stays folded on this device.
    await page.reload();
    await expect(page.getByRole('button', { name: 'Expand menu' })).toBeVisible();
    await (await hydrated(menu.getByRole('button', { name: 'Money' }))).click();
    await expect(page.getByRole('button', { name: 'Collapse menu' })).toBeVisible();
    await expect(menu.getByRole('link', { name: 'Job costs' })).toBeVisible();
    await expect(menu.getByRole('button', { expanded: true })).toHaveText(['Money']);
  });

  test('its picture', async ({ page }) => {
    await page.goto('/inventory/counts');
    const menu = isPhone() ? await openPhoneMenu(page) : mainMenu(page);
    await expect(menu.locator('[aria-current="page"]')).toHaveText('Stock counts');
    await expectNoAxeViolations(page);
    await snap(page, 'menu-executive', {
      element: menu,
      unmasked: true,
      screenHeight: MENU_SCREEN,
    });
  });
});

test.describe('the menu of a role with few screens, as a tele-caller', () => {
  test.use(signedInAs('teleCaller'));

  test('is one list, the daily screens first', async ({ page }) => {
    await page.goto('/customers');
    const menu = isPhone() ? await openPhoneMenu(page) : mainMenu(page);
    await expect(mainMenu(page).getByRole('link')).toHaveText([
      'Home',
      'Calling',
      'Leads',
      'Messages',
      'Customers',
      'Quotes',
      'Orders',
      'Prices and items',
      'Files',
    ]);
    await expect(mainMenu(page).getByRole('button')).toHaveCount(0);
    await expect(menu.getByText('All work')).toHaveCount(0);
    // A person of one company reads its name; there is nothing to choose.
    if (!isPhone()) {
      await expect(page.getByRole('banner').getByText('Shakti Supreme')).toBeVisible();
      await expect(page.getByRole('button', { name: /Choose a company$/ })).toHaveCount(0);
      await expect(page.getByRole('link', { name: 'Talk to Shakti' })).toHaveCount(0);
    }
    await expectNoAxeViolations(page);
    await snap(page, 'menu-tele-caller', {
      element: menu,
      unmasked: true,
      screenHeight: MENU_SCREEN,
    });
  });
});

test.describe("the bar at a phone's foot", () => {
  test.beforeEach(() => {
    test.skip(!isPhone(), 'a wider screen has the side menu');
  });

  test.describe('as an Executive', () => {
    test.use(signedInAs('executive'));

    test("leads to the day's screens and opens the whole menu", async ({ page }) => {
      await page.goto('/home');
      const bar = page.getByRole('navigation', { name: 'Main screens' });
      await expect(bar.locator('a, button')).toHaveText([
        'Home',
        'Orders',
        'Payments',
        'Leads',
        'Menu',
      ]);
      for (const place of await bar.locator('a, button').all()) {
        const box = await place.boundingBox();
        expect(box?.height).toBeGreaterThanOrEqual(44);
        expect(box?.width).toBeGreaterThanOrEqual(44);
      }
      await snap(page, 'phone-bar', { element: bar, unmasked: true });
      await (await hydrated(bar.getByRole('link', { name: 'Leads' }))).click();
      await expect(page.getByRole('heading', { name: 'Leads', level: 1 })).toBeVisible();
      await expect(bar.locator('[aria-current="page"]')).toHaveText('Leads');

      const sheet = await openPhoneMenu(page);
      await expectNoAxeViolations(page);
      await sheet.getByRole('button', { name: 'Stock' }).click();
      await sheet.getByRole('link', { name: 'Dispatch' }).click();
      await expect(page).toHaveURL(/\/inventory\/dispatch$/);
      await expect(sheet).toHaveCount(0);

      // Closed without a choice, the keyboard is back on the button that opened it.
      await openPhoneMenu(page);
      await expect(sheet.getByRole('link', { name: 'Talk to Shakti' })).toBeVisible();
      await page.keyboard.press('Escape');
      await expect(sheet).toHaveCount(0);
      await expect(bar.getByRole('button', { name: 'Menu' })).toBeFocused();
    });

    test('keeps every page inside the screen, and nothing over anything', async ({ page }) => {
      for (const path of ['/leads', '/settings', '/orders']) {
        await page.goto(path);
        await expect(page.getByRole('heading', { level: 1 })).toBeVisible();
        for (const width of [320, 360, 400]) {
          await page.setViewportSize({ width, height: 640 });
          // Counts as wide as they come, and a company with a long name.
          await page.evaluate(() => {
            for (const count of document.querySelectorAll('header [data-dynamic]')) {
              count.textContent = '99+';
            }
            const name = [...document.querySelectorAll('header span')].find(
              (span) => span.childElementCount === 0 && span.textContent === 'All companies',
            );
            if (name) name.textContent = 'Shakti Motor Pumps and Solar Works Private Limited';
          });
          const at = `${path} at ${String(width)}`;
          expect(await tooWide(page), at).toBeLessThanOrEqual(0);
          for (const role of ['banner', 'navigation'] as const) {
            const bar =
              role === 'banner'
                ? page.getByRole('banner')
                : page.getByRole('navigation', { name: 'Main screens' });
            expect((await overlaps(bar)).wrong, `${at}, ${role}`).toEqual([]);
          }
        }
      }
    });

    test('keeps its counts inside the window, with text at twice its size too', async ({
      page,
    }) => {
      await page.setViewportSize({ width: 320, height: 640 });
      for (const path of ['/home', '/orders', '/settings/profile']) {
        await page.goto(path);
        const counts = page.locator('header [data-count]');
        await expect(counts.last()).toBeVisible();
        for (const text of ['as it is', 'twice its size']) {
          if (text !== 'as it is') await doubleTheText(page);
          for (const waiting of ['7', '36', '99+']) {
            const past = await counts.evaluateAll((all, words) => {
              for (const count of all) count.textContent = words;
              return Math.max(
                ...all.map((el) => el.getBoundingClientRect().right - window.innerWidth),
              );
            }, waiting);
            expect(past, `${waiting} on ${path}, text ${text}`).toBeLessThanOrEqual(0);
          }
        }
      }
    });

    test('ends every page above it, and keeps the keyboard in sight', async ({ page }) => {
      await page.setViewportSize({ width: 360, height: 640 });
      await page.goto('/leads');
      await hydrated(page.getByRole('link', { name: 'New lead' }));
      const top = await page
        .locator('[data-action-bar]')
        .evaluate((bar) => bar.getBoundingClientRect().top);
      const names = dataGrid(page, 'Leads').getByRole('link');
      for (const link of (await names.all()).slice(0, 12)) {
        await link.focus();
        const box = await link.boundingBox();
        expect(box === null ? NaN : box.y + box.height).toBeLessThanOrEqual(top);
      }
      await page.evaluate(() => {
        window.scrollTo(0, document.documentElement.scrollHeight);
      });
      const end = await page.getByRole('main').evaluate((main) => {
        const last = [...main.querySelectorAll('a, button, li')]
          .filter((el) => el.closest('[data-action-bar]') === null)
          // What a closed explanation holds, such as a score's, has a place and is not drawn.
          .filter((el) => el.checkVisibility())
          .map((el) => el.getBoundingClientRect().bottom);
        return Math.max(...last);
      });
      expect(end).toBeLessThanOrEqual(top);
    });
  });

  // Every role has its own names there, and the longest stand side by side.
  for (const role of [
    'executive',
    'gm',
    'teamLead',
    'teleCaller',
    'converter',
    'storeManager',
    'inventoryManager',
    'projectManager',
    'fieldEngineer',
    'accounts',
    'hrAdmin',
  ] as const) {
    test.describe(`as ${role}, at 320 px`, () => {
      test.use(signedInAs(role));

      test('keeps its names whole and apart, with text at twice its size too', async ({ page }) => {
        await page.setViewportSize({ width: 320, height: 640 });
        await page.goto('/settings/profile');
        const bar = page.getByRole('navigation', { name: 'Main screens' });
        await expect(bar).toBeVisible();
        for (const text of ['as it is', 'twice its size']) {
          if (text !== 'as it is') await doubleTheText(page);
          await expect.poll(() => tooWide(page), text).toBeLessThanOrEqual(0);
          const { places, words } = await bar.evaluate((el) => {
            const all = [...el.querySelectorAll('a, button')];
            const side = (rect: DOMRect) => ({ left: rect.left, right: rect.right });
            return {
              places: all.map((place) => place.getBoundingClientRect().width),
              // The letters themselves, not the box they stand in.
              words: all.map((place) => {
                const range = document.createRange();
                range.selectNodeContents(place.querySelector('span:last-child') ?? place);
                return { name: place.textContent, ...side(range.getBoundingClientRect()) };
              }),
            };
          });
          const at = (i: number) => `${words[i]?.name ?? ''}, text ${text}`;
          places.forEach((width, i) => {
            expect(width, at(i)).toBeGreaterThanOrEqual(44);
          });
          words.forEach((word, i) => {
            const before = words[i - 1];
            // As far from the edges as half the space between two names.
            if (before === undefined) expect(word.left, at(i)).toBeGreaterThanOrEqual(4);
            else
              expect(
                word.left - before.right,
                `${before.name} and ${at(i)}`,
              ).toBeGreaterThanOrEqual(8);
          });
          expect(320 - (words.at(-1)?.right ?? 320), text).toBeGreaterThanOrEqual(4);
        }
      });
    });
  }

  test.describe('as a Field Engineer', () => {
    test.use(signedInAs('fieldEngineer'));

    test('has fewer places for a role with fewer', async ({ page }) => {
      await page.goto('/home');
      const bar = page.getByRole('navigation', { name: 'Main screens' });
      await expect(bar.locator('a, button')).toHaveText(['Home', 'Projects', 'Customers', 'Menu']);
    });
  });
});

test.describe('text at twice its size', () => {
  test.use(signedInAs('executive'));

  test('nothing overlaps, is cut or moves the page sideways', async ({ page }) => {
    for (const path of ['/leads', '/settings']) {
      await page.goto(path);
      await expect(page.getByRole('heading', { level: 1 })).toBeVisible();
      await doubleTheText(page);
      expect(await tooWide(page), path).toBeLessThanOrEqual(0);
      expect((await overlaps(page.getByRole('banner'))).wrong, path).toEqual([]);
    }
    const account = await accountButton(page);
    await account.click();
    const items = page.getByRole('menu');
    await expect(items.getByRole('menuitem', { name: 'Sign out' })).toBeAttached();
    // On a small screen the menu scrolls inside itself, and its last line is in reach.
    await page.keyboard.press('End');
    await expect(items.getByRole('menuitem', { name: 'Sign out' })).toBeInViewport({ ratio: 0.9 });
    const box = await items.boundingBox();
    const screen = page.viewportSize();
    expect(box?.x).toBeGreaterThanOrEqual(0);
    expect((box?.x ?? 0) + (box?.width ?? NaN)).toBeLessThanOrEqual(screen?.width ?? 0);
  });
});

test.describe("the person's menu", () => {
  // One person to a project, so that no other project turns the same switch at the same time.
  const PEOPLE = [
    { project: 'desktop-light', role: 'gm', several: false },
    { project: 'desktop-dark', role: 'teamLead', several: true },
    { project: 'phone', role: 'storeManager', several: false },
  ] as const;

  for (const { project, role, several } of PEOPLE) {
    test.describe(`as ${role}`, () => {
      test.use(signedInAs(role));

      test('turns new leads on and off, and keeps what was chosen', async ({ page }) => {
        test.skip(projectName() !== project, "this person is another project's own");
        await page.goto('/home');
        const account = await accountButton(page);
        await account.click();
        const line = page
          .getByRole('menuitemcheckbox', {
            name: several ? /^Shakti Motor Pumps/ : /^Taking new leads/,
          })
          .first();
        const says = (on: boolean) =>
          on ? 'On. New leads can come to you.' : 'Off. No new leads come to you.';
        await expect(line).toContainText(/(On|Off)\./);
        const first = (await line.getAttribute('aria-checked')) === 'true';
        await expectNoAxeViolations(page, { include: '[role="menu"]' });
        for (const on of [!first, first]) {
          const saved = page.waitForResponse((answer) => answer.request().method() === 'POST');
          await line.click();
          await expect(line).toHaveAttribute('aria-checked', String(on));
          await expect(line).toContainText(says(on));
          await saved;
          // Read afresh with the next opening.
          await page.keyboard.press('Escape');
          await expect(account).toBeFocused();
          await account.click();
          await expect(line).toContainText(says(on));
          await expect(line).toHaveAttribute('aria-checked', String(on));
        }
      });
    });
  }

  test.describe('as a tele-caller', () => {
    // Nobody whose switch the journey above turns, which may run at the same time.
    test.use(signedInAs('teleCaller'));

    test('says when it could not read or save, and changes nothing', async ({ page }) => {
      await page.goto('/home');
      const account = await accountButton(page);
      // The menu's own code first, so that only what it asks for is lost.
      await account.click();
      const line = page.getByRole('menuitemcheckbox', { name: /^Taking new leads/ });
      await expect(line).toContainText(/(On|Off)\./);
      const before = await line.getAttribute('aria-checked');
      const lose = (route: Route) =>
        route.request().method() === 'POST' ? route.abort() : route.fallback();
      await page.route('**/home', lose);
      await line.click();
      await expect(
        page.getByRole('listitem').filter({ hasText: 'The answer did not arrive' }),
      ).toBeVisible();
      await expect(line).toHaveAttribute('aria-checked', before ?? '');

      await page.keyboard.press('Escape');
      await account.click();
      await expect(line).toContainText("We couldn't check. Press to try again.");
      await page.unroute('**/home', lose);
      await line.click();
      await expect(line).toContainText(/(On|Off)\./);
      await expect(line).toHaveAttribute('aria-checked', before ?? '');
    });
  });

  test.describe('as a store manager', () => {
    test.use(signedInAs('storeManager'));

    test('leads to their own work, whose screens are tabs', async ({ page }) => {
      await page.goto('/home');
      await (await accountButton(page)).click();
      await page.getByRole('menuitem', { name: 'My work' }).click();
      await expect(page).toHaveURL(/\/my-work$/);
      const tabs = page.getByRole('navigation', { name: 'Pages of your own work' });
      await expect(tabs.locator('[aria-current="page"]')).toHaveCount(1);
      // No line of this role's menu holds them, so the person's button is marked.
      if (!isPhone()) {
        await expect(page.getByRole('button', { name: /^Your account: / })).toHaveAttribute(
          'aria-current',
          'true',
        );
      }
      await (await hydrated(tabs.getByRole('link', { name: 'Claims' }))).click();
      await expect(page).toHaveURL(/\/my-work\/claims$/);
      await expectNoAxeViolations(page);
    });
  });

  test.describe('as an Executive', () => {
    test.use(signedInAs('executive'));

    test('holds one line for each company, and only for the one in view', async ({ page }) => {
      await page.goto('/home');
      await (await accountButton(page)).click();
      const lines = page.getByRole('menuitemcheckbox', { name: /(On|Off)\. / });
      await expect(lines).toHaveCount(4);
      await expect(page.getByRole('menu')).toContainText('Executive, 4 companies');
      await expectNoAxeViolations(page, { include: '[role="menu"]' });
      await snap(page, 'person-menu', { element: page.getByRole('menu'), unmasked: true });
      await page.keyboard.press('Escape');
      if (isPhone()) await page.keyboard.press('Escape');
      await showCompany(page, QUOTE_JOURNEY_COMPANY.name);
      await (await accountButton(page)).click();
      await expect(lines).toHaveCount(1);
      await expect(page.getByRole('menu')).toContainText(QUOTE_JOURNEY_COMPANY.name);
    });
  });
});

test.describe('changes nobody has saved, as an Executive', () => {
  test.use(signedInAs('executive'));

  test('are asked about before the shell leaves the page, and stay when it does not', async ({
    page,
  }) => {
    test.slow();
    await page.goto('/admin/roles/store_manager');
    const seeLeads = await hydrated(page.getByLabel('See leads'));
    const before = await seeLeads.inputValue();
    const other = before === 'none' ? 'own' : 'none';
    await seeLeads.selectOption(other);
    const address = page.url();
    const question = page.getByRole('dialog', { name: 'Leave without saving?' });
    const company = page.getByRole('button', { name: /Choose a company$/ });
    const keep = async (back: Locator) => {
      await expect(question).toBeVisible();
      await question.getByRole('button', { name: 'Keep editing' }).click();
      await expect(question).toHaveCount(0);
      await expect(back).toBeFocused();
      await expect(seeLeads).toHaveValue(other);
      expect(page.url()).toBe(address);
    };
    const choose = async () => {
      await company.click();
      await page.getByRole('menuitemradio', { name: 'RCREF' }).click();
    };

    await choose();
    await expect(question).toBeVisible();
    await expectNoAxeViolations(page);
    await keep(company);
    await expect(company).toContainText('All companies');

    const search = await hydrated(page.getByRole('button', { name: /^Find a / }));
    await search.click();
    const palette = page.getByRole('dialog', { name: 'Search', exact: true });
    await expect(palette.getByRole('combobox')).toBeFocused();
    await page.keyboard.press('Escape');
    await expect(search).toBeFocused();
    await search.click();
    await palette.getByRole('combobox').fill('payments due');
    await palette.getByRole('option', { name: 'Payments due' }).click();
    await keep(search);

    // On a phone the menu's sheet closes for the question, and the focus goes to what opened it.
    const inMenu = page.getByRole('button', { name: 'Menu', exact: true });
    const account = await accountButton(page);
    await account.click();
    await page.getByRole('menuitem', { name: 'Sign out' }).click();
    await keep(isPhone() ? inMenu : account);
    // So do the three lines of the person's menu that lead elsewhere: it closes for the question.
    const theirs = page.getByRole('menu');
    for (const line of ['My work', 'Notification settings', 'Password and devices']) {
      await (await accountButton(page)).click();
      await theirs.getByRole('menuitem', { name: line }).click();
      await expect(question).toBeVisible();
      await expect(theirs).toHaveCount(0);
      await keep(isPhone() ? inMenu : account);
    }
    if (isPhone()) {
      const sheet = await openPhoneMenu(page);
      await sheet.getByRole('link', { name: 'Orders' }).click();
      await expect(question).toBeVisible();
      await question.getByRole('button', { name: 'Keep editing' }).click();
      await expect(sheet).toHaveCount(0);
      await expect(seeLeads).toHaveValue(other);
    }

    // With no signal the page and its changes stay, and the next try asks again.
    const lose = (route: Route) =>
      route.request().method() === 'POST' ? route.abort() : route.fallback();
    await page.route('**/admin/roles/**', lose);
    await choose();
    await question.getByRole('button', { name: 'Leave' }).click();
    await expect(
      page.getByRole('listitem').filter({ hasText: 'The answer did not arrive' }),
    ).toBeVisible();
    await expect(seeLeads).toHaveValue(other);
    await page.unroute('**/admin/roles/**', lose);
    await choose();
    await question.getByRole('button', { name: 'Leave' }).click();
    await expect(company).toContainText('RCREF');
    // From one company a role is to read, as it was before the changes.
    await expect(page.getByText(/^A role means the same in every company/)).toBeVisible();
    await expect(page.getByLabel('See leads')).toHaveCount(0);
    await showCompany(page, 'All companies');
    await expect(page.getByLabel('See leads')).toHaveValue(before);
  });
});

test.describe('the frame for a keyboard, a small window and other eyes', () => {
  test.use(signedInAs('executive'));

  /** An element's place on the screen; it must be drawn. */
  const boxOf = async (part: Locator) => {
    const box = await part.boundingBox();
    if (box === null) throw new Error('the part is not drawn');
    return box;
  };

  test("a phone's menu starts at its first line, and help opened from it gives the focus back", async ({
    page,
  }) => {
    test.skip(!isPhone(), 'a wider screen has the side menu');
    await page.goto('/home');
    const open = await hydrated(
      page.getByRole('navigation', { name: 'Main screens' }).getByRole('button', { name: 'Menu' }),
    );
    await open.focus();
    await page.keyboard.press('Enter');
    const sheet = page.getByRole('dialog', { name: 'Menu' });
    await expect(sheet.getByRole('link', { name: 'Home' })).toBeFocused();
    await page.keyboard.press('Escape');
    await expect(open).toBeFocused();

    await page.keyboard.press('Enter');
    await sheet.getByRole('button', { name: 'Help for this screen' }).press('Enter');
    const help = page.getByRole('dialog').filter({ hasText: 'Your feedback' });
    await expect(help).toBeVisible();
    await expect(sheet).toHaveCount(0);
    await page.keyboard.press('Escape');
    await expect(help).toHaveCount(0);
    await expect(open).toBeFocused();
  });

  test("one place alone is marked in a device's own contrast theme", async ({ page }) => {
    await page.emulateMedia({ forcedColors: 'active' });
    await page.setViewportSize(
      isPhone() ? { width: 400, height: 860 } : { width: 1536, height: 860 },
    );
    /** The lines of a list whose border can be seen on the page, by their words. */
    const lined = (list: Locator) =>
      list.evaluate((nav) => {
        const probe = document.createElement('span');
        probe.style.color = 'Canvas';
        nav.append(probe);
        const canvas = getComputedStyle(probe).color;
        probe.remove();
        return [...nav.querySelectorAll('a, button')].flatMap((line) => {
          const { borderTopWidth, borderBottomWidth, borderTopColor, borderBottomColor } =
            getComputedStyle(line);
          const seen =
            (borderTopWidth !== '0px' && borderTopColor !== canvas) ||
            (borderBottomWidth !== '0px' && borderBottomColor !== canvas);
          return seen ? [line.textContent.trim()] : [];
        });
      });
    await page.goto('/leads');
    const frame = page.getByRole('navigation', {
      name: isPhone() ? 'Main screens' : 'Main menu',
    });
    await expect(frame.locator('[aria-current="page"]')).toHaveText('Leads');
    expect(await lined(frame)).toEqual(['Leads']);
    const views = await lined(page.getByRole('navigation', { name: 'Views of the leads' }));
    expect(views).toHaveLength(1);
    expect(views[0]).toMatch(/^Needs attention/);
    if (isPhone()) return;
    await page.goto('/settings/companies');
    const settings = page.getByRole('main').getByRole('navigation', { name: 'Settings' });
    await expect(settings).toBeVisible();
    expect(await lined(settings)).toEqual(['Companies']);
  });

  test('the bars leave the page its room in a low window', async ({ page }) => {
    // A page at 400 % on a wide screen, and a phone on its side.
    for (const size of [
      { width: 320, height: 256 },
      { width: 740, height: 400 },
    ]) {
      await page.setViewportSize(size);
      await page.goto('/leads');
      const bar = page.locator('[data-action-bar]');
      await expect(bar).toBeVisible();
      await expect(bar).toHaveCSS('position', 'static');
      // It moves with the page.
      const before = await boxOf(bar);
      await page.mouse.move(size.width / 2, size.height / 2);
      await page.mouse.wheel(0, 100);
      await expect.poll(async () => (await boxOf(bar)).y).toBeLessThan(before.y - 50);
      expect(
        await page.evaluate(
          () => document.documentElement.scrollWidth - document.documentElement.clientWidth,
        ),
      ).toBe(0);
    }
    // Nor does a form's header stay over the form there.
    await page.setViewportSize({ width: 1024, height: 400 });
    await page.goto('/design?view=form');
    await page.getByLabel('Closes at').last().scrollIntoViewIfNeeded();
    await expect(page.getByRole('heading', { level: 1 })).not.toBeInViewport();
  });

  test('two buttons of a page that do not fit side by side stand under one another', async ({
    page,
  }) => {
    test.skip(isPhone(), 'It sets the widths of a phone itself.');
    for (const { width, text, stacked } of [
      { width: 1280, text: '100%', stacked: false },
      { width: 400, text: '100%', stacked: false },
      { width: 400, text: '200%', stacked: true },
      { width: 320, text: '200%', stacked: true },
    ]) {
      const at = `${String(width)} px, text at ${text}`;
      await page.setViewportSize({ width, height: 800 });
      await page.goto('/leads');
      await page.addStyleTag({ content: `html { font-size: ${text} }` });
      const bar = page.locator('[data-action-bar]');
      const [first, main] = [
        bar.getByRole('link', { name: 'At the counter' }),
        bar.getByRole('link', { name: 'New lead' }),
      ];
      // Each holds its words and stands inside the window.
      for (const button of [first, main]) {
        await expect(button).toBeInViewport({ ratio: 1 });
        const cut = await button.evaluate((el) => el.scrollWidth - el.clientWidth);
        expect(cut, at).toBeLessThanOrEqual(0);
      }
      const [above, below] = [await boxOf(first), await boxOf(main)];
      if (stacked) expect(below.y, at).toBeGreaterThanOrEqual(above.y + above.height);
      else expect(below.y, at).toBeCloseTo(above.y, 0);
      if (width === 1280) continue;
      // The page ends above the bar, however high it is, and so does whatever the keyboard is on.
      await expect
        .poll(async () => {
          await page.evaluate(() => {
            window.scrollTo(0, document.documentElement.scrollHeight);
          });
          const last = page.getByRole('main').locator('li').last();
          const [end, top] = [await boxOf(last), await boxOf(bar)];
          return end.y + end.height <= top.y;
        }, at)
        .toBe(true);
    }
  });

  test('nothing in the top bar is cut with text at twice its size', async ({ page }) => {
    await page.goto('/leads');
    await page.addStyleTag({ content: 'html { font-size: 200% }' });
    const key = page.locator('header kbd');
    const company = page.getByRole('button', { name: /^Showing / });
    // On a wide screen the words give way to the picture before a piece of them shows.
    if (!isPhone()) {
      await expect(
        page.getByText('Find a customer, order or screen', { exact: true }).first(),
      ).toHaveCSS('opacity', '0');
    }
    await expect(key).toBeHidden();
    // Every icon still drawn on the company button lies inside it.
    const outer = await boxOf(company);
    for (const icon of await company.locator('svg').all()) {
      if (!(await icon.isVisible())) continue;
      const box = await boxOf(icon);
      expect(box.x + box.width).toBeLessThanOrEqual(outer.x + outer.width);
    }
  });

  test("the logo's focus ring stands inside the screen", async ({ page }) => {
    test.skip(isPhone(), 'a phone has no logo in its bars');
    await page.goto('/home');
    const logo = await hydrated(page.getByRole('link', { name: 'Shakti Prime' }).first());
    await page.getByRole('link', { name: 'Skip to main content' }).focus();
    await page.keyboard.press('Tab');
    await expect(logo).toBeFocused();
    await expect(logo).toHaveCSS('outline-offset', '-2px');
    // So do the menu's lines, whose list clips what leaves it.
    await page.keyboard.press('Tab');
    await expect(page.getByRole('link', { name: 'Home' })).toHaveCSS('outline-offset', '-2px');
  });

  test('the screens outside the menu are marked where they were opened', async ({ page }) => {
    const account = page.getByRole('button', { name: /^Your account: / });
    const inbox = page.getByRole('banner').getByRole('link', { name: /^Agent Inbox/ });
    await page.goto('/inbox');
    await expect(inbox).toHaveAttribute('aria-current', 'page');
    await expectNoAxeViolations(page);
    for (const path of ['/settings/profile', '/settings/notifications', '/leads']) {
      await page.goto(path);
      await expect(inbox).not.toHaveAttribute('aria-current');
      if (isPhone()) await openPhoneMenu(page);
      if (path === '/leads') await expect(account).not.toHaveAttribute('aria-current');
      else await expect(account).toHaveAttribute('aria-current', 'true');
    }
  });
});

test.describe("a page's header", () => {
  test.describe('of the leads', () => {
    test.use(signedInAs('executive'));

    test('holds the views of the page and both ways to add a lead', async ({ page }) => {
      await page.goto('/leads');
      // The views of the leads stand where the pages of the entry would, and end with the one of
      // them that is no list of leads.
      const views = page.getByRole('navigation', { name: 'Views of the leads' });
      await expect(views.locator('[aria-current="page"]')).toHaveText(/^Needs attention/);
      await expect(views.getByRole('link').last()).toHaveText('Lead converters');
      const tabs = page.getByRole('navigation', { name: 'Pages of Leads' });
      await expect(tabs).toHaveCount(0);
      await expect(page.getByRole('main').getByRole('link', { name: 'New lead' })).toBeVisible();
      await page.getByRole('main').getByRole('link', { name: 'At the counter' }).click();
      await expect(
        page.getByRole('heading', { name: 'New lead at the counter', level: 1 }),
      ).toBeVisible();
      // Below a screen of the entry there are no tabs.
      await expect(tabs).toHaveCount(0);
      await page.goto('/converters');
      await expect(tabs.locator('[aria-current="page"]')).toHaveText('Lead converters');
    });
  });

  test.describe('of a setting', () => {
    test.use(signedInAs('hrAdmin'));

    test('has the list of the settings beside it, or the way back to it', async ({ page }) => {
      await page.goto('/hr/leave-types');
      const beside = page
        .getByRole('main')
        .getByRole('navigation', { name: 'Settings', exact: true });
      const back = page.getByRole('main').getByRole('link', { name: 'Settings', exact: true });
      const tabs = page.getByRole('navigation', { name: 'Pages of Shifts, leave and holidays' });
      await expect(tabs.locator('[aria-current="page"]')).toHaveText('Kinds of leave');
      // From 1536 px on the list stands beside the page; below that a wide table needs the room.
      if (!isPhone()) {
        for (const width of [1280, 1535]) {
          await page.setViewportSize({ width, height: 800 });
          await expect(beside).toBeHidden();
          await expect(back).toBeVisible();
        }
        await page.setViewportSize({ width: 1536, height: 800 });
      }
      if (isPhone()) {
        await expect(beside).toBeHidden();
        await expectNoAxeViolations(page);
        await back.click();
        await expect(page).toHaveURL(/\/settings$/);
        return;
      }
      await expect(back).toBeHidden();
      await expect(beside.getByRole('link')).toHaveText([
        'Shifts, leave and holidays',
        'Offices',
        'Incentive rules',
      ]);
      await expect(beside.locator('[aria-current="page"]')).toHaveText(
        'Shifts, leave and holidays',
      );
      await expectNoAxeViolations(page);
      await (await hydrated(beside.getByRole('link', { name: 'Offices' }))).click();
      await expect(page.getByRole('heading', { name: 'Offices', level: 1 })).toBeVisible();
      await expect(beside.locator('[aria-current="page"]')).toHaveText('Offices');
      await page.setViewportSize({ width: 1024, height: 800 });
      await expect(beside).toBeHidden();
      await expect(back).toBeVisible();
    });
  });
});

test.describe('a row of tabs', () => {
  test.use(signedInAs('executive'));

  test('fades where there is more of it, and nowhere when all of it fits', async ({ page }) => {
    await page.setViewportSize({ width: 320, height: 640 });
    await page.goto('/design?view=parts');
    const tabs = page.getByRole('main').getByRole('navigation').first();
    await expect(tabs).toBeVisible();
    const fades = () =>
      tabs.evaluate((el) => {
        const look = getComputedStyle(el);
        return ['--fade-start', '--fade-end'].map((name) =>
          parseFloat(look.getPropertyValue(name)),
        );
      });
    const slide = (to: 'start' | 'end') =>
      tabs.evaluate((el, end) => {
        el.scrollLeft = end ? el.scrollWidth : 0;
      }, to === 'end');
    for (const text of ['as it is', 'twice its size']) {
      if (text !== 'as it is') await doubleTheText(page);
      await slide('start');
      await expect.poll(async () => (await fades())[0], text).toBe(0);
      expect((await fades())[1], text).toBeGreaterThan(16);
      await slide('end');
      await expect.poll(async () => (await fades())[1], text).toBe(0);
      expect((await fades())[0], text).toBeGreaterThan(16);
    }
    await page.setViewportSize({ width: 1280, height: 800 });
    await page.reload();
    await expect(tabs).toBeVisible();
    expect(await fades()).toEqual([0, 0]);
  });
});

test.describe('the search box and filters of a list', () => {
  test.use(signedInAs('executive'));
  const FIND_ORDER = 'Find by order number or customer';

  test('show the whole hint and the whole of each choice', async ({ page }) => {
    await page.goto('/design?view=parts');
    const row = page.getByRole('search', { name: 'Find orders' });
    const company = row.getByRole('combobox', { name: 'Company' });
    await hydrated(company);
    /** How much wider the browser would make the control for its widest words, its own parts with it. */
    const cut = (control: Locator) =>
      control.evaluate((el: HTMLElement) => {
        const has = el.getBoundingClientRect().width;
        const kept = el.getAttribute('style');
        // A choice is measured at its longest option, a search box at its hint.
        el.style.cssText =
          el.tagName === 'SELECT'
            ? 'position: absolute; width: max-content'
            : 'position: absolute; width: auto; field-sizing: content';
        const needs = el.getBoundingClientRect().width;
        if (kept === null) el.removeAttribute('style');
        else el.setAttribute('style', kept);
        return needs - has;
      });
    // Each choice is as wide as what is chosen, so the longest one is.
    await company.selectOption('Shakti Motor Pumps Limited');
    await expect(page).toHaveURL(/company=motor/, { timeout: 30_000 });
    for (const width of isPhone() ? [360, 400] : [1440, 1280, 1024]) {
      await page.setViewportSize({ width, height: 800 });
      const box = row.getByRole('searchbox', { name: FIND_ORDER });
      expect(await cut(box), `the hint at ${String(width)}`).toBeLessThanOrEqual(0.5);
      expect(await cut(company), `the choices at ${String(width)}`).toBeLessThanOrEqual(0.5);
      expect(await tooWide(page)).toBeLessThanOrEqual(0);
    }
    // The cross that empties a search box takes no room from the hint: without it the empty box
    // looks the same. No size tells its room, so the picture does.
    const box = row.getByRole('searchbox', { name: FIND_ORDER });
    const before = await box.screenshot({ animations: 'disabled' });
    await page.addStyleTag({
      content: 'input::-webkit-search-cancel-button { display: none !important; }',
    });
    expect(before.equals(await box.screenshot({ animations: 'disabled' }))).toBe(true);
  });

  test('apply at once, stay in the address, and are cleared together', async ({ page }) => {
    await page.goto('/design?view=parts');
    const row = page.getByRole('search', { name: 'Find orders' });
    const box = row.getByRole('searchbox', { name: FIND_ORDER });
    await (await hydrated(box)).fill('p');
    await expect(row.getByRole('status')).toHaveText('Type 2 letters or more to search.');
    await expect(row.getByRole('button', { name: 'Clear' })).toHaveCount(0);
    await box.pressSequentially('ump');
    await expect(page).toHaveURL(/view=parts&find=pump$/, { timeout: 30_000 });
    await expect(row.getByRole('status')).toHaveText('');
    await row.getByRole('button', { name: 'My orders' }).click();
    await row.getByRole('combobox', { name: 'Company' }).selectOption('Agro Solar Hub');
    // Two quick choices: the second does not undo the first.
    await expect(page).toHaveURL(/view=parts&find=pump&mine=1&company=agro$/, { timeout: 30_000 });
    await expect(row.getByRole('button', { name: 'My orders', pressed: true })).toBeVisible();

    // A link kept with its choices opens with them.
    await page.reload();
    await expect(box).toHaveValue('pump');
    await expect(row.getByRole('combobox', { name: 'Company' })).toHaveValue('agro');
    if (isPhone()) expect(await tooWide(page)).toBeLessThanOrEqual(0);
    await (await hydrated(row.getByRole('button', { name: 'Clear' }))).click();
    await expect(page).toHaveURL(/\/design\?view=parts$/, { timeout: 30_000 });
    await expect(box).toHaveValue('');
    await expect(row.getByRole('button', { name: 'My orders', pressed: false })).toBeVisible();
    // The button pressed is gone, so the keyboard's place is the row's first box.
    await expect(box).toBeFocused();
  });

  test('let a person go who presses something right after typing', async ({ page }) => {
    const box = page.getByRole('searchbox', { name: FIND_ORDER });
    const views = page.getByRole('main').getByRole('navigation').first();
    // The list is asked for once the typing has rested for 0.3 s. Each answer takes longer, so a
    // page that was pressed for is still on its way then.
    const open = async () => {
      await page.unrouteAll({ behavior: 'wait' });
      await page.goto('/design?view=parts');
      await hydrated(box);
      await page.route(/[?&]_rsc=/, async (route) => {
        await new Promise((answer) => setTimeout(answer, 900));
        await route.continue();
      });
    };
    const settled = () => page.waitForTimeout(2500);

    await open();
    await box.fill('pump');
    // Pressed at once, not after the checks of `click()`, which may take the whole wait.
    await views.getByRole('link', { name: 'A form' }).evaluate((link: HTMLElement) => {
      link.click();
    });
    await settled();
    await expect(page, 'by a link').toHaveURL(/\/design\?view=form$/);

    await open();
    await box.fill('pump');
    await views.getByRole('link', { name: 'A form' }).focus();
    await page.keyboard.press('Enter');
    await settled();
    await expect(page, 'by the keyboard').toHaveURL(/\/design\?view=form$/);

    // The way back, to a page of the app that the person came from.
    await open();
    await views.getByRole('link', { name: 'A form' }).click();
    await expect(page).toHaveURL(/view=form$/);
    await views.getByRole('link', { name: 'Shared parts', exact: true }).click();
    await expect(page).toHaveURL(/view=parts$/);
    await (await hydrated(box)).fill('pump');
    await page.evaluate(() => {
      window.history.back();
    });
    await settled();
    await expect(page, 'by the way back').toHaveURL(/\/design\?view=form$/);

    // A press that opens nothing takes no search away.
    await open();
    await box.fill('pump');
    await page.getByRole('heading', { level: 1 }).click();
    await expect(page, 'by a press on nothing').toHaveURL(/find=pump$/, { timeout: 30_000 });
  });

  test('keep the button that clears beside a filter', async ({ page }) => {
    test.skip(isPhone(), 'on a phone the row slides');
    const row = page.getByRole('search', { name: 'Find orders' });
    const clear = row.getByRole('button', { name: 'Clear' });
    const lines = async () => {
      const top = (await clear.boundingBox())?.y ?? NaN;
      const others = await row
        .locator('select, [aria-pressed], input')
        .evaluateAll((all) => all.map((el) => el.getBoundingClientRect().y));
      return others.filter((y) => Math.abs(y - top) < 8).length;
    };
    for (const width of [1024, 1280, 1440]) {
      await page.setViewportSize({ width, height: 800 });
      for (const chosen of ['mine=1', 'company=motor&work=commercial&step=installation&mine=1']) {
        await page.goto(`/design?view=parts&${chosen}`);
        await expect(clear).toBeVisible();
        expect(await lines(), `${chosen} at ${String(width)}`).toBeGreaterThan(0);
      }
    }
  });

  test('keep the last choice, when it takes back one still on its way', async ({ page }) => {
    await page.goto('/design?view=parts');
    const row = page.getByRole('search', { name: 'Find orders' });
    const box = await hydrated(row.getByRole('searchbox', { name: FIND_ORDER }));
    const mine = row.getByRole('button', { name: 'My orders' });
    // Every read of the page takes this long, as over a weak signal.
    const slow = 800;
    await page.route(/[?&]_rsc=/, async (route) => {
      await page.waitForTimeout(slow);
      await route.continue();
    });
    const settled = () => page.waitForTimeout(3 * slow);
    const untouched = async () => {
      await settled();
      await expect(page).toHaveURL(/\/design\?view=parts$/);
      await expect(box).toHaveValue('');
      await expect(mine).toHaveAttribute('aria-pressed', 'false');
    };

    await mine.click();
    await expect(mine).toHaveAttribute('aria-pressed', 'true');
    await mine.click();
    await expect(mine).toHaveAttribute('aria-pressed', 'false');
    await untouched();

    // The typing rests for a third of a second before the list is searched.
    await box.fill('marudhar');
    await page.waitForTimeout(500);
    await box.fill('');
    await untouched();

    await box.fill('marudhar');
    await page.waitForTimeout(500);
    await row.getByRole('button', { name: 'Clear' }).click();
    await untouched();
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
      await expect(settings(page)).toHaveCount(24);
      await expectNoAxeViolations(page);
      await snap(page, 'settings');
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
