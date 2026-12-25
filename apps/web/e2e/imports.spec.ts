import type { Download, Page } from '@playwright/test';
import { gstinCheckCharacter } from '@shakti/contracts/gstin';
import {
  expect,
  expectNoAxeViolations,
  hydrated,
  signedInAs,
  snap,
  test,
  showCompany,
} from './support/fixtures';
import { SNAPSHOT_COMPANY, SNAPSHOT_IMPORT_FILE } from './support/users';

/** A mobile number no earlier run used, so each run's file differs and is taken again. */
const freshMobile = () => `9${String(Math.floor(Math.random() * 1e9)).padStart(9, '0')}`;

/**
 * Sends a file through the import screen's uploader: it goes to the file store on a signed
 * address, passes its checks (in the app itself on this machine, with no queue), and the screen
 * then reads it and opens its matching.
 *
 * The journey follows the file rather than a fixed time. The checks run when the upload's event
 * is delivered, by the publisher the upload's own command starts in the app (no queue here), and
 * that run first delivers every event still waiting, such as the ones the seed left: the first
 * commands of a journey run took 30 to 45 seconds on this PC (17-10-2026). The uploader waits
 * 30 seconds for the checks (`CHECK_WAIT_MS`), then says the check is taking a while and leaves
 * Read the file to the person, never opening the job itself, so a fixed 45-second wait for the
 * job could run out, as on CI's desktop-dark run of #175. Here, as a person would, Read the file
 * is chosen again until the server has read the file and the job opens; while the checks still
 * run, each try is refused and the page says so.
 *
 * The file is set only once React has taken the input over: set before, on a page opened by its
 * address, the input holds the file but its change handler never runs, so nothing is uploaded
 * and the page stays as it was (CI's desktop-light run of #208, and #198).
 */
async function uploadImport(page: Page, name: string, lines: string[]): Promise<void> {
  await (
    await hydrated(page.locator('input[type="file"]'))
  ).setInputFiles({ name, mimeType: 'text/csv', buffer: Buffer.from(`${lines.join('\n')}\n`) });
  const match = page.getByRole('heading', { name: /^Match the columns of /, level: 1 });
  const leftToPerson = page.getByText(
    'Uploaded. The check is taking a while. Choose Read the file in a moment.',
  );
  await expect(async () => {
    if (await match.isVisible()) return;
    const read = page.getByRole('button', { name: 'Read the file' });
    if ((await leftToPerson.isVisible()) && (await read.isEnabled())) await read.click();
    // The matching reads the whole file back, so it may take a moment after the read.
    await expect(match).toBeVisible({ timeout: 15_000 });
  }).toPass({ timeout: 120_000, intervals: [1_000, 2_000, 5_000] });
  await expect(page.getByText(name, { exact: false }).first()).toBeVisible();
}

/** Where a column of the file goes: the table on a wide screen, the cards on a phone. */
const place = (page: Page, column: string) =>
  page.getByLabel(`Where “${column}” goes`).filter({ visible: true });
/** Words on the page: rows show as a table on a wide screen and as cards on a phone. */
const said = (page: Page, text: string) =>
  page.getByText(text, { exact: false }).filter({ visible: true });
/** The floating notice fades on its own; axe and a picture wait until it has gone. */
const noticeGone = (page: Page) =>
  expect(page.locator('[data-sonner-toast]')).toHaveCount(0, { timeout: 30_000 });

async function saved(download: Download): Promise<string> {
  const chunks: Buffer[] = [];
  for await (const chunk of await download.createReadStream()) chunks.push(chunk as Buffer);
  return Buffer.concat(chunks).toString('utf8');
}

test.describe('as a GM', () => {
  test.use(signedInAs('gm'));

  test('brings in a file of leads, comes back to it from the list, and throws it away', async ({
    page,
  }) => {
    // The upload and its checks come between several pages, each read by axe.
    test.slow();
    await page.goto('/imports');
    await expect(page.getByRole('heading', { name: 'Imports', level: 1 })).toBeVisible();
    await expectNoAxeViolations(page);

    await page.getByRole('link', { name: 'New import' }).click();
    await expect(page.getByRole('heading', { name: 'What does the file hold?' })).toBeVisible();
    // The PIN codes are for every company at once, which a GM of one does not work in.
    await expect(page.getByRole('main').getByRole('link', { name: /^PIN codes/ })).toHaveCount(0);
    await expectNoAxeViolations(page);
    await snap(page, 'imports-kinds');
    await page
      .getByRole('main')
      .getByRole('link', { name: /^Leads/ })
      .click();
    await expect(page.getByRole('heading', { name: 'Leads from a file' })).toBeVisible();
    await expect(page.getByRole('region', { name: 'These columns must be there' })).toContainText(
      'Mobile number',
    );
    await expectNoAxeViolations(page);
    await snap(page, 'imports-upload');

    // The file to fill in has the headings alone, which the matching knows.
    const ready = page.waitForEvent('download');
    await page.getByRole('button', { name: 'Get the file to fill in' }).click();
    const file = await ready;
    expect(file.suggestedFilename()).toBe('Leads to fill in.csv');
    expect(await saved(file)).toMatch(/^\uFEFFCustomer name,Mobile number,/);

    const run = freshMobile().slice(-6);
    await uploadImport(page, `leads-${run}.csv`, [
      'Name,Mobile,Village,Remarks',
      'Geeta Devi,98290 11111,Ajmer,Wants a visit',
      'Suresh Jat,98290 22222,Beawar,',
      `Harish Saini,${freshMobile()},Kekri,`,
    ]);
    // Every column of the file has a row, the one that goes nowhere too.
    await expect(place(page, 'Name')).toHaveValue('contactName');
    await expect(place(page, 'Remarks')).toHaveValue('');
    await expect(
      page.getByText('One column of your file, Remarks, has no place yet.', { exact: false }),
    ).toBeVisible();
    await noticeGone(page);
    await expectNoAxeViolations(page);
    await snap(page, 'imports-match', { mask: [page.getByText(/^leads-\d+\.csv, /)] });

    // What is changed and not sent is asked about before it is lost.
    await place(page, 'Remarks').selectOption({ label: 'Farm or business name' });
    await page.getByRole('main').getByRole('link', { name: 'Imports' }).click();
    const leave = page.getByRole('dialog', { name: 'Leave without saving?' });
    await leave.getByRole('button', { name: 'Leave' }).click();

    // The list keeps it among what is to finish, and leads back to it.
    await expect(page).toHaveURL(/\/imports$/);
    await page
      .getByRole('link', { name: `Go on with leads-${run}.csv` })
      .filter({ visible: true })
      .click();
    await expect(page.getByRole('heading', { name: 'Match the columns of leads' })).toBeVisible();

    await (await hydrated(page.getByRole('button', { name: 'More for this import' }))).click();
    await page.getByRole('menuitem', { name: 'Throw this import away' }).click();
    const question = page.getByRole('alertdialog', { name: 'Throw this import away?' });
    await expect(question.getByRole('button', { name: 'Keep the import' })).toBeFocused();
    await expectNoAxeViolations(page);
    await question.getByRole('button', { name: 'Throw it away' }).click();
    await expect(page).toHaveURL(/\/imports$/);
    await expect(said(page, `leads-${run}.csv, 3 rows`)).toHaveCount(0);

    await page.getByRole('link', { name: /^Added/ }).click();
    await page.getByLabel('Name of the file').fill(`leads-${run}`);
    await expect(said(page, 'Thrown away').first()).toBeVisible();
    await expect(said(page, `leads-${run}.csv, 3 rows`)).toHaveCount(1);
    await noticeGone(page);
    await expectNoAxeViolations(page);
  });

  test('brings in a list with an Aadhaar column, which is left out and says so', async ({
    page,
  }) => {
    // The upload and its checks come before the matching, as for any file.
    test.slow();
    await page.goto('/imports/new?kind=leads');
    await uploadImport(page, 'subsidy-applicants.csv', [
      'Name,Mobile,Village,Aadhaar No,Address',
      `Bhanwari Devi,${freshMobile()},Pisangan,2345 6789 0123,"Ward 4, near the school"`,
      `Mohan Lal,${freshMobile()},Srinagar,3456-7890-1234,"Plot 9, UID 4567 8901 2345"`,
    ]);
    // The column stands in the table with the reason, and no choice beside it.
    await expect(said(page, 'Holds Aadhaar numbers, so it is left out')).toBeVisible();
    await expect(place(page, 'Aadhaar No')).toHaveCount(0);
    await expect(
      page
        .getByRole('region', { name: 'What this import does not keep' })
        .getByText(
          'One Aadhaar number written in another column was hidden, all but its last four digits.',
        ),
    ).toBeVisible();
    // No number of it reaches the page.
    await expect(page.locator('body')).not.toContainText('2345 6789 0123');
    await expect(page.locator('body')).not.toContainText('4567 8901');
    await noticeGone(page);
    await expectNoAxeViolations(page);
    await snap(page, 'imports-identity-left-out');
  });

  test('matches a file of customers, checks its rows, and matches the next one by itself', async ({
    page,
  }) => {
    // The upload and its checks, then matching and checking the rows, and a second file.
    test.slow();
    await page.goto('/imports/new?kind=accounts');
    await expect(
      page.getByText('Rows with the same mobile number become one customer.', { exact: false }),
    ).toBeVisible();
    const repeated = freshMobile();
    // A heading of this run's own, so that no earlier way of matching fits it.
    const heading = `Gaon ${repeated.slice(-6)}`;
    await uploadImport(page, 'customers.csv', [
      `Name,Mobile,${heading}`,
      `Kamla Devi,${repeated},Kishangarh`,
      `Kamla Devi,${repeated},Ajmer`,
      `Ramesh Gurjar,${freshMobile()},Nasirabad`,
    ]);
    await place(page, heading).selectOption({ label: 'Village' });
    // The file names villages but no kind of site: one is chosen for every row.
    await page.getByLabel('Site type').selectOption({ index: 1 });
    await page.getByLabel('Match the next file like this one in the same way').check();
    await page.getByLabel('Name for this way of matching').fill(`Journey ${repeated}`);
    await expectNoAxeViolations(page);
    await page.getByRole('button', { name: 'Check the rows' }).click();
    // Matching, then checking every row against the customers already there.
    await expect(page.getByRole('button', { name: 'Add 2 customers' })).toBeVisible({
      timeout: 60_000,
    });
    // The second row of one mobile number is folded into the first customer, with its other site.
    await page.getByRole('link', { name: /^Repeated/ }).click();
    await expect(
      said(
        page,
        'Same mobile number as row 1. Its company and its site are added to that customer.',
      ),
    ).toBeVisible();
    await expectNoAxeViolations(page);

    await page.goto('/imports/new?kind=accounts');
    await uploadImport(page, 'customers.csv', [
      `Name,Mobile,${heading}`,
      `Suman Meena,${freshMobile()},Kekri`,
    ]);
    await expect(place(page, heading)).toHaveValue('village');
    await expect(page.getByLabel('Matched like')).toHaveValue(/.+/);
  });
});

test.describe('two people on one import', () => {
  test.use(signedInAs('gm'));

  test('a file one matched another way is told to the other, before its rows go in', async ({
    page,
    browser,
  }) => {
    // The upload and its checks, then two people matching and checking the same file by turns.
    test.slow();
    const heading = `Hamlet ${freshMobile().slice(-6)}`;
    await page.goto('/imports/new?kind=accounts');
    await uploadImport(page, 'customers.csv', [
      `Name,Mobile,Town,${heading}`,
      `Kamla Devi,${freshMobile()},Kishangarh,Bandar Sindri`,
      `Ramesh Gurjar,${freshMobile()},Nasirabad,Derathu`,
    ]);
    await expect(place(page, 'Town')).toHaveValue('village');
    await place(page, 'Town').selectOption({ label: 'Farm or business name' });

    const elsewhere = await browser.newContext(signedInAs('executive'));
    const colleague = await elsewhere.newPage();
    const { pathname } = new URL(page.url());
    /** The Executive matches the run's own column to `field`, and checks the rows. */
    const matchElsewhere = async (field: string) => {
      await colleague.goto(`${pathname}?step=columns`);
      await (await hydrated(place(colleague, heading))).selectOption({ label: field });
      // The file names no kind of site, so one is chosen for the villages.
      if (field !== 'Choose a place') {
        await colleague.getByLabel('Site type').selectOption({ index: 1 });
      }
      await colleague.getByRole('button', { name: 'Check the rows' }).click();
      await expect(colleague.getByRole('button', { name: 'Add 2 customers' })).toBeVisible({
        timeout: 60_000,
      });
    };
    await matchElsewhere('Village, now from “Town”');

    const check = page.getByRole('button', { name: 'Check the rows' });
    await check.click();
    const told = page.getByRole('group', { name: 'This changed while it was open on your screen' });
    await expect(told).toBeFocused({ timeout: 45_000 });
    await expect(told).toContainText('Arvind Mehta');
    await expect(told).toContainText(`From “${heading}”`);
    // The other's column came along, and the choice made here stands.
    await expect(place(page, heading)).toHaveValue('village');
    await expect(place(page, 'Town')).toHaveValue('accountName');
    await expectNoAxeViolations(page);
    await check.click();
    const add = page.getByRole('button', { name: 'Add 2 customers' });
    await expect(add).toBeVisible({ timeout: 60_000 });

    // It is matched and checked once more while the question stands.
    await add.click();
    const question = page.getByRole('alertdialog', { name: 'Add 2 customers?' });
    await expect(question.getByText('Every row of the file is added.')).toBeVisible();
    await matchElsewhere('Choose a place');
    await elsewhere.close();
    await question.getByRole('button', { name: 'Add 2 customers' }).click();
    const again = question.getByRole('group', {
      name: 'This changed while it was open on your screen',
    });
    await expect(again).toBeFocused();
    await expect(again).toContainText('Village');
    await expect(again).toContainText('Not in the file');
    await expectNoAxeViolations(page);
    await question.getByRole('button', { name: 'Add 2 customers' }).click();
    await expect(page.getByRole('heading', { name: /^2 customers are added/ })).toBeVisible({
      timeout: 45_000,
    });
  });
});

test.describe('as an Executive', () => {
  test.use(signedInAs('executive'));

  test('adds post offices to the PIN codes, which the lead form then finds', async ({ page }) => {
    // The upload and its checks, matching, checking and adding the rows, then the lead form.
    test.slow();
    await page.goto('/imports/new');
    await page
      .getByRole('main')
      .getByRole('link', { name: /^PIN codes/ })
      .click();
    await expect(page.getByRole('heading', { name: 'PIN codes from a file' })).toBeVisible();
    // One list for every company, so nobody is asked for one.
    await expect(page.getByText('Which company is it for?')).toHaveCount(0);
    // Made-up offices under a PIN no post office uses (9 starts the Army Postal Service's PINs);
    // the last column differs each run, so the same file is taken again.
    await uploadImport(page, 'pin-codes.csv', [
      'Pincode,OfficeName,Taluk,District,StateName,Run',
      `999001,Kherovan B.O,Sotikul,Balvanti,Rajasthan,${freshMobile()}`,
      `999001,Mandravi B.O,Sotikul,Balvanti,Rajasthan,${freshMobile()}`,
    ]);
    await page.getByRole('button', { name: 'Check the rows' }).click();
    await page.getByRole('button', { name: 'Add 2 post offices' }).click({ timeout: 30_000 });
    const question = page.getByRole('alertdialog', { name: 'Add 2 post offices?' });
    await question.getByRole('button', { name: 'Add 2 post offices' }).click();
    await expect(page.getByRole('heading', { name: /^2 post offices are added/ })).toBeVisible({
      timeout: 45_000,
    });
    await noticeGone(page);
    await expectNoAxeViolations(page);

    await page.goto('/leads/new');
    const pin = page.getByLabel('PIN code');
    await pin.fill('999001');
    await expect(page.getByText('Tehsil Sotikul, district Balvanti.')).toBeVisible();
    // Its post offices are offered for the village, by the place each names.
    await expect(page.locator('#lead-village-offices option[value="Kherovan"]')).toHaveCount(1);
    await expectNoAxeViolations(page);
    await pin.fill('999999');
    await expect(
      page.getByText(
        'This PIN is not in the PIN code list. The site is saved and marked for someone to check.',
      ),
    ).toBeVisible();
  });

  test('adds a vendor list: namesakes shown, rows to correct saved, and the way on to the vendors', async ({
    page,
  }) => {
    // The upload and its checks, matching, checking, adding and undoing: one step after another.
    test.slow();
    const run = freshMobile().slice(-6);
    const twice = `Journey twin ${run}`;
    const known = `Journey known ${run}`;
    await page.goto('/procurement/vendors');
    await (await hydrated(page.getByRole('button', { name: 'Add a vendor' }))).click();
    const form = page.getByRole('dialog', { name: 'Add a vendor' });
    await form.getByLabel('Vendor name').fill(known);
    await form.getByLabel('Town or city').fill('Bikaner');
    await form.getByRole('button', { name: 'Save vendor' }).click();
    await expect(page.getByRole('heading', { name: known, level: 1 })).toBeVisible();

    await page.goto('/imports/new?kind=vendors');
    await uploadImport(page, 'vendors.csv', [
      'Vendor,GSTIN,Town,Remarks',
      `${twice},,Ajmer,"=2+2"`,
      // The vendor added above, written in capitals.
      `${known.toUpperCase()},,Bikaner,`,
      `${twice.toUpperCase()},,Beawar,`,
      `,,Kota,"=1+1, run ${run}"`,
    ]);
    // Without the name of the vendor nothing is sent, and the page says what is missing.
    await place(page, 'Vendor').selectOption({ label: 'Choose a place' });
    await expect(page.getByText('Still to match: Vendor name.')).toBeVisible();
    await page.getByRole('button', { name: 'Check the rows' }).click();
    await expect(place(page, 'Vendor')).toBeFocused();
    await place(page, 'Vendor').selectOption({ label: 'Vendor name' });
    await expect(page.getByText('Everything that must be there is matched.')).toBeVisible();
    await page.getByRole('button', { name: 'Check the rows' }).click();

    // The check claims nothing before it happened, and opens on the row that needs a person.
    await expect(page.getByRole('button', { name: 'Add 3 vendors' })).toBeVisible({
      timeout: 60_000,
    });
    await expect(page.getByText('Nothing is added yet.', { exact: false })).toBeVisible();
    await expect(said(page, 'Vendor name: This is missing. Add it in your file.')).toBeVisible();
    await noticeGone(page);
    await expectNoAxeViolations(page);
    await snap(page, 'imports-check', { mask: [page.getByText(run, { exact: false })] });

    // The row to correct, in the file's own columns, with no cell a spreadsheet would work out.
    const download = page.waitForEvent('download');
    await page.getByRole('button', { name: 'Get the rows to correct' }).click();
    const file = await download;
    expect(file.suggestedFilename()).toBe('vendors rows to correct.csv');
    expect((await saved(file)).split('\r\n')).toEqual([
      '\uFEFFVendor,GSTIN,Town,Remarks,What to correct',
      `,,Kota,"'=1+1, run ${run}",Vendor name: This is missing. Add it in your file.`,
      '',
    ]);

    // Three ready rows may already be on the list, and the person decides.
    await page.getByRole('link', { name: /^On the list already\? 3/ }).click();
    await expect(
      said(page, `Same name as a vendor on your list: ${known}, Bikaner.`),
    ).toBeVisible();
    await expect(said(page, 'Same name as row 3, and no GSTIN here.')).toBeVisible();
    await expect(said(page, 'Same name as row 1, and no GSTIN here.')).toBeVisible();
    await expectNoAxeViolations(page);

    await page.getByRole('button', { name: 'Add 3 vendors' }).click();
    const question = page.getByRole('alertdialog', { name: 'Add 3 vendors?' });
    await expect(
      question.getByText('3 of the 3 may already be on your list', { exact: false }),
    ).toBeVisible();
    await expect(question.getByText('1 other row stays out', { exact: false })).toBeVisible();
    await expectNoAxeViolations(page);
    await question.getByRole('button', { name: 'Add 3 vendors' }).click();
    await expect(page.getByRole('heading', { name: '3 vendors are added' })).toBeVisible({
      timeout: 45_000,
    });
    await expect(page.getByRole('region', { name: 'Why rows were left out' })).toContainText(
      'Something required was missing',
    );
    await expectNoAxeViolations(page);
    await expect(page.getByRole('link', { name: 'Open the vendors' })).toHaveAttribute(
      'href',
      '/procurement/vendors',
    );

    // The undo says what it takes back, and takes the file's vendors off the list again.
    await (await hydrated(page.getByRole('button', { name: 'More for this import' }))).click();
    await page.getByRole('menuitem', { name: 'Undo this import' }).click();
    const undo = page.getByRole('alertdialog', { name: 'Undo this import?' });
    await expect(
      undo.getByText('This takes the vendors this file added off the list.', { exact: false }),
    ).toBeVisible();
    await expectNoAxeViolations(page);
    await undo.getByRole('button', { name: 'Undo the import' }).click();
    await expect(page.getByRole('heading', { name: 'This import is taken back' })).toBeVisible({
      timeout: 45_000,
    });
    await expect(
      page.getByText('The vendors this file added were taken off the list.', { exact: false }),
    ).toBeVisible();
  });

  test('brings the rows back when a vendor in them is added meanwhile, and says which row an undo kept', async ({
    page,
    context,
  }) => {
    test.slow();
    const run = freshMobile().slice(-7);
    const fresh = `Journey meanwhile ${run}`;
    const known = `Journey numbered ${run}`;
    const first14 = `08JRNEY${run.slice(-4)}F1Z`;
    const gstin = `${first14}${gstinCheckCharacter(first14)}`;

    // A colleague's tab: the vendors, beside the import. The last one saved stays open there.
    const list = await context.newPage();
    const addVendor = async (name: string, number?: string) => {
      await list.goto('/procurement/vendors');
      await (await hydrated(list.getByRole('button', { name: 'Add a vendor' }))).click();
      const form = list.getByRole('dialog', { name: 'Add a vendor' });
      await form.getByLabel('Vendor name').fill(name);
      if (number !== undefined) await form.getByLabel('GSTIN').fill(number);
      await form.getByRole('button', { name: 'Save vendor' }).click();
      await expect(list.getByRole('heading', { name, level: 1 })).toBeVisible();
    };
    await addVendor(known, gstin);
    const knownPage = list.url();

    await page.goto('/imports/new?kind=vendors');
    await uploadImport(page, 'vendors.csv', [
      'Vendor,GSTIN,Town',
      `${fresh},,Ajmer`,
      `${known},${gstin},Beawar`,
    ]);
    await page.getByRole('button', { name: 'Check the rows' }).click();
    const add = page.getByRole('button', { name: 'Add 2 vendors' });
    const confirm = page
      .getByRole('alertdialog', { name: 'Add 2 vendors?' })
      .getByRole('button', { name: 'Add 2 vendors' });
    await expect(add).toBeVisible({ timeout: 60_000 });
    await expect(page.getByRole('link', { name: /^On the list already\?/ })).toHaveCount(0);

    // The same new vendor is added by hand before the file is: nothing is added without a word.
    await addVendor(fresh);
    await add.click();
    await confirm.click();
    const notice = page.getByRole('alert').filter({ hasText: 'Nothing was added yet' });
    await expect(notice).toContainText(
      'A vendor who may be in this file came onto your list after the rows were checked.',
      { timeout: 45_000 },
    );
    await expect(page.getByRole('link', { name: /^On the list already\? 1/ })).toBeVisible();
    await expect(said(page, `Same name as a vendor on your list: ${fresh}.`)).toBeVisible();
    await expectNoAxeViolations(page);
    await add.click();
    await confirm.click();
    await expect(page.getByRole('heading', { name: '2 vendors are added or updated' })).toBeVisible(
      { timeout: 45_000 },
    );

    // The vendor the file updated is changed by hand, so the undo leaves it as it is and says so.
    await list.goto(knownPage);
    await (await hydrated(list.getByRole('button', { name: `More about ${known}` }))).click();
    await list.getByRole('menuitem', { name: 'Change details' }).click();
    const edit = list.getByRole('dialog', { name: `Change ${known}` });
    await edit.getByLabel('Delivers in, in days').fill('9');
    await edit.getByRole('button', { name: 'Save vendor' }).click();
    await expect(edit).toBeHidden();
    await list.close();

    await (await hydrated(page.getByRole('button', { name: 'More for this import' }))).click();
    await page.getByRole('menuitem', { name: 'Undo this import' }).click();
    await page
      .getByRole('alertdialog', { name: 'Undo this import?' })
      .getByRole('button', { name: 'Undo the import' })
      .click();
    await expect(page.getByRole('heading', { name: 'This import is taken back' })).toBeVisible({
      timeout: 45_000,
    });
    // One vendor is off the list again, and the one changed since is as that person left it.
    await expect(page.getByText('used or changed since', { exact: true })).toBeVisible();
    const rows = page.getByRole('region', { name: 'The rows of the file' });
    await expect(said(page, 'Used or changed since, so it is kept.')).toHaveCount(1);
    await expect(rows.getByRole('link', { name: /^Taken back 2/ })).toBeVisible();
    await expectNoAxeViolations(page);
  });
});

// The screenshot of the imports list: the snapshot company's one import, made by the seed.
test.describe('the imports of the snapshot company', () => {
  test.use(signedInAs('executive'));

  test('the list shows the import', async ({ page }) => {
    await page.goto('/imports');
    await showCompany(page, SNAPSHOT_COMPANY.name);
    await expect(said(page, SNAPSHOT_IMPORT_FILE)).toBeVisible();
    await expectNoAxeViolations(page);
    await snap(page, 'imports-list');
  });
});
