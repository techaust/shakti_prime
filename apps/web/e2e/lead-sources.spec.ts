import type { APIRequestContext, Page } from '@playwright/test';
import { randomUUID } from 'node:crypto';
import { JOURNEY_SERVER_ENV } from './setup/server-env';
import { expect, expectNoAxeViolations, hydrated, signedInAs, test } from './support/fixtures';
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

async function openLeadSources(page: Page): Promise<void> {
  await page.goto('/settings/lead-sources');
  await expect(page.getByRole('heading', { name: 'Lead sources', level: 1 })).toBeVisible();
  const company = await hydrated(page.getByLabel('Company', { exact: true }));
  await company.selectOption({ label: 'RCREF' });
  await expect(page.getByRole('heading', { name: 'Forms and websites' })).toBeVisible();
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

    await page.getByRole('button', { name: 'Connect a form' }).click();
    const dialog = page.getByRole('dialog');
    await expect(dialog.getByRole('heading', { name: 'Connect a form' })).toBeVisible();
    await dialog.getByLabel('Kind of form').selectOption({ label: 'Company website' });
    await dialog.getByLabel('Website address').fill(host);
    await dialog.getByLabel('Name shown here').fill(name);
    await dialog.getByLabel('Line of business').selectOption({ label: 'Farmer Pumps' });
    // No lead has come in, so the questions are added by their IDs.
    await expect(dialog.getByText(/No lead has come in yet/)).toBeVisible();
    for (const key of ['name', 'mobile', 'agree']) {
      await dialog.getByLabel('Add a question').fill(key);
      await dialog.getByRole('button', { name: 'Add', exact: true }).click();
    }
    await expect(dialog.getByText(/Match a name question and the mobile number/)).toBeVisible();
    await dialog.getByLabel('name', { exact: true }).selectOption({ label: 'Full name' });
    await dialog.getByLabel('mobile', { exact: true }).selectOption({ label: 'Mobile number' });
    await expect(dialog.getByText(/Match a name question and the mobile number/)).toHaveCount(0);
    await dialog.getByLabel('Consent question').selectOption({ label: 'agree' });
    await dialog.getByLabel('Version of the consent wording').fill('2026-11 website');
    await dialog.getByLabel('Calls').check();
    await expectNoAxeViolations(page);
    await dialog.getByRole('button', { name: 'Save form' }).click();
    await expect(page.getByText(`${name} is saved.`)).toBeVisible();

    const item = page
      .getByRole('list', { name: 'Forms and websites' })
      .getByRole('listitem')
      .filter({ hasText: name });
    await expect(item.getByText('Name and phone matched')).toBeVisible();
    await expect(item.getByText('Has a consent question')).toBeVisible();
    await expect(item.getByText('No lead has come in from it yet.')).toBeVisible();

    // A key, shown once, then listed by its last four characters, and turned off.
    const label = `Website key ${run}`;
    // The key is for the website just connected.
    await page.getByLabel('Website the key is for').selectOption({ label: name });
    await page.getByLabel('Name of the new key').fill(label);
    await page.getByRole('button', { name: 'Make a key' }).click();
    const shown = page.getByRole('status').filter({ hasText: `The key for ${label}` });
    await expect(shown).toBeVisible();
    const secret = (await shown.locator('code').textContent()) ?? '';
    expect(secret).toMatch(/^[A-Za-z0-9_-]{43}$/);
    await expectNoAxeViolations(page);
    await shown.getByRole('button', { name: 'I have copied it' }).click();
    await expect(page.getByText(secret)).toHaveCount(0);
    const key = page
      .getByRole('list', { name: 'Website keys' })
      .getByRole('listitem')
      .filter({ hasText: label });
    await expect(key.getByText(`Ends with ${secret.slice(-4)}`)).toBeVisible();
    await expect(key.getByText(`For ${name}`)).toBeVisible();
    // It says what stops and asks first; saying no leaves the key as it was.
    const question = page.getByRole('dialog');
    const turnOff = key.getByRole('button', { name: `Turn off ${label}` });
    await turnOff.click();
    await expect(question.getByRole('heading', { name: `Turn off ${label}?` })).toBeVisible();
    await expect(question).toContainText('The key cannot be turned on again');
    await expectNoAxeViolations(page);
    await question.getByRole('button', { name: 'Cancel' }).click();
    await expect(turnOff).toBeFocused();
    await expect(key.getByText(/^Turned off on /)).toHaveCount(0);
    await turnOff.click();
    await question.getByRole('button', { name: 'Turn off' }).dblclick();
    await expect(key.getByText(/^Turned off on /)).toBeVisible();
    await expect(page.getByRole('heading', { name: 'Website keys' })).toBeFocused();

    // Disconnected, the website leaves the list.
    await item.getByRole('button', { name: `Disconnect ${name}` }).click();
    await expect(question).toContainText('Leads already here stay.');
    await question.getByRole('button', { name: 'Disconnect' }).click();
    await expect(page.getByText(`${name} is disconnected.`)).toBeVisible();
    await expect(item).toHaveCount(0);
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
    await page.getByRole('button', { name: 'Connect a form' }).click();
    const dialog = page.getByRole('dialog');
    await dialog.getByLabel('Kind of form').selectOption({ label: 'Google lead form' });
    await dialog.getByLabel('Form ID').fill(String(formId));
    await dialog.getByLabel('Name shown here').fill(form);
    await dialog.getByLabel('Line of business').selectOption({ label: 'Farmer Pumps' });
    for (const [key, target] of [
      ['FULL_NAME', 'Full name'],
      ['PHONE_NUMBER', 'Mobile number'],
    ] as const) {
      await dialog.getByLabel('Add a question').fill(key);
      await dialog.getByRole('button', { name: 'Add', exact: true }).click();
      await dialog.getByLabel(key, { exact: true }).selectOption({ label: target });
    }
    // Two presses connect it once.
    await dialog.getByRole('button', { name: 'Save form' }).dblclick();
    try {
      await expect(
        page.getByRole('status').filter({ hasText: `2 leads that waited for ${form} came in.` }),
      ).toBeVisible();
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
      await page.getByRole('button', { name: `Disconnect ${form}` }).click();
      await page.getByRole('dialog').getByRole('button', { name: 'Disconnect' }).click();
      await expect(page.getByText(`${form} is disconnected.`)).toBeVisible();
    }
  });

  test('shows the screen', async ({ page }) => {
    await openLeadSources(page);
    await expect(page.getByRole('heading', { name: 'Website keys' })).toBeVisible();
    // A key of its own, so the picture always shows a list of keys (masked), never the empty
    // state the first run on a fresh database would otherwise show.
    const label = `Snapshot key ${String(Date.now()).slice(-6)}`;
    await page.getByLabel('Name of the new key').fill(label);
    await page.getByRole('button', { name: 'Make a key' }).click();
    const shown = page.getByRole('status').filter({ hasText: `The key for ${label}` });
    await shown.getByRole('button', { name: 'I have copied it' }).click();
    await expect(
      page
        .getByRole('list', { name: 'Website keys' })
        .getByRole('listitem')
        .filter({ hasText: label }),
    ).toBeVisible();
    await expectNoAxeViolations(page);
    // The lists are masked, and the other journeys add forms and keys to this company in the same
    // run, so each list is held at one height and the picture keeps one size.
    for (const name of ['Forms and websites', 'Website keys']) {
      await page.getByRole('list', { name }).evaluateAll((lists) => {
        for (const list of lists) {
          Object.assign((list as HTMLElement).style, { height: '120px', overflow: 'hidden' });
        }
      });
    }
    await snap(page, 'lead-sources', {
      // The viewport only: an empty list and a list of keys differ in height below the fold.
      fullPage: false,
      mask: [
        page.getByRole('list', { name: 'Forms and websites' }),
        page.getByRole('list', { name: 'Website keys' }),
      ],
    });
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
    await dialog.getByLabel('Monthly electricity bill (rupees)').fill('1800');
    await expectNoAxeViolations(page);
    await dialog.getByRole('button', { name: 'Save details' }).click();
    await expect(page.getByText('The lead details are saved.')).toBeVisible();
    // Exact: the lead's name ends in random digits, which may hold the same figures.
    await expect(dialog.getByText('320', { exact: true })).toBeVisible();
    await expect(dialog.getByText('1,800', { exact: true })).toBeVisible();
  });
});
