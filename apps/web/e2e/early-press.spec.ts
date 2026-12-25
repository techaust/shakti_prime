import type { Locator, Page, Request } from '@playwright/test';
import {
  accountButton,
  dataGrid,
  expect,
  expectNoAxeViolations,
  hydrated,
  projectName,
  rowOf,
  signedInAs,
  signedOut,
  test,
} from './support/fixtures';
import { holdScripts, holdScriptsInParts } from './support/held-scripts';
import { signInThroughScreens, submitSignIn } from './support/sign-in';
import { E2E_PASSWORD, emailFor } from './support/users';

// A slow or a lost line (docs/08-design-system.md §6). A form pressed before the page's scripts have
// arrived is held, and goes once, with what its boxes hold, when they are here; nothing that was
// typed ever stands in an address. A held press never does what the person no longer wants, nor
// saves what they did not type. And a question that cannot be fetched leaves the page as it is.

const WAITS = 'The page is still loading. What you pressed is done as soon as it is ready.';
const STOPPED = 'Nothing was sent. Press the button again when you are ready.';
const CHANGED =
  'The form changed while the page was loading, so nothing was sent. Look it over, then press the button again.';
const FREED =
  'The page did not load fully, so nothing was sent. Check your signal, then press the button again. If that does not help, refresh the page.';

/** The sentence about a held press, and the button that calls it off. */
const said = (page: Page) => page.locator('[data-early-note] output');
const doNotSend = (page: Page) => page.getByRole('button', { name: 'Do not send' });

/** A made-up person of this run. */
function someone() {
  const digits = `9${String(Math.floor(Math.random() * 1e9)).padStart(9, '0')}`;
  return { name: `Kamla Meena ${digits.slice(-6)}`, phone: digits };
}

/** Every address the browser asks for or tells of from now on, the referrers included. */
function addressesOf(page: Page): () => Promise<string[]> {
  const asked: Request[] = [];
  page.on('request', (request) => asked.push(request));
  return async () => {
    const seen = await Promise.all(
      asked.map(async (request) => [
        request.url(),
        // A request the browser gave up has none.
        (await request.headerValue('referer').catch(() => null)) ?? '',
      ]),
    );
    return [page.url(), ...seen.flat()].map((address) => decodeURIComponent(address));
  };
}

/** The forms sent to our server that hold a word: a page of ours sends them as an action's call. */
function sentWith(page: Page, word: string): Request[] {
  const sent: Request[] = [];
  page.on('request', (request) => {
    if (request.method() === 'POST' && (request.postData() ?? '').includes(word))
      sent.push(request);
  });
  return sent;
}

/**
 * Presses a button again and again, as an impatient person does. A held button is dimmed, and
 * Playwright would wait for it to be free, 20 seconds and one given-up press later.
 */
async function pressAtOnce(button: Locator, times: number): Promise<void> {
  await button.click();
  const first = Date.now();
  for (let press = 1; press < times; press += 1) await button.click({ force: true });
  expect(Date.now() - first).toBeLessThan(10_000);
}

test.describe('a new lead on a slow line', () => {
  test.use(signedInAs('executive'));

  test('is saved once, however often Save is pressed before and after the scripts arrive', async ({
    page,
  }) => {
    test.slow();
    const { name, phone } = someone();
    const addresses = addressesOf(page);
    const sent = sentWith(page, name);
    let answer: () => void = () => undefined;
    const answered = new Promise<void>((resolve) => {
      answer = resolve;
    });
    await page.route('**/leads/new', async (route) => {
      if (route.request().method() === 'POST') await answered;
      await route.continue();
    });
    const letThrough = await holdScripts(page);
    await page.goto('/leads/new', { waitUntil: 'commit' });

    const save = page.getByRole('button', { name: 'Save lead' });
    const nameBox = page.getByLabel('Customer name');
    await page.getByLabel('Company', { exact: true }).selectOption({ label: 'Shakti Supreme' });
    await nameBox.fill(name);
    await page.getByLabel('Mobile number').fill(phone);
    await page.getByLabel('Type of customer').selectOption({ label: 'Farm' });
    await pressAtOnce(save, 3);
    await nameBox.press('Enter');

    // The page stands as it was, with everything typed, and says that the press was heard.
    await expect(save).toHaveAttribute('data-pressed-early', '');
    await expect(nameBox).toHaveValue(name);
    await expect(page).toHaveURL(/\/leads\/new$/);
    expect(sent).toHaveLength(0);

    letThrough();
    // The line of business is the company's, which the page now knows: the form says it is needed.
    await hydrated(save);
    await expect(save).not.toHaveAttribute('data-pressed-early');
    await expect(nameBox).toHaveValue(name);
    await expect(page.getByLabel('Company', { exact: true }).locator('option:checked')).toHaveText(
      'Shakti Supreme',
    );
    await expect.poll(() => sent.length).toBe(1);
    answer();
    await expect(page.getByRole('alert').filter({ hasText: /./ }).first()).toBeVisible();

    await page.getByLabel('Line of business').selectOption({ label: 'Farmer Pumps' });
    await save.click();
    await save.click({ force: true });
    await expect(page).toHaveURL(/\/leads$/);
    expect(sent).toHaveLength(2);

    await page.goto('/customers');
    const box = await hydrated(page.getByRole('searchbox', { name: 'Find a customer' }));
    await box.fill(name);
    await box.press('Enter');
    // Its row names the customer and the person to call, who are the same.
    await expect(rowOf(dataGrid(page, 'Customers'), name)).toHaveCount(1);
    for (const address of await addresses()) {
      expect(address).not.toContain(name.split(' ')[0]);
      expect(address).not.toContain(phone);
    }
  });
});

test.describe('a page whose scripts never come', () => {
  test.use(signedInAs('executive'));

  test('says that the press waits, then frees the button, and no press ever goes by the address', async ({
    page,
  }) => {
    const { name, phone } = someone();
    const addresses = addressesOf(page);
    await page.clock.install();
    await page.route('**/_next/static/**/*.js*', (route) => route.abort());
    await page.goto('/leads/new', { waitUntil: 'commit' });
    const save = page.getByRole('button', { name: 'Save lead' });
    await page.getByLabel('Customer name').fill(name);
    await page.getByLabel('Mobile number').fill(phone);
    for (let press = 0; press < 2; press += 1) {
      await save.click();
      await expect(save).toHaveAttribute('data-pressed-early', '');
      await page.clock.runFor(1_000);
      await expect(said(page)).toContainText(WAITS);
      await page.clock.runFor(19_000);
      await expect(said(page)).toHaveText(FREED);
      await expect(save).not.toHaveAttribute('data-pressed-early');
    }
    // It goes at the next typing.
    await page.getByLabel('Village or town').fill('Chomu');
    await expect(said(page)).toHaveText('');
    await expect(page.getByLabel('Customer name')).toHaveValue(name);
    await expect(page).toHaveURL(/\/leads\/new$/);
    for (const address of await addresses()) {
      expect(address).not.toContain(name.split(' ')[0]);
      expect(address).not.toContain(phone);
    }
  });

  test('sends a visitor who is not signed in nothing of this', async ({
    request,
    playwright,
    baseURL,
  }) => {
    expect(await (await request.get('/leads/new')).text()).toContain('data-pressed-early');
    const visitor = await playwright.request.newContext(signedOut);
    for (const path of ['/', '/privacy', '/sign-in', '/forgot-password', '/set-password']) {
      const answer = await visitor.get(new URL(path, baseURL).href);
      expect(answer.ok()).toBe(true);
      expect(await answer.text()).not.toMatch(/data-pressed-early|formReady/);
    }
    await visitor.dispose();
  });
});

test.describe('a press made long ago', () => {
  test.use(signedInAs('storeManager'));

  test('is not made when the page comes an hour later, as in a phone that slept', async ({
    page,
  }) => {
    const { name, phone } = someone();
    const sent = sentWith(page, name);
    const letThrough = await holdScripts(page);
    await page.goto('/leads/walk-in', { waitUntil: 'commit' });
    const save = page.getByRole('button', { name: 'Save walk-in' });
    await page.getByLabel('Customer name').fill(name);
    await page.getByLabel('Mobile number').fill(phone);
    await page.getByLabel('Interested in').selectOption({ label: 'Farmer Pumps' });
    // A phone that sleeps runs no timer, and its clock goes on.
    await page.evaluate(() => {
      window.setInterval = (() => 1) as unknown as typeof window.setInterval;
      const now = Date.now.bind(Date);
      let slept = 0;
      Date.now = () => now() + slept;
      addEventListener('wake', () => {
        slept = 3_600_000;
      });
    });
    await save.click();
    await expect(save).toHaveAttribute('data-pressed-early', '');
    await page.evaluate(() => dispatchEvent(new Event('wake')));
    letThrough();
    await hydrated(save);
    await expect(said(page)).toHaveText(FREED);
    await page.waitForTimeout(500);
    expect(sent).toHaveLength(0);
    await expect(page.getByLabel('Customer name')).toHaveValue(name);
  });
});

test.describe('a walk-in on a slow line', () => {
  test.use(signedInAs('storeManager'));

  test('is one record, with what the boxes held when the scripts arrived', async ({ page }) => {
    test.slow();
    const { name, phone } = someone();
    const addresses = addressesOf(page);
    const sent = sentWith(page, name);
    const letThrough = await holdScripts(page);
    await page.goto('/leads/walk-in', { waitUntil: 'commit' });
    const nameBox = page.getByLabel('Customer name');
    const save = page.getByRole('button', { name: 'Save walk-in' });
    await nameBox.fill(name);
    await page.getByLabel('Mobile number').fill(phone);
    await page.getByLabel('Interested in').selectOption({ label: 'Farmer Pumps' });
    await pressAtOnce(save, 2);
    // Typed after the press, and before the page could send it.
    await page.getByLabel('Village or town').fill('Chomu');
    expect(sent).toHaveLength(0);
    letThrough();
    await expect(
      page.getByText(`Walk-in saved for ${name}. The form is ready for the next customer.`),
    ).toBeVisible();
    await expect(nameBox).toHaveValue('');
    expect(sent).toHaveLength(1);
    expect(sent[0]?.postData()).toContain('Chomu');
    for (const address of await addresses()) {
      expect(address).not.toContain(name.split(' ')[0]);
      expect(address).not.toContain(phone);
    }
  });
});

test.describe('a search on a slow line', () => {
  test.use(signedInAs('executive'));

  test('is made once the page is ready, and its words stay out of the address', async ({
    page,
  }) => {
    const addresses = addressesOf(page);
    const letThrough = await holdScripts(page);
    await page.goto('/customers', { waitUntil: 'commit' });
    const box = page.getByRole('searchbox', { name: 'Find a customer' });
    await box.fill('Nobody Of This Name');
    await box.press('Enter');
    await expect(page).toHaveURL(/\/customers$/);
    letThrough();
    await expect(page.getByRole('button', { name: 'Show all' })).toBeVisible();
    await expect(box).toHaveValue('Nobody Of This Name');
    for (const address of await addresses()) expect(address).not.toContain('Nobody');
  });
});

test.describe('sign-in on a slow line', () => {
  test.use(signedOut);

  test('keeps the email typed before the scripts when the password is refused', async ({
    page,
  }) => {
    const letThrough = await holdScripts(page);
    await page.goto('/sign-in', { waitUntil: 'commit' });
    const email = page.getByLabel('Email');
    await email.fill('nobody.here@example.com');
    await page.getByLabel('Password', { exact: true }).fill('not the right password at all');
    letThrough();
    await (await hydrated(page.getByRole('button', { name: 'Sign in' }))).click();
    await expect(
      page.getByRole('alert').filter({ hasText: "That email and password don't match" }),
    ).toBeVisible();
    await expect(email).toHaveValue('nobody.here@example.com');
  });
});

test.describe('a question with no signal', () => {
  test.use(signedInAs('executive'));

  test('does not open, says so, leaves the page, and opens at the next press with a signal', async ({
    page,
    context,
  }) => {
    await page.goto('/knowledge');
    const add = await hydrated(page.getByRole('button', { name: 'Add a file' }));
    // The message's own code comes once the page is idle.
    await page.waitForLoadState('networkidle');
    const said = page.getByText(
      'The question did not open. Check your signal and try again. If that does not help, refresh the page.',
    );

    await context.setOffline(true);
    await add.click();
    await expect(said).toBeVisible();
    await expect(page.getByRole('heading', { name: 'Knowledge', level: 1 })).toBeVisible();
    await expect(page.getByRole('dialog')).toHaveCount(0);
    await expect(add).toBeFocused();
    // Asked again without a signal, it is given up again, and only then does the signal come back.
    await add.click();
    await expect(page.getByText('The question is opening')).toHaveCount(0);
    await expect(page.getByRole('heading', { name: 'Knowledge', level: 1 })).toBeVisible();

    await context.setOffline(false);
    await add.click();
    await expect(
      page.getByRole('dialog').getByRole('heading', { name: 'Add a file to the Knowledge Vault' }),
    ).toBeVisible();
  });
});

/** Fills New lead as far as a held press needs; the page's code may still be on its way. */
async function fillNewLead(page: Page, who: { name: string; phone: string }): Promise<Locator> {
  await page.getByLabel('Customer name').fill(who.name);
  await page.getByLabel('Mobile number').fill(who.phone);
  await page.getByLabel('Type of customer').selectOption({ label: 'Farm' });
  return page.getByRole('button', { name: 'Save lead' });
}

/** How many customers have this name; a page of its own, so that it touches nothing under test. */
async function customersNamed(page: Page, name: string): Promise<number> {
  const fresh = await page.context().newPage();
  await fresh.goto('/customers');
  const box = await hydrated(fresh.getByRole('searchbox', { name: 'Find a customer' }));
  await box.fill(name);
  await box.press('Enter');
  await expect(fresh.getByRole('button', { name: 'Show all' })).toBeVisible();
  await expect(fresh.getByRole('main')).not.toHaveAttribute('aria-busy', 'true');
  const rows = rowOf(dataGrid(fresh, 'Customers'), name);
  // A list still being read holds other people; the search is over when only this name is left.
  await expect
    .poll(async () => {
      const all = await dataGrid(fresh, 'Customers').getByRole('link').count();
      return all <= 2;
    })
    .toBe(true);
  const found = await rows.count();
  await fresh.close();
  return found;
}

test.describe('a box changed while the page takes over', () => {
  test.use(signedInAs('storeManager'));

  test('counts as it then stands: a village emptied, a choice set back', async ({ page }) => {
    test.slow();
    const { name, phone } = someone();
    const sent = sentWith(page, name);
    const parts = await holdScriptsInParts(page);
    await page.goto('/leads/walk-in', { waitUntil: 'commit' });
    const save = page.getByRole('button', { name: 'Save walk-in' });
    const village = page.getByLabel('Village or town');
    const interest = page.getByLabel('Interested in');
    await page.getByLabel('Customer name').fill(name);
    await page.getByLabel('Mobile number').fill(phone);
    await village.fill('Chomu');
    await interest.selectOption({ label: 'Farmer Pumps' });
    await save.click();
    await expect(save).toHaveAttribute('data-pressed-early', '');

    // React has the page and not yet the form: it keeps what is typed there from the page.
    parts.shell();
    await hydrated(page.locator('[data-shell] header'));
    expect(await isReady(save)).toBe(false);
    await village.fill('');
    await interest.selectOption({ label: 'Choose one' });
    parts.form();
    await hydrated(save);
    await expect(save).not.toHaveAttribute('data-pressed-early');
    // The form asks for the choice that was taken back: its press was made with that, and saved nothing.
    await expect(interest).toHaveValue('');
    await expect(village).toHaveValue('');
    await expect(interest).toHaveAttribute('aria-invalid', 'true');
    await expect(page.getByText('Walk-in saved')).toHaveCount(0);
    expect(sent).toHaveLength(1);

    await interest.selectOption({ label: 'Farmer Pumps' });
    await save.click();
    await expect(page.getByText(`Walk-in saved for ${name}.`)).toBeVisible();
    expect(sent).toHaveLength(2);
    for (const request of sent) expect(request.postData()).not.toContain('Chomu');
  });

  test('waits for the end of the word that is typed as the form gets ready', async ({ page }) => {
    test.slow();
    const { name, phone } = someone();
    const sent = sentWith(page, phone);
    const parts = await holdScriptsInParts(page);
    await page.goto('/leads/walk-in', { waitUntil: 'commit' });
    const save = page.getByRole('button', { name: 'Save walk-in' });
    const nameBox = page.getByLabel('Customer name');
    await nameBox.fill('Kamal Mina');
    await page.getByLabel('Mobile number').fill(phone);
    await page.getByLabel('Interested in').selectOption({ label: 'Farmer Pumps' });
    await save.click();
    // The name is wrong: it is typed again while the page still loads, and on as it gets ready.
    parts.shell();
    await hydrated(page.locator('[data-shell] header'));
    await nameBox.press('ControlOrMeta+a');
    await nameBox.pressSequentially(name.slice(0, 7), { delay: 100 });
    expect(await isReady(save)).toBe(false);
    parts.form();
    await expect.poll(() => isReady(save)).toBe(true);
    await nameBox.pressSequentially(name.slice(7), { delay: 200 });
    await expect(
      page.getByText(`Walk-in saved for ${name}. The form is ready for the next customer.`),
    ).toBeVisible();
    await expect(nameBox).toHaveValue('');
    expect(sent).toHaveLength(1);
    expect(sent[0]?.postData()).toContain(name);
  });

  test('by the browser before the press, without a word, goes with the rest', async ({ page }) => {
    test.slow();
    const { name, phone } = someone();
    const sent = sentWith(page, name);
    const letThrough = await holdScripts(page);
    await page.goto('/leads/walk-in', { waitUntil: 'commit' });
    const save = page.getByRole('button', { name: 'Save walk-in' });
    const number = page.getByLabel('Mobile number');
    const interest = page.getByLabel('Interested in');
    await page.getByLabel('Customer name').fill(name);
    // As a browser may that knows the person's boxes, or brings a page back: no event tells of it.
    await number.evaluate((box: HTMLInputElement, value) => {
      box.value = value;
    }, phone);
    await interest.evaluate((box: HTMLSelectElement) => {
      const line = [...box.options].find((option) => option.label === 'Farmer Pumps');
      box.value = line?.value ?? '';
    });
    await save.click();
    letThrough();
    await expect(page.getByText(`Walk-in saved for ${name}.`)).toBeVisible();
    expect(sent).toHaveLength(1);
    expect(sent[0]?.postData()).toContain(phone);
  });

  test('by the page itself stops the press, which asks for another look', async ({ page }) => {
    const { name, phone } = someone();
    const sent = sentWith(page, name);
    const letThrough = await holdScripts(page);
    await page.goto('/leads/walk-in', { waitUntil: 'commit' });
    const save = page.getByRole('button', { name: 'Save walk-in' });
    const number = page.getByLabel('Mobile number');
    await page.getByLabel('Customer name').fill(name);
    await number.fill(phone);
    await page.getByLabel('Interested in').selectOption({ label: 'Farmer Pumps' });
    await save.click();
    // Nobody typed this: a page that puts a number of its own in the box says no word of it.
    await number.evaluate((box: HTMLInputElement) => {
      box.value = '9800000000';
    });
    letThrough();
    await hydrated(save);
    await expect(said(page)).toHaveText(CHANGED);
    await expect(doNotSend(page)).toHaveCount(0);
    expect(sent).toHaveLength(0);
    await number.fill(phone);
    await expect(said(page)).toHaveText('');
    await save.click();
    await expect(page.getByText(`Walk-in saved for ${name}.`)).toBeVisible();
    expect(sent).toHaveLength(1);
    expect(sent[0]?.postData()).toContain(phone);
  });
});

/** Whether React has taken over an element. */
const isReady = (locator: Locator) =>
  locator.evaluate((el) => Object.keys(el).some((key) => key.startsWith('__reactProps$')));

test.describe('a press that waits when the person goes elsewhere', () => {
  // A person of one company, whose form has its lines of business from the start.
  test.use(signedInAs('teleCaller'));

  const WAYS: readonly { how: string; next: string; go: (page: Page) => Promise<void> }[] = [
    {
      how: 'by Cancel',
      next: '/leads',
      go: (page) => page.getByRole('link', { name: 'Cancel' }).click(),
    },
    {
      how: 'by the menu',
      next: '/orders',
      go: (page) =>
        page
          .locator('nav a[href="/orders"], nav a[href="/home"]')
          .filter({ visible: true })
          .last()
          .click(),
    },
    {
      how: 'to another address',
      next: '/targets',
      go: async (page) => {
        await page.goto('/targets');
      },
    },
    {
      how: 'by Back',
      next: '/customers',
      go: async (page) => {
        await page.goBack();
      },
    },
  ];

  for (const { how, next, go } of WAYS)
    test(`is never made: ${how}`, async ({ page }) => {
      test.slow();
      const who = someone();
      const sent = sentWith(page, who.name);
      if (how === 'by Back') await page.goto(next);
      const letThrough = await holdScripts(page);
      await page.goto('/leads/new', { waitUntil: 'commit' });
      const save = await fillNewLead(page, who);
      // All of it is there, so that nothing but the leaving stops it.
      await page.getByLabel('Line of business').selectOption({ label: 'Farmer Pumps' });
      await save.click();
      await expect(save).toHaveAttribute('data-pressed-early', '');

      // The next page takes its time on the same slow line, and this one gets ready meanwhile.
      // The browser answers no question about a page that is being left, so the page tells itself.
      const ready = page.waitForEvent('console', {
        predicate: (message) => message.text() === 'the form is ready',
        timeout: 30_000,
      });
      await save.evaluate((button) => {
        const look = setInterval(() => {
          if (!Object.keys(button).some((key) => key.startsWith('__reactProps$'))) return;
          clearInterval(look);
          // Time for a press that waits to be made.
          setTimeout(() => {
            console.warn('the form is ready');
          }, 500);
        }, 50);
      });
      let arrive: () => void = () => undefined;
      const arrived = new Promise<void>((resolve) => {
        arrive = resolve;
      });
      const asked = page.waitForRequest((request) => request.resourceType() === 'document');
      await page.route(
        (url) => /^\/(leads|orders|home|targets|customers)$/.test(url.pathname),
        async (route) => {
          await arrived;
          await route.continue();
        },
      );
      const gone = go(page);
      await asked;
      letThrough();
      await ready;
      arrive();
      await gone;
      await expect(page).not.toHaveURL(/\/leads\/new$/);
      expect(sent).toHaveLength(0);
      expect(await customersNamed(page, who.name)).toBe(0);
    });

  for (const how of [
    'Escape',
    'Do not send',
    'Enter on "Do not send"',
    'Escape from "Do not send"',
  ])
    test(`is never made after ${how}, and the page says so`, async ({ page }) => {
      test.slow();
      const who = someone();
      const sent = sentWith(page, who.name);
      const letThrough = await holdScripts(page);
      await page.goto('/leads/new', { waitUntil: 'commit' });
      const save = await fillNewLead(page, who);
      await save.click();
      await expect(said(page)).toContainText(WAITS);
      // With the keyboard alone, the focus never falls back to the start of the page.
      if (how.includes('"')) await doNotSend(page).focus();
      if (how === 'Do not send') await doNotSend(page).click();
      else await page.keyboard.press(how.split(' ')[0] ?? '');
      await expect(said(page)).toHaveText(STOPPED);
      await expect(save).not.toHaveAttribute('data-pressed-early');
      await expect(save).toBeFocused();
      await expect(doNotSend(page)).toHaveCount(0);
      letThrough();
      await hydrated(save);
      await page.waitForTimeout(500);
      expect(sent).toHaveLength(0);
      await expect(page.getByLabel('Customer name')).toHaveValue(who.name);
      // The next press is a normal one.
      await save.click();
      await expect.poll(() => sent.length).toBe(1);
      await expect(said(page)).toHaveText('');
    });

  test('leaves Escape to a menu when nothing waits', async ({ page }) => {
    await page.goto('/leads/new');
    const search = await hydrated(page.getByRole('button', { name: /^Search/ }).first());
    await search.click();
    const dialog = page.getByRole('dialog');
    await expect(dialog).toBeVisible();
    await page.keyboard.press('Escape');
    await expect(dialog).toHaveCount(0);
    await expect(page.locator('[data-early-note]')).toHaveCount(0);
  });
});

/** A page of our own around the script the staff pages carry, for forms that no page has. */
async function scriptPage(page: Page, body: string): Promise<void> {
  const html = await (await page.request.get('/leads/new')).text();
  const script = /<script[^>]*>(\(function[^<]*data-pressed-early[^<]*)<\/script>/.exec(html)?.[1];
  expect(script, "the staff page's first script").toBeDefined();
  await page.route('**/early-press-forms**', (route) =>
    route.fulfill({
      contentType: 'text/html',
      body: `<!doctype html><title>Forms</title><body><script>${script ?? ''}</script>${body}`,
    }),
  );
  await page.goto('/early-press-forms');
}

test.describe('the script by itself', () => {
  test.use(signedInAs('executive'));

  test('frees a press in its time, though another form is sent meanwhile, and never makes it after', async ({
    page,
  }) => {
    await page.clock.install();
    await scriptPage(
      page,
      `<form id="waits"><input name="name"><button>Save</button></form>
       <form id="here"><input name="q"><button>Find</button></form>
       <script>
         for (const id of ['waits', 'here'])
           document.getElementById(id).addEventListener('submit', (event) => {
             if (id === 'waits' && !window.arrived) return;
             event.preventDefault();
             document.body.append(id + ' was sent. ');
           });
       </script>`,
    );
    const save = page.getByRole('button', { name: 'Save' });
    await page.locator('[name="name"]').fill('Kamla');
    await save.click();
    await page.clock.runFor(2_000);
    await page.getByRole('button', { name: 'Find' }).click();
    await expect(page.getByText('here was sent.')).toBeVisible();
    await expect(save).toHaveAttribute('data-pressed-early', '');
    await expect(said(page)).toContainText(WAITS);
    await page.clock.runFor(18_000);
    await expect(save).not.toHaveAttribute('data-pressed-early');
    await expect(said(page)).toHaveText(FREED);
    await save.evaluate((button) => {
      (window as { arrived?: boolean }).arrived = true;
      window.formReady?.(button);
    });
    await page.clock.runFor(1_000);
    await expect(page.getByText('waits was sent.')).toHaveCount(0);
  });

  test('waits while somebody types in the box of another form', async ({ page }) => {
    await scriptPage(
      page,
      `<form id="waits"><input name="name"><button>Save</button></form>
       <form id="here"><input name="q"><button>Find</button></form>
       <script>
         document.getElementById('waits').addEventListener('submit', (event) => {
           if (!window.arrived) return;
           event.preventDefault();
           document.body.append('Saved while the other box held "' + document.querySelector('[name=q]').value + '".');
         });
       </script>`,
    );
    await page.locator('[name="name"]').fill('Kamla');
    const save = page.getByRole('button', { name: 'Save' });
    await save.click();
    const other = page.locator('[name="q"]');
    await other.pressSequentially('Chomu ', { delay: 50 });
    await save.evaluate((button) => {
      (window as { arrived?: boolean }).arrived = true;
      window.formReady?.(button);
    });
    await other.pressSequentially('near the old well', { delay: 150 });
    await expect(
      page.getByText('Saved while the other box held "Chomu near the old well".'),
    ).toBeVisible();
    await expect(other).toBeFocused();
  });

  test("holds a form whose boxes are named like a form's own words", async ({ page }) => {
    const NAMES = [
      ...['elements', 'getAttribute', 'setAttribute', 'removeAttribute', 'closest', 'method'],
      ...['action', 'requestSubmit', 'submit', 'getBoundingClientRect', 'style', 'isConnected'],
    ];
    await scriptPage(
      page,
      `<form><input name="name">${NAMES.map((name) => `<input name="${name}">`).join('')}
         <button>Save</button></form>`,
    );
    const addresses = addressesOf(page);
    // By the keyboard: the browser's own tools stumble over such a form as the script did.
    await page.evaluate(() => {
      document.querySelector<HTMLElement>('[name="name"]')?.focus();
    });
    await page.keyboard.type('Kamla');
    await page.keyboard.press('Enter');
    const words = () => page.evaluate(() => document.body.textContent);
    await expect.poll(words).toContain(WAITS);
    // And it is made, once, when the form's code is here.
    await page.evaluate(() => {
      const button = document.querySelector('form button');
      addEventListener(
        'submit',
        (event) => {
          if (event.defaultPrevented) return;
          event.preventDefault();
          document.body.append('It was sent.');
        },
        true,
      );
      window.formReady?.(button);
    });
    await expect.poll(words).toMatch(/^(?!.*It was sent.*It was sent).*It was sent/s);
    for (const address of await addresses()) expect(address).not.toContain('Kamla');
  });
});

test.describe('the sentence of a press that waits', () => {
  test.use(signedInAs('executive'));

  /** What of the page's boxes and buttons lies under the sentence. */
  const coveredBy = (page: Page) =>
    page.evaluate(() => {
      const note = document.querySelector('[data-early-note]');
      if (note === null) return ['no sentence'];
      const at = note.getBoundingClientRect();
      return [...document.querySelectorAll<HTMLElement>('main :is(input,select,textarea,button,a)')]
        .filter((el) => {
          const box = el.getBoundingClientRect();
          return (
            box.width > 0 &&
            el.getAttribute('type') !== 'hidden' &&
            box.left < at.right &&
            box.right > at.left &&
            box.top < at.bottom &&
            box.bottom > at.top
          );
        })
        .map((el) => el.outerHTML.slice(0, 120));
    });

  test('never takes the page away from the box one types in', async ({ page }) => {
    await holdScripts(page);
    // The form is longer than the screen, as on a small phone with its keyboard open.
    await page.setViewportSize({ width: 400, height: 420 });
    await page.goto('/leads/new', { waitUntil: 'commit' });
    const nameBox = page.getByLabel('Customer name');
    await nameBox.fill('Kamla');
    await page.getByRole('button', { name: 'Save lead' }).click();
    await nameBox.click();
    const stands = () => page.evaluate(() => scrollY);
    const before = await stands();
    await expect(said(page)).toContainText(WAITS);
    await page.waitForTimeout(300);
    await expect(page.locator('[data-early-note]')).not.toBeInViewport();
    expect(await stands()).toBe(before);
    await expect(nameBox).toBeInViewport();
    // Who has left the boxes is shown what became of the press.
    await page.getByRole('button', { name: 'Save lead' }).focus();
    await page.keyboard.press('Escape');
    await expect(said(page)).toHaveText(STOPPED);
    await expect(page.locator('[data-early-note]')).toBeInViewport({ ratio: 1 });
  });

  const PAGES = [
    { address: '/leads/new', box: 'input[name="name"]', pressed: true },
    { address: '/leads/walk-in', box: 'input[name="name"]', pressed: true },
    { address: '/customers', box: 'input[type="search"]', pressed: false },
    { address: '/settings/profile', box: '#dial-phone input', pressed: true },
  ] as const;
  for (const { address, box, pressed } of PAGES)
    test(`stands clear of every box and is read as it stands: ${address}`, async ({ page }) => {
      test.slow();
      await holdScripts(page);
      for (const [width, text] of [
        [undefined, '100%'],
        [400, '100%'],
        [320, '100%'],
        [400, '200%'],
      ] as const) {
        if (width !== undefined) await page.setViewportSize({ width, height: 860 });
        await page.goto(address, { waitUntil: 'commit' });
        const first = page.locator(box).first();
        await first.waitFor();
        await page.addStyleTag({ content: `html { font-size: ${text} }` });
        // With letters twice the size the profile is wider than a phone by itself, before any press.
        const wider = () =>
          page.evaluate(
            () => document.documentElement.scrollWidth - document.documentElement.clientWidth,
          );
        const before = await wider();
        await first.fill('98000 00191');
        if (pressed)
          await first.locator('xpath=ancestor::form').locator('button[type="submit"]').click();
        else await first.press('Enter');
        await expect(said(page)).toContainText(WAITS);
        const where = `${address} at ${String(width)}, ${text}`;
        expect(await coveredBy(page), where).toEqual([]);
        await expect(page.locator('[data-early-note]'), where).toBeInViewport({ ratio: 1 });
        // Escape is named to whoever has a keyboard; a finger has the button.
        const keys = page.getByText('Press Escape to stop.');
        if (projectName() === 'phone') await expect(keys).toBeHidden();
        else await expect(keys).toBeVisible();
        const stop = await doNotSend(page).boundingBox();
        if (projectName() === 'phone') expect(stop?.height).toBeGreaterThanOrEqual(44);
        expect(await wider(), where).toBe(before);
        if (text === '100%') await expectNoAxeViolations(page);
        await page.keyboard.press('Escape');
        await expect(said(page)).toHaveText(STOPPED);
        expect(await coveredBy(page), where).toEqual([]);
      }
    });
});

// One person per project, whose password this changes: the seed sets it again, a retry does not.
test.describe('the profile on a slow line', () => {
  test.use(signedOut);
  test.describe.configure({ mode: 'serial', retries: 0 });

  /** Checking a password is capped per address, so each journey has one of its own. */
  const signIn = async (page: Page) => {
    const octet = () => String(1 + Math.floor(Math.random() * 250));
    await page.setExtraHTTPHeaders({ 'x-forwarded-for': `10.${octet()}.${octet()}.${octet()}` });
    await signInThroughScreens(page, emailFor(`team-leaver-${projectName()}`));
  };

  /** A number is one person's in a company, so each project has its own; new at every run. */
  const NEW_NUMBER = String(100 + Math.floor(Math.random() * 900));
  const newNumber = () =>
    `98000 ${{ 'desktop-light': '01', 'desktop-dark': '02', phone: '03' }[projectName()]}${NEW_NUMBER}`;

  test('saves the phone number typed as the page takes over, not the one before', async ({
    page,
  }) => {
    test.slow();
    await signIn(page);
    const parts = await holdScriptsInParts(page);
    await page.goto('/settings/profile', { waitUntil: 'commit' });
    const section = page.locator('#dial-phone');
    const number = section.getByLabel('Your phone number');
    const save = section.getByRole('button', { name: 'Save' });
    parts.shell();
    await hydrated(page.locator('[data-shell] header'));
    expect(await isReady(save)).toBe(false);
    await number.fill(newNumber());
    await save.click();
    await expect(save).toHaveAttribute('data-pressed-early', '');
    parts.form();
    await expect(page.getByText('Your phone for calls is saved.')).toBeVisible();
    await expect(number).toHaveValue(`+91 ${newNumber()}`);
    await page.unrouteAll({ behavior: 'ignoreErrors' });
    await page.reload();
    await expect(number).toHaveValue(`+91 ${newNumber()}`);
  });

  // This person's own colours, which no picture shows.
  test('saves nothing once the person turned to the menu to change the colours', async ({
    page,
  }) => {
    test.slow();
    await signIn(page);
    const who = someone();
    const sent = sentWith(page, who.name);
    const parts = await holdScriptsInParts(page);
    await page.goto('/leads/new', { waitUntil: 'commit' });
    const save = await fillNewLead(page, who);
    await page.getByLabel('Line of business').selectOption({ label: 'Farmer Pumps' });
    await save.click();
    await expect(said(page)).toContainText(WAITS);
    parts.shell();
    await hydrated(page.locator('[data-shell] header'));
    // The menu itself opens only once the page's part is here; the press for it is heard at once.
    await page
      .getByRole('button', { name: projectName() === 'phone' ? 'Menu' : /^Your account: / })
      .filter({ visible: true })
      .click();
    await expect(said(page)).toHaveText(STOPPED);
    expect(await isReady(save)).toBe(false);
    parts.form();
    await expect.poll(() => isReady(save)).toBe(true);
    await (await accountButton(page)).click();
    await page.getByRole('menuitemradio', { name: 'Dark' }).click();
    await expect(page.locator('html')).toHaveAttribute('data-theme', 'dark');
    // Behind the open menu the page is hidden from a screen reader, so it is asked by its marks.
    await expect(page.locator('[data-pressed-early]')).toHaveCount(0);
    await expect(said(page)).toHaveText(STOPPED);
    await expect(page.locator('input[name="name"]')).toHaveValue(who.name);
    expect(sent).toHaveLength(0);
    expect(await customersNamed(page, who.name)).toBe(0);
  });

  test('changes the password once, however often it is pressed, and keeps the person signed in', async ({
    page,
    browser,
  }) => {
    test.slow();
    await signIn(page);
    const letThrough = await holdScripts(page);
    await page.goto('/settings/profile', { waitUntil: 'commit' });
    const posts: Request[] = [];
    page.on('request', (request) => {
      if (request.method() === 'POST' && request.url().includes('/settings/profile'))
        posts.push(request);
    });
    const change = page.locator('#change-password');
    const next = 'kharif sowing 2027 canal';
    await change.getByLabel('Current password', { exact: true }).fill(E2E_PASSWORD);
    await change.getByLabel('New password', { exact: true }).fill(next);
    await change.getByLabel('Type the new password again', { exact: true }).fill(next);
    const button = change.getByRole('button', { name: 'Change password' });
    await pressAtOnce(button, 2);
    await expect(button).toHaveAttribute('data-pressed-early', '');
    letThrough();

    // The change ends the sign-in it was made with, so the page is read again; it is their own page.
    await expect.poll(() => posts.length).toBe(1);
    const answer = await posts[0]?.response();
    expect(answer?.status()).toBe(200);
    // Time for the pages it goes through on the way there.
    await page.waitForTimeout(2_000);
    await expect(page).toHaveURL(/\/settings\/profile$/);
    await expect(change).toBeVisible();
    await page.goto('/home');
    await expect(page).toHaveURL(/\/home$/);
    expect(posts).toHaveLength(1);
    // And it is the new password that opens the door.
    const elsewhere = await browser.newContext();
    const door = await elsewhere.newPage();
    await submitSignIn(door, emailFor(`team-leaver-${projectName()}`), next);
    await door.waitForURL('**/home');
    await elsewhere.close();
  });
});

test.describe('a question that closes', () => {
  test.use(signedInAs('executive'));

  for (const { address, button } of [
    { address: '/knowledge', button: 'Add a file' },
    { address: '/knowledge/playbook', button: 'New rule' },
    { address: '/settings/lenders', button: 'Add lender' },
  ])
    test(`gives the focus back to its button: ${address}`, async ({ page }) => {
      await page.goto(address);
      const open = await hydrated(page.getByRole('button', { name: button }));
      // Fetched the first time, here the second time.
      for (const way of ['Escape', 'Cancel']) {
        await open.focus();
        await page.keyboard.press('Enter');
        const dialog = page.getByRole('dialog');
        await expect(dialog).toBeVisible();
        if (way === 'Escape') await page.keyboard.press('Escape');
        else await dialog.getByRole('button', { name: 'Cancel' }).click();
        await expect(dialog).toHaveCount(0);
        await expect(open).toBeFocused();
      }
    });

  test.describe('of a company whose vault holds a file', () => {
    test.use(signedInAs('snapshotExecutive'));

    test('comes alone: another one asked with the keyboard meanwhile is left out', async ({
      page,
    }) => {
      // Two questions of one page that know nothing of each other.
      await page.goto('/knowledge');
      const first = await hydrated(page.getByRole('button', { name: 'Add a file' }));
      const second = await hydrated(page.getByRole('button', { name: 'Archive' }).first());
      await page.waitForLoadState('networkidle');
      const letThrough = await holdScripts(page);
      await first.focus();
      await page.keyboard.press('Enter');
      await expect(page.getByText('The question is opening')).toHaveCount(1);
      await second.focus();
      await page.keyboard.press('Enter');
      await expect(page.getByText('The question is opening')).toHaveCount(1);
      letThrough();
      const dialog = page.getByRole('dialog', { includeHidden: true });
      await expect(dialog).toHaveCount(1);
      await page.waitForTimeout(500);
      await expect(dialog).toHaveCount(1);
      await expect(
        page.getByRole('heading', { name: 'Add a file to the Knowledge Vault' }),
      ).toBeVisible();
    });
  });
});
