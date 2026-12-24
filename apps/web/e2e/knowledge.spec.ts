import { wordDocument } from './support/docx';
import {
  expect,
  expectNoAxeViolations,
  hydrated,
  projectName,
  rowOf,
  signedInAs,
  snap,
  tableOrCards,
  test,
} from './support/fixtures';
import { SNAPSHOT_VAULT, storageStatePath } from './support/users';

// Files, the Knowledge Vault (docs/03-roadmap-appendix/phase1.md §8.4, PRD AI-01). The journeys' app runs with the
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
    await expect(page.getByRole('heading', { name: 'Files', level: 1 })).toBeVisible();
    await expectNoAxeViolations(page);

    await (await hydrated(page.getByRole('button', { name: 'Add a file' }))).click();
    const dialog = page.getByRole('dialog', { name: 'Add a file' });
    // The file comes first, and its name fills the box until the person writes another.
    await dialog.locator('input[type="file"]').setInputFiles({
      name: 'Irrigation notes.docx',
      mimeType: WORD,
      buffer: wordDocument([
        'Irrigation notes',
        `Run the ${word} line for twenty minutes at sunrise.`,
        'Flush the filters once a month.',
      ]),
    });
    await expect(dialog.getByText('To be added: Irrigation notes.docx')).toBeVisible({
      timeout: 45_000,
    });
    await expect(dialog.getByLabel('Name', { exact: true })).toHaveValue('Irrigation notes');
    await dialog.getByLabel('Name', { exact: true }).fill(title);
    // For one company, so the snapshot company's page never lists it.
    await dialog.getByLabel('For', { exact: true }).selectOption({ label: 'Shakti Supreme' });
    await expect(dialog.getByRole('radio', { name: 'All staff' })).toBeChecked();
    await expectNoAxeViolations(page);
    // The checks run in the app itself on this machine (no queue).
    await dialog.getByRole('button', { name: 'Add the file' }).click();
    await expect(dialog).toBeHidden({ timeout: 45_000 });
    await expect(
      page.getByText('The file is added. It can be searched in a few minutes.'),
    ).toBeVisible();

    // The app reads it at once on this machine; the list is read again until it is ready, and
    // then has nothing to say of it.
    const row = rowOf(tableOrCards(page, 'Files'), title);
    await expect(row).toBeVisible();
    await expect(row).toContainText('Shakti Supreme');
    await expect(row.getByText('Being read')).toHaveCount(0, { timeout: 45_000 });

    // The words found inside it lead to their place in the file.
    await page.getByLabel('Find a file, or words inside one').fill(`run the ${word} line`);
    const inside = page.getByRole('region', { name: 'Words inside files' });
    const hit = inside.getByRole('listitem').filter({ hasText: title });
    await expect(hit).toBeVisible({ timeout: 45_000 });
    await expect(hit).toContainText(`Run the ${word} line for twenty minutes at sunrise.`);
    await expectNoAxeViolations(page);
    await hit.getByRole('link').click();
    await expect(page.getByRole('heading', { name: title, level: 1 })).toBeVisible();
    await expect(page).toHaveURL(/\/knowledge\/files\/[0-9a-f-]{36}\?part=\d+&find=/);
    const place = page.getByRole('region', { name: /The place you opened$/ });
    await expect(place.locator('mark', { hasText: word })).toBeVisible();
    await expectNoAxeViolations(page);
    // Back goes to the same words, still in the box.
    await page.getByRole('link', { name: 'Files with these words' }).click();
    await expect(page.getByLabel('Find a file, or words inside one')).toHaveValue(
      `run the ${word} line`,
    );
    await page.goBack();

    // The file itself, from its page: a Word document is saved, under the name it was added with.
    const saved = page.waitForEvent('download');
    await (await hydrated(page.getByRole('button', { name: 'Download file' }))).click();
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
    await (await hydrated(page.getByRole('button', { name: 'Add a file' }))).click();
    const dialog = page.getByRole('dialog', { name: 'Add a file' });
    await dialog.getByLabel('Name', { exact: true }).fill(title);
    await dialog.getByLabel('For', { exact: true }).selectOption({ label: 'Every company' });
    await dialog.getByRole('radio', { name: 'Management and Accounts' }).check();
    await dialog.locator('input[type="file"]').setInputFiles({
      name: 'Group notes.docx',
      mimeType: WORD,
      buffer: wordDocument(['Group notes', 'The yearly plan of every company.']),
    });
    await expect(dialog.getByText('To be added: Group notes.docx')).toBeVisible({
      timeout: 45_000,
    });
    // The name typed before the file came is kept.
    await expect(dialog.getByLabel('Name', { exact: true })).toHaveValue(title);
    await dialog.getByRole('button', { name: 'Add the file' }).click();
    await expect(dialog).toBeHidden({ timeout: 45_000 });
    const row = rowOf(tableOrCards(page, 'Files'), title);
    await expect(row).toBeVisible();
    await expect(row.getByText('Being read')).toHaveCount(0, { timeout: 45_000 });
    const address = await row.getByRole('link', { name: title }).getAttribute('href');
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

    // It is archived from its own page, which asks first and goes back to the list.
    await row.getByRole('link', { name: title }).click();
    await page.getByRole('button', { name: `More actions for ${title}` }).click();
    await page.getByRole('menuitem', { name: 'Archive the file' }).click();
    const question = page.getByRole('alertdialog', { name: 'Archive this file?' });
    await expect(question).toContainText('This cannot be undone.');
    await expectNoAxeViolations(page);
    await question.getByRole('button', { name: 'Archive the file' }).click();
    await expect(page.getByText('The file is archived.')).toBeVisible();
    await expect(page).toHaveURL(/\/knowledge$/);
    await expect(row).toHaveCount(0);
  });
});

test.describe('as a tele-caller of the snapshot company', () => {
  test.use(signedInAs('snapshotCaller'));

  test('finds a file and a place inside it, and cannot change anything', async ({ page }) => {
    await page.goto('/knowledge');
    await expect(page.getByRole('heading', { name: 'Files', level: 1 })).toBeVisible();
    await expect(rowOf(tableOrCards(page, 'Files'), SNAPSHOT_VAULT.title)).toBeVisible();
    await expect(page.getByRole('button', { name: 'Add a file' })).toHaveCount(0);

    const box = await hydrated(page.getByLabel('Find a file, or words inside one'));
    await box.fill(SNAPSHOT_VAULT.question);
    const inside = page.getByRole('region', { name: 'Words inside files' });
    const hit = inside.getByRole('listitem').filter({ hasText: SNAPSHOT_VAULT.title }).first();
    await expect(hit).toContainText('Clean the solar panels every two weeks');
    await expectNoAxeViolations(page);
    await snap(page, 'knowledge');

    // The file opens at that place, its words marked.
    await hit.getByRole('link').click();
    await expect(page.getByRole('heading', { name: SNAPSHOT_VAULT.title, level: 1 })).toBeVisible();
    const place = page.getByRole('region', { name: /The place you opened$/ });
    await expect(place).toContainText('Clean the solar panels every two weeks');
    await expect(place.locator('mark').first()).toBeVisible();
    await expect(page.getByRole('button', { name: /^More actions for/ })).toHaveCount(0);
    await expectNoAxeViolations(page);
    await snap(page, 'knowledge-file', { mask: [page.locator('main time')] });
    await page.goBack();

    // Words no file holds: the page says so, and offers no place in their stead.
    await (await hydrated(box)).fill('xqzv blorptang wibblefrotz');
    await expect(inside.getByText('No file is close to these words.')).toBeVisible();
    await expect(inside.getByRole('listitem')).toHaveCount(0);
    await expect(page.getByText('No file has these words in its name.')).toBeVisible();
    await expectNoAxeViolations(page);
  });
});
