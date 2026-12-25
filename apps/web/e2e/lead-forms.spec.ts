import type { Locator, Page } from '@playwright/test';
import { browserHistory } from './support/browser-history';
import { callingHours, setClocks } from './support/clock';
import {
  accountButton,
  expect,
  expectNoAxeViolations,
  hydrated,
  projectName,
  signedInAs,
  test,
} from './support/fixtures';
import { openLead } from './support/lead-work';
import { saveButton } from './support/new-lead';
import { WHATSAPP } from './support/users';

// The forms of the leads area ask before what was typed is lost (docs/runs/phase7/vs-leads.md, the
// lead's note of 24-12-2026): by a link, Back, another company and Sign out, and by another part
// of the same lead. Nobody leaves here but once, so the sign-ins of the other journeys stand.

const question = (page: Page) => page.getByRole('dialog', { name: 'Leave without saving?' });

async function keep(page: Page, box: Locator, words: string): Promise<void> {
  await expect(question(page)).toBeVisible();
  await question(page).getByRole('button', { name: 'Keep editing' }).click();
  await expect(question(page)).toHaveCount(0);
  await expect(box).toHaveValue(words);
}

for (const form of [
  { path: '/leads/new', title: 'New lead' },
  { path: '/leads/walk-in', title: 'New lead at the counter' },
]) {
  test.describe(`${form.title}, half filled`, () => {
    // An Executive of the four companies, who has the choice of company in the top bar.
    test.use(signedInAs('executive'));

    test('is asked about before a link, Back, another company or Sign out leaves it', async ({
      page,
    }) => {
      test.slow();
      await page.goto('/leads');
      await (
        await hydrated(page.getByRole('main').locator(`a[href="${form.path}"]`).first())
      ).click();
      await expect(page.getByRole('heading', { name: form.title, level: 1 })).toBeVisible();
      const name = await hydrated(page.getByLabel('Customer name'));
      const words = 'Kamla Devi Meena';

      // Typed and taken out again, nothing is lost and nothing is asked.
      await name.fill(words);
      await name.fill('');
      // The page hears it a moment after the box: until then the browser too would ask.
      await expect
        .poll(() =>
          page.evaluate(() => {
            const leaving = new Event('beforeunload', { cancelable: true });
            window.dispatchEvent(leaving);
            return leaving.defaultPrevented;
          }),
        )
        .toBe(false);
      await browserHistory(page).then((history) => history.back());
      await expect(page).toHaveURL(/\/leads$/);
      await page.goForward();
      await (await hydrated(name)).fill(words);

      const link = page.getByRole('link', { name: 'Leads', exact: true }).filter({ visible: true });
      await link.first().click();
      await expect(question(page)).toBeVisible();
      await expectNoAxeViolations(page);
      await keep(page, name, words);

      await browserHistory(page).then((history) => history.back());
      await keep(page, name, words);

      await page.getByRole('button', { name: /Choose a company$/ }).click();
      await page.getByRole('menuitemradio', { name: 'RCREF' }).click();
      await keep(page, name, words);

      await (await accountButton(page)).click();
      await page.getByRole('menuitem', { name: 'Sign out' }).click();
      await keep(page, name, words);

      await link.first().click();
      await question(page).getByRole('button', { name: 'Leave', exact: true }).click();
      await expect(page).toHaveURL(/\/leads$/);
    });
  });
}

/** Keeps the page's scripts back, as a slow line does, until they are let through. */
async function holdScripts(page: Page): Promise<() => void> {
  let letThrough: () => void = () => undefined;
  const held = new Promise<void>((resolve) => {
    letThrough = resolve;
  });
  await page.route('**/_next/static/**/*.js', async (route) => {
    await held;
    await route.continue();
  });
  return letThrough;
}

for (const form of [
  { path: '/leads/new', title: 'New lead' },
  { path: '/leads/walk-in', title: 'New lead at the counter' },
]) {
  test.describe(`${form.title}, on a slow line`, () => {
    test.use(signedInAs('executive'));

    test('goes by what was chosen and typed before its scripts arrived', async ({ page }) => {
      test.slow();
      const letThrough = await holdScripts(page);
      await page.goto(form.path, { waitUntil: 'commit' });
      const company = page.getByLabel('Company', { exact: true });
      const name = page.getByLabel('Customer name');
      await company.selectOption({ label: 'Shakti Motor Pumps' });
      await name.fill('Kamla Devi Meena');
      letThrough();

      await hydrated(company);
      const wants = page.getByRole('group', { name: 'What do they want?' });
      await expect(wants.getByRole('radio', { name: 'Residential Rooftop' })).toHaveCount(1);
      await expect(company.locator('option:checked')).toHaveText('Shakti Motor Pumps');
      await expect(name).toHaveValue('Kamla Devi Meena');
      // The person is left where they were typing, and what they typed is asked about.
      await expect(name).toBeFocused();
      await page
        .getByRole('link', { name: 'Leads', exact: true })
        .filter({ visible: true })
        .first()
        .click();
      await keep(page, name, 'Kamla Devi Meena');
    });

    test('puts no name and no number in an address when Save is pressed before then', async ({
      page,
    }) => {
      const words = { name: 'Kamla Devi Meena', phone: '98765 40199' };
      const letThrough = await holdScripts(page);
      const asked: string[] = [];
      page.on('request', (request) => asked.push(request.url()));
      await page.goto(form.path, { waitUntil: 'commit' });
      await page.getByLabel('Customer name').fill(words.name);
      await page.getByLabel('Mobile number').fill(words.phone);
      const answer = page.waitForResponse(
        (response) =>
          response.request().isNavigationRequest() && response.request().method() === 'POST',
      );
      await page.locator('form button[type="submit"]').last().click();
      const sent = await answer;
      // The same form again, and nothing of what was typed in what the server answers.
      expect(sent.status()).toBe(200);
      const body = await sent.text();
      letThrough();
      await expect(page.getByRole('heading', { name: form.title, level: 1 })).toBeVisible();
      const typed = [words.name, words.phone, words.phone.replace(' ', '')];
      for (const word of typed) {
        expect(body).not.toContain(word);
        for (const address of [...asked, page.url()]) {
          expect(decodeURIComponent(address).replaceAll('+', ' ')).not.toContain(word);
        }
      }
      await expect(page).toHaveURL(new RegExp(`${form.path}$`));
    });
  });
}

test.describe('New lead, saved before its scripts are here', () => {
  test.use(signedInAs('teleCaller'));

  test('never puts the customer’s name or number in the address', async ({ page }) => {
    const letThrough = await holdScripts(page);
    await page.goto('/leads/new', { waitUntil: 'commit' });
    await page.getByLabel('Customer name').fill('Kamla Devi Meena');
    await page.getByLabel('Mobile number').fill('98765 43210');
    const sent = page.waitForRequest((request) => request.isNavigationRequest());
    await saveButton(page).click();
    const request = await sent;
    expect(request.method()).toBe('POST');
    expect(request.url()).toMatch(/\/leads\/new$/);
    letThrough();
    await expect(page.getByRole('heading', { name: 'New lead', level: 1 })).toBeVisible();
    await expect(page).toHaveURL(/\/leads\/new$/);
  });
});

test.describe('the size of a lead, half filled', () => {
  test.use(signedInAs('teleCaller'));

  test('is asked about before another part of the lead takes its place', async ({
    page,
    context,
  }) => {
    test.slow();
    await setClocks(context, callingHours('inside'));
    await page.goto('/calling');
    // A lead with a chat, whose Message button holds the address of the lead's own page.
    await openLead(page, WHATSAPP.customers[projectName()].name);
    const message = page.getByRole('main').getByRole('link', { name: 'Message', exact: true });
    const address = await message.getAttribute('href');
    await page.goto((address ?? '').replace('tab=messages', 'tab=size'));
    const box = await hydrated(page.getByLabel(/^Water level at rest/));
    await box.fill('32');
    const calls = page
      .getByRole('navigation', { name: 'Parts of this lead' })
      .getByRole('link', { name: /^Calls/ });
    await calls.click();
    await keep(page, box, '32');
    await calls.click();
    await question(page).getByRole('button', { name: 'Leave', exact: true }).click();
    await expect(page.getByRole('region', { name: 'How did the call go?' })).toBeVisible();
  });
});
