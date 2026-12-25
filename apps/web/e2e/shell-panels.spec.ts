import type { Locator, Page, Route } from '@playwright/test';
import { browserHistory } from './support/browser-history';
import {
  expect,
  expectNoAxeViolations,
  hydrated,
  openPhoneMenu,
  projectName,
  signedInAs,
  test,
} from './support/fixtures';
import { addItem, expectTotal, quantityOf } from './support/sales';
import {
  QUOTE_JOURNEY_COMPANY,
  SNAPSHOT_COMPANY,
  SNAPSHOT_QUOTE_LEAD,
  seededUsers,
} from './support/users';

// What the people's review of what opens over the page asked for (docs/runs/phase7/vs-shell-panels.md,
// P1, P7, P8 and P10 to P15): Back closes a panel and leaves the page, a failed save is said beside
// Save, a number nobody has goes with "Add as a new lead", and what a small phone and large text hid.

const isPhone = () => projectName() === 'phone';
/** Long enough for a Back to land, with nothing asked of the page meanwhile. */
const LANDED = 700;

const doubleTheText = (page: Page) =>
  page.addStyleTag({ content: 'html { font-size: 200% !important; }' });

const tooWide = (page: Page) =>
  page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth);

const lose = (route: Route) =>
  route.request().method() === 'POST' ? route.abort() : route.fallback();

async function openSearch(page: Page) {
  await (await hydrated(page.getByRole('button', { name: /^Find a / }).first())).click();
  const box = page.getByRole('dialog', { name: 'Search', exact: true });
  await expect(box.getByRole('combobox')).toBeFocused();
  return box;
}

test.describe('Back closes what stands over the page, and the page stays (P8)', () => {
  test.use(signedInAs('teleCaller'));

  /** Each panel, how it opens and its name. */
  const PANELS = {
    search: openSearch,
    notices: async (page: Page) => {
      await (await hydrated(page.getByRole('button', { name: /^Notifications/ }))).click();
      return page.getByRole('dialog', { name: 'Notifications' });
    },
    help: async (page: Page) => {
      if (isPhone()) {
        const menu = await openPhoneMenu(page);
        await menu.getByRole('button', { name: 'Help for this screen' }).click();
      } else {
        await (await hydrated(page.getByRole('button', { name: 'Help', exact: true }))).click();
      }
      return page.getByRole('dialog', { name: /^Help/ });
    },
    menu: openPhoneMenu,
  };

  /** From Leads to Messages, inside the app, so that Back has a page to go to. */
  async function toMessages(page: Page) {
    await page.goto('/leads');
    const box = await openSearch(page);
    await box.getByRole('combobox').fill('messages');
    await expect(box.getByRole('option').first()).toContainText('Messages');
    await page.keyboard.press('Enter');
    await expect(page).toHaveURL(/\/messages$/);
    await expect(page.getByRole('heading', { name: 'Messages', level: 1 })).toBeVisible();
  }

  for (const [name, open] of Object.entries(PANELS)) {
    test(`the ${name}`, async ({ page }) => {
      test.skip(name === 'menu' && !isPhone(), 'a wide screen has its menu beside the page');
      await toMessages(page);
      const history = await browserHistory(page);
      for (const time of ['the first time', 'opened again']) {
        const panel = await open(page);
        await expect(panel, time).toBeVisible();
        await history.back();
        await expect(panel, time).toHaveCount(0);
        await page.waitForTimeout(LANDED);
        await expect(page, time).toHaveURL(/\/messages$/);
        await expect(page.getByRole('heading', { name: 'Messages', level: 1 })).toBeVisible();
      }
      // Closed by its own button, it is not there for Back: one press leaves the page.
      const panel = await open(page);
      await page.keyboard.press('Escape');
      await expect(panel).toHaveCount(0);
      await history.back();
      await expect(page).toHaveURL(/\/leads$/);
      await expect(page.getByRole('heading', { name: 'Leads', level: 1 })).toBeVisible();
    });
  }

  test('on the first page of all, where Back would leave the app', async ({ page }) => {
    await page.goto('/home');
    const history = await browserHistory(page);
    const box = await openSearch(page);
    await history.back();
    await expect(box).toHaveCount(0);
    await expect(page).toHaveURL(/\/home$/);
  });

  test('and after a page was opened from it, Back leads to the page before, once', async ({
    page,
  }) => {
    await toMessages(page);
    const box = await openSearch(page);
    await box.getByRole('combobox').fill('quotes');
    await expect(box.getByRole('option').first()).toContainText('Quotes');
    await page.keyboard.press('Enter');
    await expect(page.getByRole('heading', { name: 'Quotes', level: 1 })).toBeVisible();
    const history = await browserHistory(page);
    await history.back();
    await expect(page.getByRole('heading', { name: 'Messages', level: 1 })).toBeVisible();
    await expect(page.getByRole('dialog')).toHaveCount(0);
    await history.back();
    await expect(page.getByRole('heading', { name: 'Leads', level: 1 })).toBeVisible();
  });
});

test.describe('a phone number nobody has (P1)', () => {
  test.use(signedInAs('teleCaller'));

  test('goes with "Add as a new lead", and never in the address', async ({ page }) => {
    await page.goto('/home');
    const box = await openSearch(page);
    // No customer of the journeys has a number that begins with 60.
    await box.getByRole('combobox').fill('060012-34509');
    await expect(box.getByText('Nothing matches “060012-34509”')).toBeVisible();
    await box.getByRole('button', { name: 'Add as a new lead' }).click();
    await expect(page.getByRole('heading', { name: 'Add a lead', level: 1 })).toBeVisible();
    await expect(page.getByLabel('Mobile number')).toHaveValue('60012 34509');
    expect(page.url()).not.toMatch(/60012|34509/);
    // Another number searched from the open form starts the form again with that one.
    const again = await openSearch(page);
    await again.getByRole('combobox').fill('60012 34510');
    await again.getByRole('button', { name: 'Add as a new lead' }).click();
    await expect(page.getByLabel('Mobile number')).toHaveValue('60012 34510');
  });
});

test.describe('signed out in another window (P10)', () => {
  test.use(signedInAs('teleCaller'));

  test('the search goes to sign-in, and says no word of the connection', async ({ page }) => {
    await page.goto('/leads');
    const box = await openSearch(page);
    await page.context().clearCookies();
    await box.getByRole('combobox').fill('hemraj');
    await expect(page).toHaveURL(/\/sign-in\?/, { timeout: 30_000 });
  });
});

test.describe('the form of a quote and of an order', () => {
  test.use(signedInAs('executive'));

  /** Whether the first line of the words is on the screen with nothing over it. */
  const uncovered = (words: Locator) =>
    words.evaluate((el) => {
      const [line] = el.getClientRects();
      if (line === undefined) return false;
      const over = document.elementFromPoint(line.left + 4, line.top + 4);
      return over !== null && (el === over || el.contains(over));
    });

  const FORMS = {
    quote: {
      address: () =>
        `/quotes/new?company=${String(SNAPSHOT_COMPANY.entityId)}&lead=${seededUsers().quotes.snapshotLeadId}`,
      of: () => SNAPSHOT_QUOTE_LEAD.name,
      make: 'Make the quote',
      refused: 'The quote was not made',
    },
    order: {
      address: () =>
        `/orders/new?company=${String(QUOTE_JOURNEY_COMPANY.entityId)}&dealer=${seededUsers().orders.heldDealers[projectName()].accountId}`,
      of: () => seededUsers().orders.heldDealers[projectName()].name,
      make: 'Make the order',
      refused: 'The order was not made',
    },
  } as const;

  for (const [kind, form] of Object.entries(FORMS)) {
    test(`show from the foot of the page what a press could not do: the ${kind}`, async ({
      page,
    }) => {
      test.setTimeout(180_000);
      await page.goto(form.address());
      await expect(
        page.getByRole('heading', { name: `New ${kind} for ${form.of()}`, level: 1 }),
      ).toBeVisible();
      await addItem(page, { find: 'mod', name: 'Solar module 540 Wp', quantity: '2' });
      await addItem(page, { find: 'cbl', name: 'Solar cable 4 sq mm', quantity: '20' });
      const alert = page.getByRole('main').getByRole('alert');
      const make = page.getByRole('button', { name: form.make });

      /** Presses the button from the end of the page, twice: the person scrolls back down between. */
      async function pressFromTheFoot(says: string) {
        for (const press of ['first', 'second']) {
          await expect(make).toBeEnabled();
          await page.evaluate(() => {
            window.scrollTo(0, document.documentElement.scrollHeight);
          });
          await make.click();
          const words = alert.getByText(says, { exact: true });
          await expect.poll(() => uncovered(words), `${says}, the ${press} press`).toBe(true);
          await expect(make).toBeInViewport({ ratio: 1 });
        }
      }

      /** The server is asked for somebody it does not know, and refuses. */
      const forNobody = (route: Route) => {
        const sent = route.request().postData() ?? '';
        if (route.request().method() !== 'POST' || !sent.includes('"seen"'))
          return route.fallback();
        const known = new URL(page.url()).searchParams.get(kind === 'quote' ? 'lead' : 'dealer');
        const nobody = `${known?.slice(0, -4) ?? ''}0000`;
        return route.fallback({ postData: sent.replaceAll(known ?? '', nobody) });
      };

      const sizes = isPhone()
        ? [
            { width: 390, height: 800 },
            { width: 320, height: 640 },
          ]
        : [{ width: 1280, height: 480 }];
      for (const text of isPhone() ? ['its size', 'twice its size'] : ['its size']) {
        if (text === 'twice its size') await doubleTheText(page);
        for (const size of sizes) {
          await test.step(`${String(size.width)} px, text at ${text}`, async () => {
            await page.setViewportSize(size);
            await quantityOf(page, 'Solar module 540 Wp').fill('2');
            await expectTotal(page, '₹28,898.00');
            await page.route(`**/${kind}s/new*`, forNobody);
            await pressFromTheFoot(form.refused);
            await page.unroute(`**/${kind}s/new*`, forNobody);

            // The form's own: no total of these lines has come.
            await page.route(`**/${kind}s/new*`, lose);
            await quantityOf(page, 'Solar module 540 Wp').fill('3');
            await expect(
              page.getByRole('complementary').getByRole('alert').filter({ visible: true }),
            ).toBeVisible();
            await pressFromTheFoot('Read the total first');
            await page.unroute(`**/${kind}s/new*`, lose);

            // And a line that says no number: the keyboard goes to it, clear of the bars.
            await quantityOf(page, 'Solar module 540 Wp').fill('');
            await page.evaluate(() => {
              window.scrollTo(0, document.documentElement.scrollHeight);
            });
            await make.click();
            await expect(quantityOf(page, 'Solar module 540 Wp')).toBeFocused();
            await expect.poll(() => uncovered(quantityOf(page, 'Solar module 540 Wp'))).toBe(true);
            expect(await tooWide(page)).toBeLessThanOrEqual(0);
          });
        }
      }
      await expectNoAxeViolations(page);
    });
  }
});

test.describe('the notification settings', () => {
  test.use(signedInAs('teleCaller'));

  test('say beside Save what a save could not do (P7)', async ({ page }) => {
    for (const width of isPhone() ? [320, 360] : [1280, 1440]) {
      await page.setViewportSize({ width, height: 800 });
      await page.goto('/settings/notifications');
      const tick = page.getByRole('checkbox', { name: /A lead was given to you.* as an alert/ });
      await (await hydrated(tick)).click();
      await page.route('**/settings/notifications', lose);
      const save = page.getByRole('button', { name: 'Save settings' });
      await save.click();
      const failed = page.getByRole('main').getByRole('alert');
      await expect(failed).toContainText('The answer did not arrive');
      await expect(failed).toBeInViewport({ ratio: 1 });
      const [at, button] = [await failed.boundingBox(), await save.boundingBox()];
      const apart = Math.max(
        (button?.y ?? 0) - ((at?.y ?? 0) + (at?.height ?? 0)),
        (at?.y ?? 0) - ((button?.y ?? 0) + (button?.height ?? 0)),
      );
      expect(apart, `between the two at ${String(width)}`).toBeLessThan(40);
      // The choice is kept, and still counted.
      await expect(page.getByText('1 change not saved').filter({ visible: true })).toBeVisible();
      expect(await tooWide(page)).toBeLessThanOrEqual(0);
      await expectNoAxeViolations(page);
      await page.unroute('**/settings/notifications', lose);
    }
  });

  test('keep the names of the two columns in sight, and the place of the keyboard (P12)', async ({
    page,
  }) => {
    if (isPhone()) await page.setViewportSize({ width: 320, height: 640 });
    await page.goto('/settings/notifications');
    const boxes = page.getByRole('table').getByRole('checkbox');
    await hydrated(boxes.first());
    for (const text of ['as it is', 'twice its size']) {
      if (text !== 'as it is') await doubleTheText(page);
      expect(await tooWide(page), text).toBeLessThanOrEqual(0);
      const last = boxes.last();
      await last.focus();
      await last.evaluate((box) => {
        box.scrollIntoView({ block: 'center' });
      });
      for (const name of ['Under the bell', 'As an alert']) {
        await expect(page.getByRole('columnheader', { name }), text).toBeInViewport({ ratio: 1 });
      }
      // Walked back up by keyboard, no box is behind the names.
      for (const box of (await boxes.all()).reverse()) {
        await box.focus();
        const clear = await box.evaluate((el) => {
          const at = el.getBoundingClientRect();
          const over = document.elementFromPoint(at.x + at.width / 2, at.y + at.height / 2);
          return over !== null && (el === over || el.closest('label') === over);
        });
        expect(clear, `${(await box.getAttribute('aria-label')) ?? ''}, ${text}`).toBe(true);
      }
    }
    await boxes.nth(1).focus();
    await page.keyboard.press('Space');
    const undo = page.getByRole('button', { name: 'Undo changes' });
    await undo.focus();
    await page.keyboard.press('Enter');
    await expect(undo).toHaveCount(0);
    await expect(boxes.first()).toBeFocused();
  });
});

test.describe('on a phone', () => {
  test.beforeEach(() => {
    test.skip(!isPhone(), 'a phone’s own');
  });

  test.describe('a message', () => {
    test.use(signedInAs('teleCaller'));

    test('stands under the top bar, whose ways stay in reach (P11)', async ({ page }) => {
      for (const width of [320, 390]) {
        await page.setViewportSize({ width, height: 800 });
        await page.goto('/leads');
        const search = await hydrated(page.getByRole('button', { name: /^Find a / }).first());
        // The search's own code cannot come, as with no signal.
        await page.route('**/_next/static/**', (route) => route.abort());
        await search.click();
        const message = page.getByText("Search didn't open.", { exact: false });
        await expect(message).toBeVisible();
        await page.unroute('**/_next/static/**');
        const banner = await page.getByRole('banner').boundingBox();
        await expect
          .poll(async () => (await page.locator('[data-sonner-toast]').boundingBox())?.y ?? 0)
          .toBeGreaterThanOrEqual((banner?.y ?? 0) + (banner?.height ?? 999));
        await page.getByRole('button', { name: /^Notifications/ }).click();
        await expect(page.getByRole('dialog', { name: 'Notifications' })).toBeVisible();
      }
    });

    test('gives its room to its words, and its buttons what theirs need (N1)', async ({ page }) => {
      for (const width of [320, 390]) {
        await page.setViewportSize({ width, height: 800 });
        await page.goto('/leads');
        const search = await hydrated(page.getByRole('button', { name: /^Find a / }).first());
        await page.route('**/_next/static/**', (route) => route.abort());
        await search.click();
        const toast = page.locator('[data-sonner-toast]');
        await expect(toast).toContainText("Search didn't open.");
        await page.unroute('**/_next/static/**');
        const widths = () =>
          toast.evaluate((el) => {
            const wide = (part: string) =>
              el.querySelector(part)?.getBoundingClientRect().width ?? 0;
            return { words: wide('[data-title]'), again: wide('[data-button][data-action]') };
          });
        await expect.poll(async () => (await widths()).again).toBeGreaterThan(0);
        const { words, again } = await widths();
        expect(again, `Try again at ${String(width)}`).toBeLessThan(90);
        expect(words, `the words at ${String(width)}`).toBeGreaterThan(again);
        await expectNoAxeViolations(page, { include: '[data-sonner-toast]' });
      }
    });

    test('Help names no key, and keeps what was written when it is closed (P15)', async ({
      page,
    }) => {
      await page.goto('/leads');
      const open = async () => {
        const menu = await openPhoneMenu(page);
        await menu.getByRole('button', { name: 'Help for this screen' }).click();
        return page.getByRole('dialog', { name: 'Help: Leads' });
      };
      const panel = await open();
      await expect(panel.getByText('Press ? on any screen', { exact: false })).toBeHidden();
      await panel.getByLabel('Your feedback').fill('The board is slow on my phone');
      await page.keyboard.press('Escape');
      await expect(panel).toHaveCount(0);
      await expect((await open()).getByLabel('Your feedback')).toHaveValue(
        'The board is slow on my phone',
      );
    });
  });

  for (const role of ['teleCaller', 'storeManager', 'teamLead'] as const) {
    test.describe(`the bar at the foot, as ${role}`, () => {
      test.use(signedInAs(role));

      test('grows with large text, and cuts no name (P13)', async ({ page }) => {
        await page.setViewportSize({ width: 320, height: 640 });
        await page.goto('/settings/profile');
        const bar = page.getByRole('navigation', { name: 'Main screens' });
        await expect(bar).toBeVisible();
        const before = (await bar.boundingBox())?.height ?? 0;
        await doubleTheText(page);
        await expect
          .poll(async () => (await bar.boundingBox())?.height ?? 0)
          .toBeGreaterThan(before);
        const names = await bar
          .locator('a > span:last-child, button > span:last-child')
          .evaluateAll((all) => all.map((el) => el.getBoundingClientRect().bottom));
        for (const bottom of names) expect(bottom).toBeLessThanOrEqual(640);
      });
    });
  }

  test.describe('the names on a small phone with large text (N6)', () => {
    test.use(signedInAs('executive'));

    test('break at no letter in the notification settings', async ({ page }) => {
      for (const width of [320, 390, 430]) {
        await page.setViewportSize({ width, height: 800 });
        await page.goto('/settings/notifications');
        await expect(page.getByRole('table')).toBeVisible();
        await doubleTheText(page);
        const broken = await page
          .locator('[data-notice-kinds] th[scope="row"]')
          .evaluateAll((names) =>
            names.flatMap((name) => {
              const text = name.firstChild;
              if (!(text instanceof Text)) return ['no text'];
              return [...text.data.matchAll(/\S+/g)].flatMap((word) => {
                const range = document.createRange();
                range.setStart(text, word.index);
                range.setEnd(text, word.index + word[0].length);
                const lines = new Set([...range.getClientRects()].map((r) => Math.round(r.top)));
                return lines.size > 1 ? [word[0]] : [];
              });
            }),
          );
        expect(broken, String(width)).toEqual([]);
        expect(await tooWide(page), String(width)).toBeLessThanOrEqual(0);
        // Each tick still stands under the name of its column.
        const middle = async (part: Locator) => {
          const at = await part.boundingBox();
          return (at?.x ?? 0) + (at?.width ?? 0) / 2;
        };
        for (const [name, box] of [
          ['Under the bell', page.getByRole('checkbox', { name: /under the bell/ }).first()],
          ['As an alert', page.getByRole('checkbox', { name: /as an alert/ }).first()],
        ] as const) {
          const [head, tick] = [
            await middle(page.getByRole('columnheader', { name })),
            await middle(box),
          ];
          expect(Math.abs(head - tick), `${name} at ${String(width)}`).toBeLessThan(2);
        }
        await expectNoAxeViolations(page);
      }
    });
  });

  for (const [role, name] of [
    ['executive', 'All companies'],
    ['storeManager', 'Shakti Supreme'],
  ] as const) {
    test.describe(`the company's name with large text, as ${role} (N6, W19)`, () => {
      test.use(signedInAs(role));

      test('is read whole under the bar, whose sign stands alone', async ({ page }) => {
        await page.goto('/settings/profile');
        const bar = page.getByRole('banner');
        const inBar = bar.getByText(name, { exact: true });
        await expect(inBar).toBeVisible();
        for (const [width, text] of [
          [320, 150],
          [320, 200],
          [400, 200],
          [430, 190],
          [430, 200],
        ] as const) {
          const at = `${String(width)} px, ${String(text)} %`;
          await page.setViewportSize({ width, height: 800 });
          await page.evaluate((size) => {
            document.documentElement.style.fontSize = `${String(size)}%`;
          }, text);
          // One of the two holds it, whole: the line under the bar, and no piece of it in the bar.
          const line = page.locator('p').getByText(name, { exact: true });
          await expect(line, at).toBeVisible();
          expect(
            await line.evaluate((el) => el.scrollWidth - el.clientWidth),
            at,
          ).toBeLessThanOrEqual(0);
          expect((await inBar.boundingBox())?.width ?? 0, at).toBeLessThanOrEqual(1);
          expect(await tooWide(page), at).toBeLessThanOrEqual(0);
          await expectNoAxeViolations(page);
        }
        // And with the text as it is, the name is in the bar alone.
        await page.evaluate(() => {
          document.documentElement.style.fontSize = '';
        });
        await expect(inBar).toBeVisible();
        await expect(page.locator('p').getByText(name, { exact: true })).toBeHidden();
      });
    });
  }

  test.describe('the filters of a list', () => {
    test.use(signedInAs('executive'));

    test('hold their words with large text while one is on, each on one line (N2)', async ({
      page,
    }) => {
      for (const [width, text] of [
        [320, 100],
        [320, 150],
        [320, 200],
        [400, 100],
        [400, 200],
      ] as const) {
        await page.setViewportSize({ width, height: 800 });
        await page.goto('/design?view=parts&mine=1');
        const row = page.getByRole('search', { name: 'Find orders' });
        await expect(row.getByRole('button', { name: 'Clear 1' })).toBeVisible();
        await page.addStyleTag({ content: `html { font-size: ${String(text)}% !important; }` });
        for (const name of ['Waiting for payment', 'My orders']) {
          const [past, lines] = await row
            .getByRole('button', { name, exact: true })
            .evaluate((box) => {
              const words = box.querySelector('span');
              const edge = box.getBoundingClientRect().right;
              const line = parseFloat(getComputedStyle(box).lineHeight);
              return [
                (words?.getBoundingClientRect().right ?? Infinity) - edge,
                (words?.getBoundingClientRect().height ?? Infinity) / line,
              ] as const;
            });
          const at = `${name} at ${String(width)} px, ${String(text)} %`;
          expect(past, at).toBeLessThan(0);
          expect(Math.round(lines), at).toBe(1);
        }
        expect(await tooWide(page)).toBeLessThanOrEqual(0);
      }
    });

    test('keep room to be read on Projects with large text and one on (N2)', async ({ page }) => {
      await page.goto('/projects?view=going&segment=commercial_epc');
      const row = page.getByRole('search', { name: 'Find projects' });
      const clear = row.getByRole('button', { name: 'Clear 1' });
      const slides = row.locator('[data-slides]');
      for (const [width, text, beside] of [
        [320, 100, true],
        [390, 100, true],
        [390, 200, false],
        [320, 200, false],
      ] as const) {
        await page.setViewportSize({ width, height: 800 });
        await page.evaluate((size) => {
          document.documentElement.style.fontSize = `${String(size)}%`;
        }, text);
        const at = `${String(width)} px, ${String(text)} %`;
        await expect(clear, at).toBeVisible();
        const [boxes, button] = [await slides.boundingBox(), await clear.boundingBox()];
        if (boxes === null || button === null) throw new Error(`no row at ${at}`);
        expect(boxes.width, at).toBeGreaterThan(width / 2);
        // The way to clear stands beside the row where both have room, and else under it.
        expect(button.y < boxes.y + boxes.height, at).toBe(beside);
        for (const words of await slides.locator('select').all()) {
          expect(await words.evaluate((box) => box.scrollWidth - box.clientWidth), at).toBe(0);
        }
        expect(await tooWide(page), at).toBeLessThanOrEqual(0);
      }
    });

    test('say how many are chosen, with the way to clear them in sight (P14)', async ({ page }) => {
      await page.setViewportSize({ width: 320, height: 640 });
      await page.goto(
        '/design?view=parts&find=pump&mine=1&company=motor&work=commercial&step=installation',
      );
      const row = page.getByRole('search', { name: 'Find orders' });
      const clear = row.getByRole('button', { name: 'Clear 5' });
      await row.scrollIntoViewIfNeeded();
      await expect(clear).toBeInViewport({ ratio: 1 });
      expect(await tooWide(page)).toBeLessThanOrEqual(0);
      await expectNoAxeViolations(page, { include: '[role="search"]' });
      await (await hydrated(clear)).click();
      await expect(page).toHaveURL(/\/design\?view=parts$/, { timeout: 30_000 });
      await expect(clear).toHaveCount(0);
      await expect(row.getByRole('searchbox')).toBeFocused();
      await row.getByRole('button', { name: 'My orders' }).click();
      await expect(row.getByRole('button', { name: 'Clear 1' })).toBeVisible();
    });
  });
});

test.describe('the filters of a list, by keyboard', () => {
  test.use(signedInAs('executive'));

  test('shows the whole ring of the keyboard’s place, which stands outside the row', async ({
    page,
  }) => {
    // On a phone the row has room for the ring inside itself.
    test.skip(projectName() !== 'desktop-light', 'The row has no room of its own there.');
    await page.goto('/design?view=parts');
    const row = page.getByRole('search', { name: 'Find orders' });
    const box = await hydrated(row.getByRole('searchbox'));
    const ringOf = async () => {
      const at = await box.boundingBox();
      if (at === null) throw new Error('the box is not drawn');
      // A strip just outside the box's left edge, where only the ring is drawn.
      const clip = { x: at.x - 4, y: at.y + 6, width: 3, height: 12 };
      return page.screenshot({ clip, animations: 'disabled' });
    };
    const without = await ringOf();
    await page.keyboard.press('Tab');
    await box.focus();
    expect((await ringOf()).equals(without)).toBe(false);
  });
});

test.describe('Help by keyboard (N5)', () => {
  test.use(signedInAs('teleCaller'));

  test('shows Close when the focus comes to it, however far the panel is scrolled', async ({
    page,
  }) => {
    test.skip(isPhone(), 'a phone has no such keys');
    await page.setViewportSize({ width: 1280, height: 600 });
    await page.goto('/leads');
    await (await hydrated(page.getByRole('button', { name: 'Help', exact: true }))).click();
    const panel = page.getByRole('dialog', { name: 'Help: Leads' });
    const guide = panel.getByRole('button', { name: 'Get your guide' });
    await guide.focus();
    await panel.evaluate((el) => {
      el.scrollTop = el.scrollHeight;
    });
    const close = panel.getByRole('button', { name: 'Close help' });
    await expect(async () => {
      await page.keyboard.press('Shift+Tab');
      await expect(close).toBeFocused({ timeout: 200 });
    }).toPass();
    await expect(close).toBeInViewport({ ratio: 1 });
    // Nothing of the panel lies over it.
    await close.click();
    await expect(panel).toHaveCount(0);
  });
});

test.describe('help for its reader alone (P9)', () => {
  test.use(signedInAs('fieldEngineer'));

  test('leads a Field Engineer to no screen that is not theirs', async ({ page }) => {
    await page.goto('/projects');
    await expect(page.getByRole('heading', { name: 'Projects', level: 1 })).toBeVisible();
    if (isPhone()) {
      const menu = await openPhoneMenu(page);
      await menu.getByRole('button', { name: 'Help for this screen' }).click();
    } else {
      await (await hydrated(page.getByRole('button', { name: 'Help', exact: true }))).click();
    }
    const panel = page.getByRole('dialog', { name: 'Help: Projects' });
    await expect(panel.getByText('Mark each step done in order.', { exact: false })).toBeVisible();
    await expect(panel.getByRole('link')).toHaveCount(0);
    await expect(
      panel.getByText(/Visit schedule|Project steps|manager and engineers|on hold/),
    ).toHaveCount(0);
  });
});

test.describe('the search box finds Help and what the menu under the name holds (P2)', () => {
  test.use(signedInAs('teleCaller'));

  test('by the words people use', async ({ page }) => {
    await page.goto('/leads');
    const box = await openSearch(page);
    await box.getByRole('combobox').fill('logout');
    await expect(box.getByRole('option').first()).toContainText('Password and devices');
    // A screen that is listed is counted for whoever hears the box, with no record found (N3).
    await expect(box.getByRole('status')).toHaveText('1 match found');
    await box.getByRole('combobox').fill('help');
    await box.getByRole('option', { name: 'Help for this screen' }).click();
    const panel = page.getByRole('dialog', { name: 'Help: Leads' });
    await expect(panel).toBeVisible();
    await page.keyboard.press('Escape');
    await expect(panel).toHaveCount(0);
    await expect(page).toHaveURL(/\/leads$/);
  });
});
