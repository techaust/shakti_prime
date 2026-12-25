import type { Page } from '@playwright/test';
import { gstinCheckCharacter } from '@shakti/contracts';
import {
  dataGrid,
  expect,
  expectNoAxeViolations,
  hydrated,
  rowOf,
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
 * then reads it and opens its job.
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
  const job = page.getByRole('heading', { name: `Import of ${name}`, level: 1 });
  const leftToPerson = page.getByText(
    'Uploaded. The check is taking a while. Choose Read the file in a moment.',
  );
  await expect(async () => {
    if (await job.isVisible()) return;
    const read = page.getByRole('button', { name: 'Read the file' });
    if ((await leftToPerson.isVisible()) && (await read.isEnabled())) await read.click();
    // The job screen reads the whole file back, so it may take a moment after the read.
    await expect(job).toBeVisible({ timeout: 15_000 });
  }).toPass({ timeout: 120_000, intervals: [1_000, 2_000, 5_000] });
  await expect(page.getByRole('heading', { name: 'Match the columns' })).toBeVisible();
}

test.describe('as a GM', () => {
  test.use(signedInAs('gm'));

  test('uploads a spreadsheet of leads and opens its job', async ({ page }) => {
    // The upload and its checks come between three pages, each read by axe.
    test.slow();
    await page.goto('/imports');
    await expect(page.getByRole('heading', { name: 'Imports', level: 1 })).toBeVisible();
    await expectNoAxeViolations(page);

    await page.getByRole('link', { name: 'New import' }).first().click();
    await expect(page.getByRole('heading', { name: 'New import', level: 1 })).toBeVisible();
    await expectNoAxeViolations(page);
    await snap(page, 'imports-upload');
    // The PIN code list is for all four companies at once, which a GM of one does not work in.
    await expect(
      page.getByLabel('What the file holds').locator('option', { hasText: 'PIN code list' }),
    ).toHaveCount(0);

    await uploadImport(page, 'leads.csv', [
      'Name,Mobile,Village',
      'Geeta Devi,98290 11111,Ajmer',
      'Suresh Jat,98290 22222,Beawar',
      `Harish Saini,${freshMobile()},Kekri`,
    ]);
    await expectNoAxeViolations(page);
    // The "We read N rows" notice fades on its own; the picture waits for it to close.
    await expect(page.locator('[data-sonner-toast]')).toHaveCount(0, { timeout: 30_000 });
    await snap(page, 'imports-job', { mask: [page.getByText(/, started /)] });
  });

  test('uploads a list with an Aadhaar column, which the import leaves out and says so', async ({
    page,
  }) => {
    // The upload and its checks come before the job page, as for any file.
    test.slow();
    await page.goto('/imports/new');
    const run = freshMobile();
    await uploadImport(page, 'subsidy-applicants.csv', [
      'Name,Mobile,Village,Aadhaar No,Address',
      `Bhanwari Devi,${run},Pisangan,2345 6789 0123,"Ward 4, near the school"`,
      `Mohan Lal,${freshMobile()},Srinagar,3456-7890-1234,"Plot 9, UID 4567 8901 2345"`,
    ]);
    const notes = page.getByRole('region', { name: 'What this import does not keep' });
    await expect(
      notes.getByText(
        'The column “Aadhaar No” holds Aadhaar numbers, so it was left out and is not kept.',
      ),
    ).toBeVisible();
    await expect(
      notes.getByText(
        'One Aadhaar number written in another column was hidden, all but its last four digits.',
      ),
    ).toBeVisible();
    // The column is not offered for matching, and no number of it reaches the page.
    await expect(page.getByText('2345 6789 0123')).toHaveCount(0);
    await expect(page.locator('body')).not.toContainText('4567 8901');
    await expectNoAxeViolations(page);
    // The floating notice of the upload fades on its own; the picture waits for it to close.
    await expect(page.locator('[data-sonner-toast]')).toHaveCount(0, { timeout: 30_000 });
    await snap(page, 'imports-identity-left-out', {
      mask: [page.getByText(/, started /), page.getByText(/^Top row of the file: /)],
    });
  });

  test('uploads a spreadsheet of customers, matches its columns and checks its rows', async ({
    page,
  }) => {
    // The upload and its checks, then matching and checking the rows: one step after another.
    test.slow();
    await page.goto('/imports/new');
    await page.getByLabel('What the file holds').selectOption({ label: 'Customers' });
    await expect(
      page.getByText('Rows with the same mobile number become one customer.'),
    ).toBeVisible();
    const repeated = freshMobile();
    await uploadImport(page, 'customers.csv', [
      'Name,Mobile,Village',
      `Kamla Devi,${repeated},Kishangarh`,
      `Kamla Devi,${repeated},Ajmer`,
      `Ramesh Gurjar,${freshMobile()},Nasirabad`,
    ]);
    await expectNoAxeViolations(page);
    // The file names villages but no kind of site: one is chosen for every row.
    await page
      .getByRole('listitem')
      .filter({ has: page.getByRole('heading', { name: 'Site type', level: 3 }) })
      .getByLabel('For rows with this empty')
      .selectOption({ index: 1 });
    await page.getByRole('button', { name: 'Check the rows' }).click();
    // Matching, then checking every row against the customers already there.
    await expect(page.getByRole('button', { name: 'Add 2 customers' })).toBeVisible({
      timeout: 60_000,
    });
    // The second row of one mobile number is folded into the first customer, with its other site.
    await page.getByLabel('Show').selectOption({ label: 'All rows' });
    await expect(
      page
        .getByText(
          'Same mobile number as row 1. Its company and its site are added to that customer.',
        )
        // The rows show as a table on a wide screen and as cards on a phone.
        .filter({ visible: true }),
    ).toBeVisible();
    await expectNoAxeViolations(page);
  });
});

test.describe('as an Executive', () => {
  test.use(signedInAs('executive'));

  test('adds post offices to the PIN code list, which the lead form then finds', async ({
    page,
  }) => {
    // The upload and its checks, matching, checking and adding the rows, then the lead form.
    test.slow();
    await page.goto('/imports/new');
    await page.getByLabel('Company', { exact: true }).selectOption({ label: 'Shakti Supreme' });
    await page.getByLabel('What the file holds').selectOption({ label: 'PIN code list' });
    await expectNoAxeViolations(page);
    // Made-up offices under a PIN no post office uses (9 starts the Army Postal Service's PINs);
    // the last column differs each run, so the same file is taken again.
    await uploadImport(page, 'pin-codes.csv', [
      'Pincode,OfficeName,Taluk,District,StateName,Run',
      `999001,Kherovan B.O,Sotikul,Balvanti,Rajasthan,${freshMobile()}`,
      `999001,Mandravi B.O,Sotikul,Balvanti,Rajasthan,${freshMobile()}`,
    ]);
    // The notice that the file was read goes away on its own; axe waits until it has, since a
    // notice fading out is measured against the page behind it.
    const read = page.getByText(/^We read 2 rows from pin-codes\.csv\.$/);
    await page.getByRole('button', { name: 'Check the rows' }).click();
    await page.getByRole('button', { name: 'Add 2 offices' }).click({ timeout: 30_000 });
    await expect(page.getByRole('heading', { name: 'PIN codes added' })).toBeVisible({
      timeout: 45_000,
    });
    await expect(read).toBeHidden({ timeout: 15_000 });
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

  test('adds a vendor list: namesakes shown, rows to correct downloaded, and the way on to the vendors', async ({
    page,
  }) => {
    // The upload and its checks, matching, checking, adding and undoing: one step after another.
    test.slow();
    const run = freshMobile().slice(-6);
    const twice = `Journey twin ${run}`;
    const known = `Journey known ${run}`;
    await page.goto('/procurement/vendors');
    await (await hydrated(page.getByRole('button', { name: 'Add vendor' }))).click();
    const form = page.getByRole('dialog', { name: 'Add a vendor' });
    await form.getByLabel('Vendor name').fill(known);
    await form.getByLabel('Town or city').fill('Bikaner');
    await form.getByRole('button', { name: 'Save vendor' }).click();
    await expect(page.getByRole('dialog', { name: known })).toBeVisible();

    await page.goto('/imports/new');
    await page.getByLabel('Company', { exact: true }).selectOption({ label: 'Shakti Supreme' });
    await page.getByLabel('What the file holds').selectOption({ label: 'Vendors' });
    await uploadImport(page, 'vendors.csv', [
      'Vendor,GSTIN,Town,Remarks',
      `${twice},,Ajmer,"=2+2"`,
      // The vendor added above, written in capitals.
      `${known.toUpperCase()},,Bikaner,`,
      `${twice.toUpperCase()},,Beawar,`,
      `,,Kota,"=1+1, run ${run}"`,
    ]);
    await expect(page.getByText('The vendor name must come from the file.')).toBeVisible();
    await expect(page.getByText(/post office/i)).toHaveCount(0);
    const read = page.getByText(/^We read 4 rows from vendors\.csv\.$/);
    await page.getByRole('button', { name: 'Check the rows' }).click();

    // The check claims nothing before it happened, and names no choice it does not offer.
    await expect(page.getByRole('button', { name: 'Add 3 vendors' })).toBeVisible({
      timeout: 60_000,
    });
    await expect(page.getByRole('region', { name: 'What happened to each row' })).toHaveCount(0);
    await expect(
      page
        .getByText('Vendor name: This is missing. Add it in your file.')
        .filter({ visible: true }),
    ).toBeVisible();
    await expect(read).toBeHidden({ timeout: 15_000 });
    await expectNoAxeViolations(page);

    // The row to correct, in the file's own columns, with no cell a spreadsheet would work out.
    const download = page.waitForEvent('download');
    await page.getByRole('button', { name: 'Download rows to correct' }).click();
    const saved = await download;
    expect(saved.suggestedFilename()).toBe('vendors rows to correct.csv');
    const chunks: Buffer[] = [];
    for await (const chunk of await saved.createReadStream()) chunks.push(chunk as Buffer);
    expect(Buffer.concat(chunks).toString('utf8').split('\r\n')).toEqual([
      '\uFEFFVendor,GSTIN,Town,Remarks,What to correct',
      `,,Kota,"'=1+1, run ${run}",Vendor name: This is missing. Add it in your file.`,
      '',
    ]);

    // Three ready rows may already be on the list, and the person decides.
    await expect(
      page.getByText('3 rows ready to add may already be on your list.', { exact: false }),
    ).toBeVisible();
    await page
      .getByLabel('Show', { exact: true })
      .selectOption({ label: 'Rows that may already be on your list' });
    const found = (text: string) =>
      page.getByText(text, { exact: false }).filter({ visible: true });
    await expect(found(`Same name as a vendor on your list: ${known}, Bikaner.`)).toBeVisible();
    await expect(found('Same name as row 3, and no GSTIN here.')).toBeVisible();
    await expect(found('Same name as row 1, and no GSTIN here.')).toBeVisible();
    await expectNoAxeViolations(page);

    await page.getByRole('button', { name: 'Add 3 vendors' }).click();
    await expect(page.getByRole('heading', { name: 'Vendors added or updated' })).toBeVisible({
      timeout: 45_000,
    });
    await expect(page.getByText('3 vendors were added or updated from this file.')).toBeVisible();
    const counts = page.getByRole('region', { name: 'What happened to each row' });
    await expect(counts.getByRole('row', { name: /^Added as new records/ })).toContainText('3');
    await expectNoAxeViolations(page);
    await expect(page.getByRole('link', { name: 'See the vendors' })).toHaveAttribute(
      'href',
      '/procurement/vendors',
    );

    // The undo says what it takes back, and takes the file's vendors off the list again.
    await page.getByRole('button', { name: 'Undo this import' }).click();
    const undo = page.getByRole('dialog', { name: 'Undo this import?' });
    await expect(
      undo.getByText('This takes the vendors this file added off the list.', { exact: false }),
    ).toBeVisible();
    await expectNoAxeViolations(page);
    await undo.getByRole('button', { name: 'Undo import' }).click();
    await expect(page.getByRole('heading', { name: 'Import undone' })).toBeVisible({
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

    // A colleague's tab: the vendor list, beside the import.
    const list = await context.newPage();
    const addVendor = async (name: string, number?: string) => {
      await list.goto('/procurement/vendors');
      await (await hydrated(list.getByRole('button', { name: 'Add vendor' }))).click();
      const form = list.getByRole('dialog', { name: 'Add a vendor' });
      await form.getByLabel('Vendor name').fill(name);
      if (number !== undefined) await form.getByLabel('GSTIN').fill(number);
      await form.getByRole('button', { name: 'Save vendor' }).click();
      await expect(list.getByRole('dialog', { name })).toBeVisible();
    };
    await addVendor(known, gstin);

    await page.goto('/imports/new');
    await page.getByLabel('Company', { exact: true }).selectOption({ label: 'Shakti Supreme' });
    await page.getByLabel('What the file holds').selectOption({ label: 'Vendors' });
    await uploadImport(page, 'vendors.csv', [
      'Vendor,GSTIN,Town',
      `${fresh},,Ajmer`,
      `${known},${gstin},Beawar`,
    ]);
    await page.getByRole('button', { name: 'Check the rows' }).click();
    const add = page.getByRole('button', { name: 'Add 2 vendors' });
    await expect(add).toBeVisible({ timeout: 60_000 });
    await expect(page.getByText('may already be on your list', { exact: false })).toHaveCount(0);

    // The same new vendor is added by hand before the file is: nothing is added without a word.
    await addVendor(fresh);
    await add.click();
    await expect(
      page.getByRole('alert').filter({
        hasText:
          'A vendor who may be in this file came onto your list after the rows were checked.',
      }),
    ).toBeVisible({ timeout: 45_000 });
    await expect(
      page.getByText('1 row ready to add may already be on your list.', { exact: false }),
    ).toBeVisible();
    await expectNoAxeViolations(page);
    await add.click();
    await expect(page.getByRole('heading', { name: 'Vendors added or updated' })).toBeVisible({
      timeout: 45_000,
    });

    // The vendor the file updated is changed by hand, so the undo leaves it as it is and says so.
    await list.goto('/procurement/vendors');
    await (await hydrated(list.getByLabel('Find a vendor'))).fill(known);
    await dataGrid(list, 'Vendors')
      .getByRole('button', { name: `Open ${known}` })
      .click();
    const sheet = list.getByRole('dialog', { name: known });
    await sheet.getByRole('button', { name: 'Edit', exact: true }).click();
    const edit = list.getByRole('dialog', { name: `Edit ${known}` });
    await edit.getByLabel('Delivery time in days').fill('9');
    await edit.getByRole('button', { name: 'Save vendor' }).click();
    await expect(edit).toBeHidden();
    await list.close();

    await page.getByRole('button', { name: 'Undo this import' }).click();
    await page
      .getByRole('dialog', { name: 'Undo this import?' })
      .getByRole('button', { name: 'Undo import' })
      .click();
    await expect(page.getByRole('heading', { name: 'Import undone' })).toBeVisible({
      timeout: 45_000,
    });
    const grid = dataGrid(page, 'Rows of this file');
    await expect(rowOf(grid, known).getByText('Kept, because it is in use')).toBeVisible();
    await expect(rowOf(grid, fresh).getByText('Taken back')).toBeVisible();
    const counts = page.getByRole('region', { name: 'What happened to each row' });
    await expect(counts.getByRole('row', { name: /^Added, then taken back/ })).toContainText('1');
    await expect(counts.getByRole('row', { name: /^Kept, because it is in use/ })).toContainText(
      '1',
    );
    await expectNoAxeViolations(page);
  });
});

// The screenshot of the imports list: the snapshot company's one import, made by the seed.
test.describe('the imports of the snapshot company', () => {
  test.use(signedInAs('executive'));

  test('the list shows the import', async ({ page }) => {
    await page.goto('/imports');
    await showCompany(page, SNAPSHOT_COMPANY.name);
    await expect(dataGrid(page, 'Imports').getByText(SNAPSHOT_IMPORT_FILE)).toBeVisible();
    await expectNoAxeViolations(page);
    await snap(page, 'imports-list');
  });
});
