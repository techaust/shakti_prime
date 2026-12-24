import type { Page } from '@playwright/test';
import { expect, expectNoAxeViolations, hydrated, signedInAs, test } from './support/fixtures';
import { callingHours, setClocks } from './support/clock';

// E1 Channels and dial rules (docs/03-roadmap-appendix/phase2.md §5.2): an Executive records a
// company's numbers on Settings › Companies, and the screen says plainly when a calling number is
// not of its series; the Cold Caller workspace says how a call would go out and every rule it
// would break. The numbers are synthetic DLT ones; company 1's are seeded (seed.ts).

/** A mobile number no earlier run used, typed the way a caller types it. */
function freshMobile(): string {
  const digits = `9${String(Math.floor(Math.random() * 1e9)).padStart(9, '0')}`;
  return `${digits.slice(0, 5)} ${digits.slice(5)}`;
}

/** A lead of the caller's own, added through the lead form; answers the customer's name. */
async function addLead(page: Page, first: string, company?: string): Promise<string> {
  const name = `${first} ${String(Date.now()).slice(-6)}`;
  await page.goto('/leads/new');
  if (company !== undefined) {
    // A choice made before the page's scripts are there leaves the lines of business as they were.
    await (
      await hydrated(page.getByLabel('Company', { exact: true }))
    ).selectOption({ label: company });
  }
  await page.getByLabel('Customer name').fill(name);
  await page.getByLabel('Mobile number').fill(freshMobile());
  await page.getByLabel('Line of business').selectOption({ label: 'Farmer Pumps' });
  await page.getByLabel('Type of customer').selectOption({ label: 'Farm' });
  await page.getByRole('button', { name: 'Save lead' }).click();
  await expect(page.getByText(`Lead saved for ${name}.`)).toBeVisible({ timeout: 30_000 });
  return name;
}

/** Opens a lead in the Cold Caller workspace through its search. */
async function openInWorkspace(page: Page, name: string): Promise<void> {
  await page.goto('/calling');
  await expect(page.getByRole('heading', { name: 'Calling', level: 1 })).toBeVisible();
  const search = await hydrated(page.getByRole('searchbox', { name: /Find a lead/ }));
  await search.fill(name);
  await search.press('Enter');
  const hit = page.getByRole('list', { name: 'Leads found' }).getByRole('button').first();
  await expect(hit).toContainText(name);
  await hit.click();
  await expect(page.getByRole('heading', { name, level: 2 })).toBeVisible();
}

test.describe('company numbers as an Executive', () => {
  test.use(signedInAs('executive'));
  // One after another: two of these change the one sales calls number of RCREF, and with it out of
  // use the other's caller is offered no call from the screen.
  test.describe.configure({ mode: 'default' });

  test('sets a sales calls number, says when it is not of its series, and takes it out of use', async ({
    page,
  }, testInfo) => {
    // One project edits the numbers, so two browsers never change the same company at once.
    test.skip(testInfo.project.name !== 'desktop-light', 'the numbers are edited in one project');
    await page.goto('/settings/companies');
    await expect(page.getByRole('heading', { name: 'Companies', level: 1 })).toBeVisible();
    // Company 4, whose numbers no other journey reads.
    await (await hydrated(page.getByRole('button', { name: 'Numbers of RCREF' }))).click();
    const dialog = page.getByRole('dialog');
    await expect(dialog.getByRole('heading', { name: 'Numbers of RCREF' })).toBeVisible();
    const sales = dialog.getByRole('listitem').filter({ hasText: 'Sales calls number' });
    // A run that stopped half way leaves the number set: take it out of use first. The list shows
    // only once the numbers have loaded, so wait for one of the two before looking: a count taken
    // while "Loading the numbers." shows reads 0 and leaves the number set (p3-fixes integration).
    const notSet = sales.getByText('Not set');
    const leftOver = sales.getByRole('button', { name: /out of use/ });
    await expect(notSet.or(leftOver)).toBeVisible();
    if (await leftOver.isVisible()) await leftOver.click();
    await expect(notSet).toBeVisible();

    // A number outside the 140 series is kept, and the list says every sales call on it fails.
    await sales.getByRole('button', { name: /^Add: Sales calls number/ }).click();
    await dialog.getByLabel('Number', { exact: true }).fill('080 4711 2233');
    await dialog.getByRole('button', { name: 'Save number' }).click();
    await expect(
      dialog.getByText(
        'This is not a 140-series number, so every sales call on it will be refused. Enter the 140-series number.',
      ),
    ).toBeVisible();
    await expect(sales.getByText('Not checked yet')).toBeVisible();
    await expectNoAxeViolations(page);

    // The 140-series number, checked: the warning goes.
    await sales.getByRole('button', { name: /^Change: Sales calls number/ }).click();
    await dialog.getByLabel('Number', { exact: true }).fill('140 000 0401');
    await dialog.getByLabel('DLT header').fill('RCREF');
    await dialog.getByLabel('I have checked that this number works').check();
    await expectNoAxeViolations(page);
    await dialog.getByRole('button', { name: 'Save number' }).click();
    await expect(sales.getByText('+91 14000 00401')).toBeVisible();
    await expect(sales.getByText('Checked and working')).toBeVisible();
    await expect(dialog.getByText(/not a 140-series number/)).toHaveCount(0);

    // A checked number shows ticked on Change, and a new number typed over it starts unticked.
    await sales.getByRole('button', { name: /^Change: Sales calls number/ }).click();
    const checked = dialog.getByLabel('I have checked that this number works');
    await expect(checked).toBeChecked();
    await dialog.getByLabel('Number', { exact: true }).fill('140 000 0402');
    await expect(checked).not.toBeChecked();
    await dialog.getByRole('button', { name: 'Cancel' }).click();

    // Out of use: the channel reads Not set again, and the number is listed to bring back.
    await sales.getByRole('button', { name: /out of use/ }).click();
    await expect(sales.getByText('Not set')).toBeVisible();
    const old = dialog.getByRole('region', { name: 'Numbers out of use' });
    await expectNoAxeViolations(page);
    await old.getByRole('button', { name: 'Bring back +91 14000 00401' }).click();
    await expect(sales.getByText('+91 14000 00401')).toBeVisible();
    // As it was, its check kept, and no longer offered.
    await expect(sales.getByText('Checked and working')).toBeVisible();
    await expect(old.getByText('+91 14000 00401')).toHaveCount(0);

    // Another number in its place: the first cannot come back beside it, and the screen says why.
    await sales.getByRole('button', { name: /^Change: Sales calls number/ }).click();
    await dialog.getByLabel('Number', { exact: true }).fill('140 000 0403');
    await dialog.getByRole('button', { name: 'Save number' }).click();
    await expect(sales.getByText('+91 14000 00403')).toBeVisible();
    await old.getByRole('button', { name: 'Bring back +91 14000 00401' }).click();
    await expect(
      old.getByText(
        'Another number is in use here. Take that one out of use first, then bring this one back.',
      ),
    ).toBeVisible();
  });

  test('turns calling from the screen off for a company, whose callers then dial by hand', async ({
    page,
    context,
  }, testInfo) => {
    test.skip(testInfo.project.name !== 'desktop-light', 'the switch is turned in one project');
    test.setTimeout(120_000);
    await setClocks(context, callingHours('inside'));
    /** Opens RCREF's numbers and leaves its switch as asked; answers the switch's section. */
    const turn = async (to: 'on' | 'off') => {
      await page.goto('/settings/companies');
      await (await hydrated(page.getByRole('button', { name: 'Numbers of RCREF' }))).click();
      const part = page
        .getByRole('dialog')
        .getByRole('region', { name: 'Calling from the screen' });
      const press = part.getByRole('button', { name: `Turn ${to} calling from the screen` });
      const now = part.getByText(to === 'on' ? 'Turned on' : 'Turned off', { exact: true });
      await expect(press.or(now)).toBeVisible();
      if (await press.isVisible()) await press.click();
      await expect(now).toBeVisible();
      return part;
    };
    // The bar is offered only in a company with a calling number: the test above leaves one, and
    // this one sets it again when it runs alone.
    await turn('on');
    const dialog = page.getByRole('dialog');
    const sales = dialog.getByRole('listitem').filter({ hasText: 'Sales calls number' }).first();
    await sales.getByRole('button', { name: /^(Add|Change): Sales calls number/ }).click();
    await dialog.getByLabel('Number', { exact: true }).fill('140 000 0403');
    await dialog.getByRole('button', { name: 'Save number' }).click();
    await expect(sales.getByText('+91 14000 00403')).toBeVisible();

    const lead = await addLead(page, 'Ghanshyam Sharma', 'RCREF');
    await openInWorkspace(page, lead);
    await expect(page.getByRole('region', { name: 'Call from the screen' })).toBeVisible();

    const off = await turn('off');
    await expect(off.getByText(/They dial each number by hand/)).toBeVisible();
    await expectNoAxeViolations(page);
    await openInWorkspace(page, lead);
    await expect(
      page.getByText(
        'Calling from the screen is turned off for this company. Press Show number, dial it on your own phone, then choose the call result to save the call.',
      ),
    ).toBeVisible();
    await expect(page.getByRole('region', { name: 'Call from the screen' })).toHaveCount(0);
    await page.getByRole('button', { name: /^Show number/ }).click();
    await expect(page.getByText('Number to dial')).toBeVisible();
    await expectNoAxeViolations(page);

    await turn('on');
  });
});

test.describe('the call plan as a tele-caller', () => {
  test.use(signedInAs('teleCaller'));

  test('says a call goes out as a sales call on the 140-series number, and why', async ({
    page,
    context,
  }) => {
    await setClocks(context, callingHours('inside'));
    const lead = await addLead(page, 'Kamla Devi Jat');
    await openInWorkspace(page, lead);
    const plan = page.getByRole('region', { name: 'How this call would go out' });
    await expect(
      plan.getByText('A sales call: the customer has not agreed to service calls.'),
    ).toBeVisible();
    await expect(
      plan.getByText("It goes out on the company's 140-series number +91 14000 00101."),
    ).toBeVisible();
    await expect(plan.getByText('Every calling rule is met.')).toBeVisible();
    // The number was looked up on the do-not-disturb list as the plan was made.
    await expect(plan.getByText(/^Do-not-disturb list checked on /)).toBeVisible();
    await expectNoAxeViolations(page);
  });

  test('lists every rule a call would break outside calling hours', async ({ page, context }) => {
    await setClocks(context, callingHours('outside'));
    const lead = await addLead(page, 'Bhanwar Lal Gurjar');
    await openInWorkspace(page, lead);
    const plan = page.getByRole('region', { name: 'How this call would go out' });
    await expect(plan.getByText('This call breaks these rules:')).toBeVisible();
    await expect(
      plan.getByText('It is outside calling hours. Calls can be made from 9 AM to 9 PM.'),
    ).toBeVisible();
    await expectNoAxeViolations(page);
  });
});
