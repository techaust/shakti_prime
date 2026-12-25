import type { Page } from '@playwright/test';
import { expect, expectNoAxeViolations, hydrated, signedInAs, test } from './support/fixtures';
import { callingHours, setClocks } from './support/clock';
import { chooseFromMore, openCompany } from './support/settings';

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
    // Company 4, whose numbers no other journey reads.
    await openCompany(page, 'RCREF');
    const numbers = page.getByRole('region', { name: 'Phone numbers' });
    await chooseFromMore(page, 'Phone numbers');
    const list = page.getByRole('dialog', { name: 'Numbers of RCREF' });
    const sales = list.getByRole('listitem').filter({ hasText: 'Sales calls number' });
    const number = page.getByRole('dialog', { name: 'Sales calls number (140 series)' });
    // A run that stopped half way leaves the number set: take it out of use first.
    const notSet = sales.getByText('Not connected');
    const leftOver = sales.getByRole('button', { name: /out of use/ });
    await expect(notSet.or(leftOver)).toBeVisible();
    const asked = page.getByRole('alertdialog', { name: /^Take out of use: / });
    const confirm = asked.getByRole('button', { name: 'Take out of use', exact: true });
    if (await leftOver.isVisible()) {
      await leftOver.click();
      await confirm.click();
    }
    await expect(notSet).toBeVisible();

    // A number outside the 140 series is kept, and the list says every sales call on it fails.
    await sales.getByRole('button', { name: /^Add: Sales calls number/ }).click();
    await number.getByLabel('Number', { exact: true }).fill('080 4711 2233');
    await number.getByRole('button', { name: 'Save number' }).click();
    const refused =
      'This is not a 140-series number, so every sales call on it will be refused. Enter the 140-series number.';
    await expect(list.getByText(refused)).toBeVisible();
    await expect(sales.getByText('Not checked yet')).toBeVisible();
    await expectNoAxeViolations(page);

    // The 140-series number, checked: the warning goes.
    const change = sales.getByRole('button', { name: /^Change: Sales calls number/ });
    await change.click();
    await number.getByLabel('Number', { exact: true }).fill('140 000 0401');
    await number.getByLabel('DLT header').fill('RCREF');
    await number.getByLabel('I have checked that this number works').check();
    await expectNoAxeViolations(page);
    await number.getByRole('button', { name: 'Save number' }).click();
    await expect(sales.getByText('+91 14000 00401')).toBeVisible();
    await expect(sales.getByText('Checked and working')).toBeVisible();
    await expect(list.getByText(/not a 140-series number/)).toHaveCount(0);

    // A checked number shows ticked on Change, and a new number typed over it starts unticked. What
    // was typed is asked about before it goes, and the button that opened it has the focus again.
    await change.click();
    const checked = number.getByLabel('I have checked that this number works');
    await expect(checked).toBeChecked();
    await number.getByLabel('Number', { exact: true }).fill('140 000 0402');
    await expect(checked).not.toBeChecked();
    await number.getByRole('button', { name: 'Cancel' }).click();
    const question = page.getByRole('dialog', { name: 'Leave without saving?' });
    await question.getByRole('button', { name: 'Leave', exact: true }).click();
    await expect(number).toBeHidden();
    await expect(change).toBeFocused();

    // Out of use: the channel is not connected again, and the page lists the number to bring back.
    // It is asked first, naming what stops and for whom, and keeping the number changes nothing.
    const out = sales.getByRole('button', { name: /out of use/ });
    await out.click();
    await expect(asked).toContainText('Sales calls of RCREF from +91 14000 00401 stop.');
    await expectNoAxeViolations(page, { include: '[role="alertdialog"]' });
    await asked.getByRole('button', { name: 'Keep the number' }).click();
    await expect(asked).toBeHidden();
    await expect(out).toBeFocused();
    await out.click();
    await confirm.click();
    await expect(notSet).toBeVisible();
    await list.getByRole('button', { name: 'Close' }).first().click();
    const old = numbers.locator('summary').filter({ hasText: 'Numbers out of use' });
    await old.click();
    await expectNoAxeViolations(page);
    const back = numbers.getByRole('button', { name: 'Bring back +91 14000 00401' });
    await back.filter({ visible: true }).click();
    // As it was, its check kept, and no longer offered.
    await expect(back).toHaveCount(0);
    const again = numbers.getByRole('definition').filter({ hasText: '+91 14000 00401' });
    await expect(again).toBeVisible();
    await expect(again).not.toContainText('Not checked yet');

    // Another number in its place: the first cannot come back beside it, and the page says why.
    await chooseFromMore(page, 'Phone numbers');
    await change.click();
    await number.getByLabel('Number', { exact: true }).fill('140 000 0403');
    await number.getByRole('button', { name: 'Save number' }).click();
    await expect(sales.getByText('+91 14000 00403')).toBeVisible();
    await list.getByRole('button', { name: 'Close' }).first().click();
    const shown = back.filter({ visible: true });
    if (!(await shown.isVisible())) await old.click();
    await shown.click();
    await expect(
      numbers.getByText(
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
    /** Opens RCREF and leaves its switch as asked; answers the section it stands in. */
    const turn = async (to: 'on' | 'off') => {
      await openCompany(page, 'RCREF');
      const numbers = page.getByRole('region', { name: 'Phone numbers' });
      const calling = await hydrated(
        numbers.getByRole('switch', { name: 'Calling from the screen' }),
      );
      if ((await calling.isChecked()) !== (to === 'on')) {
        // The words are the label: the box itself is drawn over.
        await numbers.getByText('Calling from the screen', { exact: true }).click();
      }
      await expect(calling).toBeChecked({ checked: to === 'on' });
      return numbers;
    };
    // The bar is offered only in a company with a calling number: the test above leaves one, and
    // this one sets it again when it runs alone.
    await turn('on');
    await chooseFromMore(page, 'Phone numbers');
    const list = page.getByRole('dialog', { name: 'Numbers of RCREF' });
    const sales = list.getByRole('listitem').filter({ hasText: 'Sales calls number' });
    await sales.getByRole('button', { name: /^(Add|Change): Sales calls number/ }).click();
    const number = page.getByRole('dialog', { name: 'Sales calls number (140 series)' });
    await number.getByLabel('Number', { exact: true }).fill('140 000 0403');
    await number.getByRole('button', { name: 'Save number' }).click();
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
