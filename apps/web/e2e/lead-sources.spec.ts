import type { APIRequestContext, Page } from '@playwright/test';
import { randomUUID } from 'node:crypto';
import { JOURNEY_SERVER_ENV } from './setup/server-env';
import {
  expect,
  expectNoAxeViolations,
  hydrated,
  rowOf,
  signedInAs,
  tableOrCards,
  test,
} from './support/fixtures';
import { runLetters } from './support/run-letters';
import { snap } from './support/snap';

// I1 Lead Ads, lead forms and website ingest (docs/03-roadmap-appendix/phase2.md §6.2): an
// Executive connects a company's website and matches its questions on Settings › Lead sources,
// makes a website key (shown once) and turns it off; a tele-caller records a lead's details on the
// qualification card from the leads board; the connections' details list the leads from other systems
// that nobody owns. Company 4's sources and keys are this journey's alone.

/** A mobile number no earlier run used, typed the way a caller types it. */
function freshMobile(): string {
  const digits = `9${String(Math.floor(Math.random() * 1e9)).padStart(9, '0')}`;
  return `${digits.slice(0, 5)} ${digits.slice(5)}`;
}

/** A lead of a Google form, posted to the route Google calls, as `tests/lead-ingest.test.ts` has it. */
async function googleLead(
  request: APIRequestContext,
  formId: number,
  name: string,
): Promise<number> {
  const answer = await request.post('/api/v1/webhooks/google/leadform', {
    data: {
      lead_id: randomUUID(),
      api_version: '1.0',
      form_id: formId,
      campaign_id: 20000000001,
      google_key: JOURNEY_SERVER_ENV.GOOGLE_LEADFORM_KEY,
      is_test: false,
      user_column_data: [
        { column_id: 'FULL_NAME', column_name: 'Full Name', string_value: name },
        {
          column_id: 'PHONE_NUMBER',
          column_name: 'User Phone',
          string_value: `+91${freshMobile().replace(' ', '')}`,
        },
      ],
    },
  });
  return answer.status();
}

/** Lead sources of company 4, whose sources and keys are this journey's alone. */
async function openLeadSources(page: Page): Promise<void> {
  await page.goto('/settings/lead-sources');
  await expect(page.getByRole('heading', { name: 'Lead sources', level: 1 })).toBeVisible();
  const companies = page.getByRole('navigation', { name: 'Companies' });
  await (await hydrated(companies.getByRole('link', { name: 'RCREF' }))).click();
  await expect(companies.getByRole('link', { name: 'RCREF' })).toHaveAttribute(
    'aria-current',
    'page',
  );
}

test.describe('lead sources as an Executive', () => {
  test.use(signedInAs('executive'));
  // In order: the picture shows company 4's empty list of forms, which the first test fills while
  // it runs and empties at its end.
  test.describe.configure({ mode: 'serial' });

  test('connects a website, matches its questions, and makes and turns off a key', async ({
    page,
  }, testInfo) => {
    // One project changes company 4's sources, so two browsers never edit them at once.
    test.skip(testInfo.project.name !== 'desktop-light', 'the sources are edited in one project');
    await openLeadSources(page);
    const run = String(Date.now()).slice(-6);
    const host = `rcref-${run}.example`;
    const name = `RCREF website ${run}`;

    await page.getByRole('link', { name: 'Add a source' }).first().click();
    await expect(page.getByRole('heading', { name: 'Add a source', level: 1 })).toBeVisible();
    const kind = await hydrated(page.getByLabel('Kind of form'));
    await kind.selectOption({ label: 'Company website' });
    await page.getByLabel('Website address').fill(host);
    await page.getByLabel('Name shown here').fill(name);
    await page.getByLabel('Line of business').selectOption({ label: 'Farmer pumps' });
    // A website's details have fixed names; a question is added for the consent alone.
    await expect(page.getByText(/there is nothing to match/)).toBeVisible();
    for (const key of ['name', 'mobile', 'agree']) {
      await page.getByLabel('Add a question').fill(key);
      await page.getByRole('button', { name: 'Add', exact: true }).click();
    }
    await expect(page.getByText(/Match a name question and the mobile number/)).toHaveCount(0);
    await page.getByLabel('name', { exact: true }).selectOption({ label: 'Full name' });
    await page.getByLabel('mobile', { exact: true }).selectOption({ label: 'Mobile number' });
    await page.getByLabel('Consent question').selectOption({ label: 'agree' });
    await page.getByLabel('Version of the consent wording').fill('2026-11 website');
    await page.getByLabel('Calls').check();
    await expectNoAxeViolations(page);
    await page.getByRole('button', { name: 'Save source' }).click();
    await expect(page.getByText(`${name} is saved.`)).toBeVisible();

    // A website sends nothing without a key, so its own page opens next and says so.
    await expect(page.getByRole('heading', { name, level: 1 })).toBeVisible();
    await expect(page.getByText('Website key off')).toBeVisible();
    const label = `Website key ${run}`;
    await (await hydrated(page.getByLabel('Name of the new key'))).fill(label);
    await page.getByRole('button', { name: 'Make a key' }).click();
    const shown = page.getByRole('status').filter({ hasText: `The key for ${label}` });
    await expect(shown).toBeVisible();
    const secret = (await shown.locator('code').textContent()) ?? '';
    expect(secret).toMatch(/^[A-Za-z0-9_-]{43}$/);
    await expectNoAxeViolations(page);
    // Until it is said to be copied the key holds the page: a link asks, and so Save stays.
    await page.getByRole('main').getByRole('link', { name: 'Lead sources' }).click();
    const leaving = page.getByRole('dialog', { name: 'Leave without copying the key?' });
    await expect(leaving).toBeVisible();
    await expectNoAxeViolations(page);
    await leaving.getByRole('button', { name: 'Keep editing' }).click();
    await page
      .getByLabel('Consent question')
      .selectOption({ label: 'The form asks for no consent' });
    await page.getByRole('button', { name: 'Save source' }).click();
    await expect(page.getByText(/ changes? not saved/).filter({ visible: true })).toHaveCount(0);
    await expect(shown.locator('code')).toHaveText(secret);
    await page.getByLabel('Consent question').selectOption({ label: 'agree' });
    await page.getByLabel('Version of the consent wording').fill('2026-11 website');
    await page.getByRole('button', { name: 'Save source' }).click();
    await expect(page.getByText(/ changes? not saved/).filter({ visible: true })).toHaveCount(0);
    await shown.getByRole('button', { name: 'I have copied it' }).click();
    await expect(page.getByText(secret)).toHaveCount(0);
    const key = page
      .getByRole('list', { name: 'Website keys' })
      .getByRole('listitem')
      .filter({ hasText: label });
    await expect(key.getByText(`Ends with ${secret.slice(-4)}`)).toBeVisible();
    await expect(page.getByText('Connected', { exact: true })).toBeVisible();

    // The list shows the source with where its leads go and that they arrive.
    const back = page.getByRole('main').getByRole('link', { name: 'Lead sources' });
    await back.click();
    const row = rowOf(tableOrCards(page, 'Forms and websites'), name);
    await expect(row).toContainText('Farmer pumps');
    await expect(row).toContainText('No lead yet');
    await expect(row).toContainText('Connected');
    await row.getByRole('link', { name }).click();
    // What was chosen stands as it was saved, the question of consent too.
    await expect(page.getByLabel('Consent question')).toHaveValue('agree');

    // It says what stops and asks first; saying no leaves the key as it was.
    const question = page.getByRole('dialog');
    const turnOff = key.getByRole('button', { name: `Turn off ${label}` });
    await (await hydrated(turnOff)).click();
    await expect(question.getByRole('heading', { name: `Turn off ${label}?` })).toBeVisible();
    await expect(question).toContainText('The key cannot be turned on again');
    await expectNoAxeViolations(page);
    await question.getByRole('button', { name: 'Cancel' }).click();
    await expect(turnOff).toBeFocused();
    await turnOff.click();
    await question.getByRole('button', { name: 'Turn off' }).dblclick();
    await expect(page.getByText('Website key off')).toBeVisible();
    await expect(page.getByRole('heading', { name: 'Website keys' })).toBeFocused();
    await page.getByText('Keys turned off').click();
    await expect(
      page
        .getByRole('list', { name: 'Keys turned off' })
        .getByRole('listitem')
        .filter({ hasText: label })
        .getByText(/Turned off on /),
    ).toBeVisible();

    // Disconnected, the website leaves the list.
    await page.getByRole('button', { name: `More for ${name}` }).click();
    await page.getByRole('menuitem', { name: 'Disconnect' }).click();
    await expect(question).toContainText('Leads already here stay.');
    await question.getByRole('button', { name: 'Disconnect' }).click();
    await expect(page.getByText(`${name} is disconnected.`)).toBeVisible();
    await expect(page).toHaveURL(/lead-sources\?company=4$/);
    await expect(row).toHaveCount(0);
  });

  test('a key whose answer is lost is named in the list, to be turned off', async ({
    page,
  }, testInfo) => {
    test.skip(testInfo.project.name !== 'desktop-light', 'the keys are made in one project');
    await openLeadSources(page);
    const label = `Lost key ${String(Date.now()).slice(-6)}`;
    await (await hydrated(page.getByLabel('Name of the new key'))).fill(label);
    // The server makes the key; its answer never reaches the page.
    let dropped = 0;
    await page.route('**/*', async (route) => {
      const { method, body } = {
        method: route.request().method(),
        body: route.request().postData(),
      };
      if (dropped > 0 || method !== 'POST' || body?.includes(label) !== true) {
        return route.fallback();
      }
      dropped += 1;
      await route.fetch();
      return route.abort('connectionfailed');
    });
    await page.getByRole('button', { name: 'Make a key' }).click();
    await expect(
      page.getByRole('alert').filter({ hasText: 'a key may have been made that nobody has' }),
    ).toBeVisible();
    const row = page.getByRole('listitem').filter({ hasText: label });
    await expect(row).toContainText('never copied.');
    await expectNoAxeViolations(page);
    // The next press is one of its own and gives a key somebody has.
    await page.getByRole('button', { name: 'Make a key' }).click();
    await expect(
      page.getByRole('status').filter({ hasText: `The key for ${label}` }),
    ).toBeVisible();
    await page.getByRole('button', { name: 'I have copied it' }).click();
    await expect(row).toHaveCount(2);
    for (let left = 2; left > 0; left -= 1) {
      await row
        .first()
        .getByRole('button', { name: `Turn off ${label}` })
        .click();
      await page.getByRole('dialog').getByRole('button', { name: 'Turn off' }).click();
      await expect(page.getByText(`${label} is turned off.`).first()).toBeVisible();
      await expect(
        page.getByRole('button', { name: `Turn off ${label}`, exact: true }),
      ).toHaveCount(left - 1);
    }
  });

  test('a key is made only once its page can ask, on a slow line and on one that is gone', async ({
    page,
  }, testInfo) => {
    test.skip(testInfo.project.name !== 'desktop-light', 'the keys are made in one project');
    // The code that asks is held back: first it is lost, then it is slow.
    let line: 'gone' | 'slow' = 'gone';
    let through: () => void = () => undefined;
    const slow = new Promise<void>((resolve) => {
      through = resolve;
    });
    let made = 0;
    await page.route('**/_next/static/chunks/*.js', async (route) => {
      const answer = await route.fetch();
      if (!(await answer.text()).includes('keyLeaveTitle')) {
        return route.fulfill({ response: answer });
      }
      if (line === 'gone') return route.abort('connectionfailed');
      await slow;
      return route.fulfill({ response: answer });
    });
    await openLeadSources(page);
    const label = `Slow key ${String(Date.now()).slice(-6)}`;
    page.on('request', (sent) => {
      if (sent.method() === 'POST' && sent.postData()?.includes(label) === true) made += 1;
    });
    await (await hydrated(page.getByLabel('Name of the new key'))).fill(label);
    const make = page.getByRole('button', { name: 'Make a key' });
    await make.click();
    await expect(page.getByRole('alert').filter({ hasText: 'No key was made.' })).toBeVisible();
    line = 'slow';
    await make.click();
    await expect(make).toHaveAttribute('aria-busy', 'true');
    expect(made).toBe(0);
    through();
    const shown = page.getByRole('status').filter({ hasText: `The key for ${label}` });
    await expect(shown).toBeVisible();
    expect(made).toBe(1);

    // Left at once, by a link and by Back.
    const question = page.getByRole('dialog', { name: 'Leave without copying the key?' });
    await page.getByRole('link', { name: 'Add a source' }).first().click();
    await expect(question).toBeVisible();
    await expectNoAxeViolations(page);
    await question.getByRole('button', { name: 'Keep editing' }).click();
    await page.evaluate(() => {
      window.history.back();
    });
    await expect(question).toBeVisible();
    await question.getByRole('button', { name: 'Keep editing' }).click();
    await expect(shown).toBeVisible();
    await shown.getByRole('button', { name: 'I have copied it' }).click();
    await page.getByRole('button', { name: `Turn off ${label}` }).click();
    await page.getByRole('dialog').getByRole('button', { name: 'Turn off' }).click();
    await expect(page.getByText(`${label} is turned off.`).first()).toBeVisible();
    // With nothing to copy the page is left in one press.
    await page.getByRole('link', { name: 'Add a source' }).first().click();
    await expect(page.getByRole('heading', { name: 'Add a source', level: 1 })).toBeVisible();
  });

  test('the leads that waited for a form come in as it is connected', async ({
    page,
    request,
  }, testInfo) => {
    test.skip(testInfo.project.name !== 'desktop-light', 'the sources are edited in one project');
    const run = String(Date.now()).slice(-9);
    const formId = Number(`7${run}`);
    const lead = `Hemraj ${runLetters(run.slice(-6))}`;
    // The answer says that they wait, and leads to where the form is connected.
    const waiting = page
      .getByRole('list', { name: 'What to do' })
      .getByRole('listitem')
      .filter({ hasText: /leads? waits? for a form nobody connected/ })
      .filter({ hasText: 'Google forms' });
    /** How many leads of Google's forms wait there; other journeys' runs may have left some. */
    const howMany = async (): Promise<number> => {
      await page.goto('/admin/integrations');
      await expect(page.getByRole('heading', { name: 'All connections' })).toBeVisible();
      if ((await waiting.count()) === 0) return 0;
      return Number(/(\d+) leads? wait/.exec(await waiting.innerText())?.[1]);
    };
    const before = await howMany();
    for (const name of [lead, `${lead} Meena`]) {
      expect(await googleLead(request, formId, name)).toBe(200);
    }
    await expect.poll(howMany).toBe(before + 2);
    await expect(page.getByRole('status').filter({ hasText: /^No\. / })).toContainText('Google');
    await waiting.getByRole('link', { name: 'Connect it' }).click();
    await expect(page.getByRole('heading', { name: 'Lead sources', level: 1 })).toBeVisible();

    await openLeadSources(page);
    const form = `Google form ${run.slice(-6)}`;
    await page.getByRole('link', { name: 'Add a source' }).first().click();
    const kind = await hydrated(page.getByLabel('Kind of form'));
    await kind.selectOption({ label: 'Google lead form' });
    await page.getByLabel('Form ID').fill(String(formId));
    await page.getByLabel('Name shown here').fill(form);
    await page.getByLabel('Line of business').selectOption({ label: 'Farmer pumps' });
    for (const [key, target] of [
      ['FULL_NAME', 'Full name'],
      ['PHONE_NUMBER', 'Mobile number'],
    ] as const) {
      await page.getByLabel('Add a question').fill(key);
      await page.getByRole('button', { name: 'Add', exact: true }).click();
      await page.getByLabel(key, { exact: true }).selectOption({ label: target });
    }
    // Two presses connect it once.
    await page.getByRole('button', { name: 'Save source' }).dblclick();
    try {
      await expect(
        page.getByRole('status').filter({ hasText: `2 leads that waited for ${form} came in.` }),
      ).toBeVisible();
      // The form's own page says so, with the questions the leads brought.
      await expect(page.getByRole('heading', { name: form, level: 1 })).toBeVisible();
      await expect(page.getByLabel('Full Name (FULL_NAME)')).toHaveValue('fullName');
      await expectNoAxeViolations(page);
      // They are leads of the company the form was connected to.
      await page.goto('/customers');
      const search = await hydrated(page.getByRole('searchbox', { name: 'Find a customer' }));
      await search.fill(lead);
      await search.press('Enter');
      await expect(page.getByRole('link', { name: `${lead} Meena` }).first()).toBeVisible();
      expect(await howMany()).toBe(before);
    } finally {
      await openLeadSources(page);
      await rowOf(tableOrCards(page, 'Forms and websites'), form)
        .getByRole('link', { name: form })
        .click();
      await (await hydrated(page.getByRole('button', { name: `More for ${form}` }))).click();
      await page.getByRole('menuitem', { name: 'Disconnect' }).click();
      await page.getByRole('dialog').getByRole('button', { name: 'Disconnect' }).click();
      await expect(page.getByText(`${form} is disconnected.`)).toBeVisible();
    }
  });

  test('shows the screen', async ({ page }) => {
    await openLeadSources(page);
    await expect(page.getByRole('heading', { name: 'Keys without a website' })).toBeVisible();
    // A key of its own, so the picture always shows a list of keys (masked), never the sentence
    // that there are none, which the first run on a fresh database would otherwise show.
    const label = `Snapshot key ${String(Date.now()).slice(-6)}`;
    await (await hydrated(page.getByLabel('Name of the new key'))).fill(label);
    await page.getByRole('button', { name: 'Make a key' }).click();
    const shown = page.getByRole('status').filter({ hasText: `The key for ${label}` });
    await shown.getByRole('button', { name: 'I have copied it' }).click();
    const keys = page.getByRole('list', { name: 'Website keys' });
    await expect(keys.getByRole('listitem').filter({ hasText: label })).toBeVisible();
    await expectNoAxeViolations(page);
    // The keys are masked, and the other journeys make some in the same run, so their list is held
    // at one height; the forms turned off by an earlier run stand below it, out of the picture.
    await keys.evaluateAll((lists) => {
      for (const list of lists) {
        Object.assign((list as HTMLElement).style, { height: '120px', overflow: 'hidden' });
      }
    });
    await snap(page, 'lead-sources', { fullPage: false, mask: [keys] });
  });

  test('the page of a new source, and leaving it asks', async ({ page }) => {
    await page.goto('/settings/lead-sources/new?company=4');
    await (await hydrated(page.getByLabel('Name shown here'))).fill('Pump enquiries, Jaipur');
    await expectNoAxeViolations(page);
    await snap(page, 'lead-source-new');
    await page.getByRole('link', { name: 'Cancel' }).click();
    const question = page.getByRole('dialog', { name: 'Leave without saving?' });
    await question.getByRole('button', { name: 'Leave' }).click();
    await expect(page).toHaveURL(/lead-sources\?company=4$/);
  });

  test('lists the leads from other systems that nobody owns, among the connections’ details', async ({
    page,
  }) => {
    await page.goto('/admin/integrations/details');
    await expect(page.getByRole('heading', { name: 'Leads nobody has yet' })).toBeVisible();
    await expectNoAxeViolations(page);
  });
});

test.describe('the qualification card as a tele-caller', () => {
  test.use(signedInAs('teleCaller'));

  test('records a lead’s details from the leads board', async ({ page }) => {
    const name = `Bhanwar Lal ${String(Date.now()).slice(-6)}`;
    await page.goto('/leads/new');
    await page.getByLabel('Customer name').fill(name);
    await page.getByLabel('Mobile number').fill(freshMobile());
    await page.getByLabel('Line of business').selectOption({ label: 'Farmer Pumps' });
    await page.getByLabel('Type of customer').selectOption({ label: 'Farm' });
    await page.getByRole('button', { name: 'Save lead' }).click();
    await expect(page.getByText(`Lead saved for ${name}.`)).toBeVisible({ timeout: 30_000 });

    await page.goto('/leads/board?pipeline=farmer_pumps');
    await (await hydrated(page.getByRole('button', { name: `Actions for ${name}` }))).click();
    await page.getByRole('menuitem', { name: 'Lead details' }).click();
    const dialog = page.getByRole('dialog');
    await expect(dialog.getByRole('heading', { name: `Lead details of ${name}` })).toBeVisible();
    await expect(dialog.getByText('No details recorded yet.')).toBeVisible();
    await dialog.getByRole('button', { name: 'Change details' }).click();
    await dialog.getByLabel('Pump depth (feet)').fill('320');
    await dialog.getByLabel('Monthly electricity bill (rupees)').pressSequentially('₹1,800');
    const power = dialog.getByLabel('Pump power needed (HP)');
    await power.pressSequentially('7,5');
    await dialog.getByRole('button', { name: 'Save details' }).click();
    await expect(dialog.getByText('Write 7.5, with a point.')).toBeVisible();
    await expect(power).toHaveValue('7,5');
    await power.fill('7.5');
    await expectNoAxeViolations(page);
    await dialog.getByRole('button', { name: 'Save details' }).click();
    await expect(page.getByText('The lead details are saved.')).toBeVisible();
    // Exact: the lead's name ends in random digits, which may hold the same figures.
    await expect(dialog.getByText('320', { exact: true })).toBeVisible();
    await expect(dialog.getByText('1,800', { exact: true })).toBeVisible();
    await expect(dialog.getByText('7.5', { exact: true })).toBeVisible();
  });
});
