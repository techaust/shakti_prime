import { wordDocument } from './support/docx';
import {
  expect,
  expectNoAxeViolations,
  projectName,
  signedInAs,
  snap,
  test,
} from './support/fixtures';
import { SNAPSHOT_VAULT, storageStatePath } from './support/users';

// The Knowledge Vault (docs/03-roadmap-appendix/phase1.md §8.4, PRD AI-01). The journeys' app runs with the
// fake AI transport (`AI_TRANSPORT=fake`, playwright.config.ts): a Word file is read by the app's
// own Word reader, its passages are embedded by the stand-in, which puts texts that share words
// close together, and the search finds them. Every text is synthetic.

const WORD = 'application/vnd.openxmlformats-officedocument.wordprocessingml.document';

test.describe('as an Executive', () => {
  test.use(signedInAs('executive'));

  test('uploads a Word file, sees it read for search, and finds it', async ({ page }) => {
    // Upload, checks, reading and search in turn, each with its own wait.
    test.setTimeout(150_000);
    // A word of this run's own, so the search finds this run's file and no earlier one.
    const word = `drip${projectName().replace(/[^a-z]/g, '')}${Date.now().toString(36)}`;
    const title = `Irrigation notes ${word}`;
    await page.goto('/knowledge');
    await expect(page.getByRole('heading', { name: 'Knowledge', level: 1 })).toBeVisible();
    await expectNoAxeViolations(page);

    await page.getByRole('button', { name: 'Add a file' }).click();
    const dialog = page.getByRole('dialog');
    await expect(
      dialog.getByRole('heading', { name: 'Add a file to the Knowledge Vault' }),
    ).toBeVisible();
    await dialog.getByLabel('Title').fill(title);
    // For one company, so the snapshot company's screen never lists it.
    await dialog.getByLabel('For').selectOption({ label: 'Shakti Supreme' });
    await expect(dialog.getByLabel('Who can find it')).toHaveValue('staff_ai_ok');
    await expectNoAxeViolations(page);
    await dialog.locator('input[type="file"]').setInputFiles({
      name: 'Irrigation notes.docx',
      mimeType: WORD,
      buffer: wordDocument([
        'Irrigation notes',
        `Run the ${word} line for twenty minutes at sunrise.`,
        'Flush the filters once a month.',
      ]),
    });
    // The checks run in the app itself on this machine (no queue), then the uploader says so.
    await expect(dialog.getByText('Uploaded and checked. Add it to the vault.')).toBeVisible({
      timeout: 45_000,
    });
    await dialog.getByRole('button', { name: 'Add to the vault' }).click();
    await expect(dialog).toBeHidden({ timeout: 45_000 });
    await expect(page.getByText('Added. The file is being read for search.')).toBeVisible();

    // The app reads it at once on this machine; the list is read again until it is ready.
    const card = page.getByRole('listitem').filter({ hasText: title });
    await expect(card.getByText('Ready to search')).toBeVisible({ timeout: 45_000 });
    await expect(card.getByText('Shakti Supreme')).toBeVisible();
    await expect(card.getByText('All staff')).toBeVisible();

    await page.getByLabel('What do you want to know?').fill(`when to run the ${word} line`);
    await page.getByRole('button', { name: 'Search', exact: true }).click();
    const hit = page.getByRole('listitem').filter({ hasText: `From ${title}` });
    await expect(hit).toBeVisible({ timeout: 45_000 });
    await expect(
      hit.getByText(`Run the ${word} line for twenty minutes at sunrise.`),
    ).toBeVisible();
    await expectNoAxeViolations(page);

    // The file itself, from its page: a Word document is saved, under the name it was added with.
    await page.getByRole('link', { name: title }).first().click();
    await expect(page.getByRole('heading', { name: title, level: 1 })).toBeVisible();
    await expectNoAxeViolations(page);
    const saved = page.waitForEvent('download');
    await page.getByRole('button', { name: 'Download file' }).click();
    const download = await saved;
    expect(download.suggestedFilename()).toBe('Irrigation notes.docx');
    expect(await download.failure()).toBeNull();
  });

  test('adds a file for the whole group, which management of another company opens and staff cannot', async ({
    page,
    browser,
  }) => {
    test.setTimeout(150_000);
    // For management, so no staff screen of another journey ever lists it.
    const title = `Group notes ${projectName().replace(/[^a-z]/g, '')}${Date.now().toString(36)}`;
    await page.goto('/knowledge');
    await page.getByRole('button', { name: 'Add a file' }).click();
    const dialog = page.getByRole('dialog');
    await dialog.getByLabel('Title').fill(title);
    await dialog.getByLabel('For').selectOption({ label: 'Every company' });
    await dialog.getByLabel('Who can find it').selectOption('management');
    await dialog.locator('input[type="file"]').setInputFiles({
      name: 'Group notes.docx',
      mimeType: WORD,
      buffer: wordDocument(['Group notes', 'The yearly plan of every company.']),
    });
    await expect(dialog.getByText('Uploaded and checked. Add it to the vault.')).toBeVisible({
      timeout: 45_000,
    });
    await dialog.getByRole('button', { name: 'Add to the vault' }).click();
    await expect(dialog).toBeHidden({ timeout: 45_000 });
    const card = page.getByRole('listitem').filter({ hasText: title });
    await expect(card.getByText('Ready to search')).toBeVisible({ timeout: 45_000 });
    const address = await card.getByRole('link', { name: title }).getAttribute('href');
    if (address === null) throw new Error('the file links to its page');

    // An Executive of the snapshot company alone, where the upload is not stored.
    const elsewhere = await browser.newContext({
      storageState: storageStatePath('snapshotExecutive'),
    });
    const other = await elsewhere.newPage();
    await other.goto(address);
    await expect(other.getByRole('heading', { name: title, level: 1 })).toBeVisible();
    const saved = other.waitForEvent('download');
    await other.getByRole('button', { name: 'Download file' }).click();
    expect(await (await saved).failure()).toBeNull();
    await elsewhere.close();

    // A tele-caller given the address sees no such page.
    const staff = await browser.newContext({ storageState: storageStatePath('snapshotCaller') });
    const refused = await staff.newPage();
    await refused.goto(address);
    await expect(refused.getByRole('heading').first()).toBeVisible();
    await expect(refused.getByText(title)).toHaveCount(0);
    await staff.close();

    await card.getByRole('button', { name: 'Archive' }).click();
    await page.getByRole('dialog').getByRole('button', { name: 'Archive' }).click();
    await expect(page.getByText('Archived. The file no longer appears in search.')).toBeVisible();
  });
});

test.describe('as a tele-caller of the snapshot company', () => {
  test.use(signedInAs('snapshotCaller'));

  test('searches the staff knowledge and cannot change the vault', async ({ page }) => {
    await page.goto('/knowledge');
    await expect(page.getByRole('heading', { name: 'Knowledge', level: 1 })).toBeVisible();
    const card = page.getByRole('listitem').filter({ hasText: SNAPSHOT_VAULT.title });
    await expect(card.getByText('Ready to search')).toBeVisible();
    await expect(page.getByRole('button', { name: 'Add a file' })).toHaveCount(0);
    await expect(card.getByRole('button', { name: 'Archive' })).toHaveCount(0);

    await page.getByLabel('What do you want to know?').fill(SNAPSHOT_VAULT.question);
    await page.getByRole('button', { name: 'Search', exact: true }).click();
    const hit = page.getByRole('listitem').filter({ hasText: `From ${SNAPSHOT_VAULT.title}` });
    await expect(hit.first()).toBeVisible();
    await expect(
      hit.first().getByText('Clean the solar panels every two weeks', { exact: false }),
    ).toBeVisible();
    await expectNoAxeViolations(page);
    await snap(page, 'knowledge');

    // Words no file holds: the search says so, and offers no passage in their place.
    await page.getByLabel('What do you want to know?').fill('xqzv blorptang wibblefrotz');
    await page.getByRole('button', { name: 'Search', exact: true }).click();
    await expect(
      page.getByText('Nothing in the files you can read matches this. Try other words.'),
    ).toBeVisible();
    await expect(hit).toHaveCount(0);
    await expectNoAxeViolations(page);
  });
});
