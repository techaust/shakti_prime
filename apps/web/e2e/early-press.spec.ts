import type { Page, Request } from '@playwright/test';
import { dataGrid, expect, hydrated, rowOf, signedInAs, signedOut, test } from './support/fixtures';
import { holdScripts } from './support/held-scripts';

// A slow or a lost line (docs/08-design-system.md §6). A form pressed before the page's scripts have
// arrived is held, and goes once, with what its boxes hold, when they are here; nothing that was
// typed ever stands in an address. And a question that cannot be fetched leaves the page as it is.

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
    for (let press = 0; press < 3; press += 1) await save.click();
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
      await expect(page.getByRole('status')).toHaveText(
        'The page is still loading. What you pressed is done as soon as it is ready.',
      );
      await page.clock.runFor(19_000);
      await expect(page.getByRole('status')).toHaveText(
        'The page did not load fully, so nothing was sent. Check your signal, then press the button again. If that does not help, refresh the page.',
      );
      await expect(save).not.toHaveAttribute('data-pressed-early');
    }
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
    const visitor = await playwright.request.newContext({
      baseURL,
      storageState: signedOut.storageState,
    });
    for (const path of ['/', '/privacy', '/sign-in', '/forgot-password', '/set-password']) {
      const answer = await visitor.get(path);
      expect(answer.ok()).toBe(true);
      expect(await answer.text()).not.toMatch(/data-pressed-early|formReady/);
    }
    await visitor.dispose();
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
    await save.click();
    await save.click();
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
    const said = page.getByText('The question did not open. Check your signal and try again.');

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
