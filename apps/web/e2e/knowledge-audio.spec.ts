// The WAV writer alone: the package's index loads the contracts, whose JSON a journey cannot import.
import { writeWav } from '@shakti/voice/recording';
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
import { READER_RECORDING, SNAPSHOT_RECORDING, seededUsers } from './support/users';

// Recordings in Files (docs/03-roadmap-appendix/phase2.md §6.4, K3). No speech service runs in the
// journeys (no `SARVAM_API_KEY`): a recording uploaded here waits for search until a person types
// its transcript, which the stand-in embeddings then read; the seed's two recordings were read with
// a transcript already. Every recording and transcript is synthetic.

/** Half a second of a quiet tone, as a 16-bit WAV. */
function recording(): Buffer {
  const samples = new Int16Array(8_000);
  for (let i = 0; i < samples.length; i += 1) {
    samples[i] = Math.round(600 * Math.sin((2 * Math.PI * 330 * i) / 16_000));
  }
  return Buffer.from(writeWav({ sampleRate: 16_000, channels: 1, samples }));
}

test.describe('as an Executive', () => {
  test.use(signedInAs('executive'));

  test('uploads a recording, types its transcript where no speech service runs, and finds it', async ({
    page,
  }) => {
    test.setTimeout(150_000);
    const word = `tank${projectName().replace(/[^a-z]/g, '')}${Date.now().toString(36)}`;
    const title = `Water tank visit ${word}`;
    await page.goto('/knowledge');
    await (await hydrated(page.getByRole('button', { name: 'Add a file' }))).click();
    const dialog = page.getByRole('dialog', { name: 'Add a file' });
    // An MP3 is refused before a byte is sent, with a sentence that asks for a WAV.
    const input = dialog.locator('input[type="file"]');
    await input.setInputFiles({ name: 'visit.mp3', mimeType: 'audio/mpeg', buffer: recording() });
    await expect(
      dialog.getByText('Save an MP3, M4A or OGG recording as a WAV file first.', { exact: false }),
    ).toBeVisible();
    await input.setInputFiles({ name: 'visit.wav', mimeType: 'audio/wav', buffer: recording() });
    await expect(dialog.getByText('To be added: visit.wav')).toBeVisible({ timeout: 45_000 });
    await dialog.getByLabel('Name', { exact: true }).fill(title);
    await dialog.getByLabel('For', { exact: true }).selectOption({ label: 'Shakti Supreme' });
    await expectNoAxeViolations(page);
    await dialog.getByRole('button', { name: 'Add the file' }).click();
    await expect(dialog).toBeHidden({ timeout: 45_000 });

    // No speech service here: the recording waits to be read and says why.
    const row = rowOf(tableOrCards(page, 'Files'), title);
    await expect(row.getByText('Waiting to be read')).toBeVisible({ timeout: 45_000 });
    await expect(row.getByText('Recording')).toBeVisible();
    await row.getByRole('link', { name: title }).click();

    await expect(page.getByRole('heading', { name: title, level: 1 })).toBeVisible();
    await expect(page.getByLabel(`Play the recording ${title}`)).toBeVisible();
    await expect(page.getByText('This file is not read yet')).toBeVisible();
    await expect(page.getByText('The words of this recording are not written yet.')).toBeVisible();
    await expectNoAxeViolations(page);

    // The words are read until More opens the box to correct them.
    const more = page.getByRole('button', { name: `More actions for ${title}` });
    await (await hydrated(more)).click();
    await page.getByRole('menuitem', { name: 'Correct the words' }).click();
    const said = page.getByLabel('What was said');
    await page.getByRole('button', { name: 'Save the words' }).click();
    await expect(page.getByText('Write what was said before you save.')).toBeVisible();
    await said.fill(`Tank ${word} ki safai har mahine. Customer ka number 9876543210 hai.`);
    // Leaving with words that are not saved asks first.
    await page.getByRole('button', { name: 'Cancel', exact: true }).click();
    const leaving = page.getByRole('alertdialog').or(page.getByRole('dialog'));
    await expect(leaving).toBeVisible();
    await page.keyboard.press('Escape');
    await expect(said).toHaveValue(/9876543210/);
    await expectNoAxeViolations(page);
    await page.getByRole('button', { name: 'Save the words' }).click();
    await expect(
      page.getByText('Saved. The search finds the new words in a few minutes.'),
    ).toBeVisible();
    // Read again from the words, the phone number covered.
    await expect(page.getByText('This file is not read yet')).toHaveCount(0, { timeout: 45_000 });
    await expect(page.getByText(/\[phone\]/)).toBeVisible({ timeout: 45_000 });
    await expect(page.getByText('9876543210')).toHaveCount(0);
    await expect(page.getByText('Words corrected')).toBeVisible();

    await page.goto('/knowledge');
    await (
      await hydrated(page.getByLabel('Find a file, or words inside one'))
    ).fill(`tank ${word} ki safai`);
    const hit = page
      .getByRole('region', { name: 'Words inside files' })
      .getByRole('listitem')
      .filter({ hasText: title });
    await expect(hit).toBeVisible({ timeout: 45_000 });
    await expect(hit).toContainText(`Tank ${word} ki safai har mahine.`);
  });

  test('hears a recording above its words, and may correct them', async ({ page }) => {
    await page.goto(`/knowledge/files/${seededUsers().recordings.snapshot}`);
    await expect(
      page.getByRole('heading', { name: SNAPSHOT_RECORDING.title, level: 1 }),
    ).toBeVisible();
    await expect(page.getByText('Management and Accounts')).toBeVisible();
    await expect(page.getByText(SNAPSHOT_RECORDING.transcript)).toBeVisible();
    await expect(page.getByLabel('What was said', { exact: true })).toHaveCount(0);
    await expectNoAxeViolations(page);
    // The browser's own player is drawn differently as it loads the recording.
    await snap(page, 'knowledge-recording', {
      mask: [page.locator('audio'), page.locator('main time')],
    });
  });
});

test.describe('as an Executive, with a recording the browser cannot play', () => {
  test.use(signedInAs('executive'));

  test('asks for one new address, then says so and offers it to download (K3 re-check N2)', async ({
    page,
  }) => {
    test.setTimeout(90_000);
    // Each address of the recording answers bytes no browser plays, after more than the 5 seconds
    // under which a failure is taken as the file's own: the first failure signs a new address.
    const addresses = new Set<string>();
    await page.route('**/*', async (route) => {
      const request = route.request();
      if (request.resourceType() !== 'media') return route.fallback();
      addresses.add(request.url());
      await new Promise((resolve) => setTimeout(resolve, 5_500));
      return route.fulfill({
        status: 200,
        contentType: 'audio/wav',
        body: Buffer.from('this is not a recording'),
      });
    });
    await page.goto(`/knowledge/files/${seededUsers().recordings.snapshot}`);
    await expect(
      page.getByRole('heading', { name: SNAPSHOT_RECORDING.title, level: 1 }),
    ).toBeVisible();
    await expect(
      page.getByText(
        'This browser cannot play this recording. Download it to play it on your device.',
      ),
    ).toBeVisible({ timeout: 45_000 });
    const downloadButton = page.getByRole('button', { name: 'Download recording' });
    await expect(downloadButton).toBeVisible();
    await expect(page.locator('audio')).toHaveCount(0);
    expect(addresses.size).toBe(2);
    // No address is asked for again once the page has said so.
    await page.waitForTimeout(6_000);
    expect(addresses.size).toBe(2);
    await expectNoAxeViolations(page);
    // The button saves the recording to the device: an address made for download, not a player
    // (review L2).
    const saved = page.waitForEvent('download');
    await downloadButton.click();
    const download = await saved;
    expect(download.suggestedFilename()).not.toBe('');
    expect(await download.failure()).toBeNull();
    expect(addresses.size).toBe(2);
  });
});

test.describe('as a tele-caller', () => {
  test.use(signedInAs('teleCaller'));

  test('reads a staff recording’s words and cannot change it', async ({ page }) => {
    await page.goto(`/knowledge/files/${seededUsers().recordings.reader}`);
    await expect(
      page.getByRole('heading', { name: READER_RECORDING.title, level: 1 }),
    ).toBeVisible();
    await expect(page.getByText(READER_RECORDING.transcript)).toBeVisible();
    await expect(page.getByRole('button', { name: /^More actions for/ })).toHaveCount(0);
    await expectNoAxeViolations(page);
  });
});

test.describe('as a tele-caller of the snapshot company', () => {
  test.use(signedInAs('snapshotCaller'));

  test('never sees a management recording, in the list or by its address', async ({ page }) => {
    await page.goto('/knowledge');
    await expect(page.getByRole('heading', { name: 'Files', level: 1 })).toBeVisible();
    await expect(page.getByRole('link', { name: SNAPSHOT_RECORDING.title })).toHaveCount(0);
    await page.goto(`/knowledge/files/${seededUsers().recordings.snapshot}`);
    // The not-found screen, as for any address the caller may not read.
    await expect(
      page
        .getByRole('heading', { name: 'We couldn’t find this screen' })
        .or(page.getByRole('heading', { name: "We couldn't find this screen" })),
    ).toBeVisible();
    await expect(page.getByRole('link', { name: 'Go to the home screen' })).toBeVisible();
    await expect(
      page.getByRole('heading', { name: SNAPSHOT_RECORDING.title, level: 1 }),
    ).toHaveCount(0);
    await expect(page.getByText(SNAPSHOT_RECORDING.transcript)).toHaveCount(0);
  });
});
