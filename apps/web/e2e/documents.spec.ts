import {
  expect,
  expectNoAxeViolations,
  hydrated,
  projectName,
  signedInAs,
  snap,
  tableOrCards,
  test,
  rowOf,
  tableOrCards,
} from './support/fixtures';
import { pdfOf } from './support/pdf';
import { solidPng } from './support/png';
import { DOCUMENTS_JOURNEY } from './support/users';

// J3 customer documents (docs/03-roadmap-appendix/phase4.md §6.3): the Project Manager sees a
// customer's bill and identity paper, the identity paper's number only as its last four digits,
// and uploads documents that are checked, masked and filed; the Field Engineer who looks after the
// customer sees the bill and no identity paper; the Executive keeps the requirements.

const { entityId, filed, uploads, uploadedAadhaar } = DOCUMENTS_JOURNEY;
const customerPage = (accountId: string) =>
  `/customers/${accountId}?company=${String(entityId)}&view=papers`;

test.describe('a customer’s documents, for the Project Manager', () => {
  test.use(signedInAs('projectManager'));

  test('shows the requirements, the bill and the identity paper with its last four digits only', async ({
    page,
  }) => {
    await page.goto(customerPage(filed.accountId));
    const section = page.getByRole('region', { name: 'Papers' });
    const papers = tableOrCards(page, 'Papers');
    await expect(papers.getByText('Identity or bank paper')).toBeVisible();
    await expect(papers.getByText(`Aadhaar number ending ${filed.lastFour}`)).toBeVisible();
    await expect(section.getByRole('button', { name: 'Open the Identity proof' })).toBeVisible();
    // The survey asks for site photos too, which the customer has not given yet.
    const needed = page.getByRole('region', { name: 'Still needed' });
    await expect(needed.getByText('Needed for: Survey').first()).toBeVisible();
    await expectNoAxeViolations(page);
    await snap(page, 'customer-documents');

    // The masked copy opens in a new tab through a short-lived address.
    const opened = page.waitForEvent('popup');
    await section.getByRole('button', { name: 'Open the Identity proof' }).click();
    const tab = await opened;
    // The journeys' file store serves it from the app itself.
    await expect.poll(() => tab.url()).toContain('/api/v1/files/local/');
    await tab.close();
  });

  test('uploads a bill and an identity paper, each checked, masked and filed', async ({ page }) => {
    // The masking step needs the English OCR model on the server (`OCR_LANG_PATH`); without it
    // every customer document is refused before it is kept, as it must be.
    test.skip(
      (process.env.OCR_LANG_PATH ?? '') === '',
      'the journeys’ server has no masking step here',
    );
    // Two uploads, each checked and masked page by page before it is filed.
    test.setTimeout(180_000);
    const customer = uploads[projectName()];
    await page.goto(customerPage(customer.accountId));
    const section = page.getByRole('region', { name: 'Papers' });
    const papers = [
      {
        requirement: 'Electricity bill',
        kind: 'electricity_bill',
        name: 'Electricity bill.png',
        mimeType: 'image/png',
        buffer: solidPng(400, 240),
      },
      {
        requirement: 'Identity proof',
        kind: 'identity_proof',
        name: 'Identity proof.pdf',
        mimeType: 'application/pdf',
        buffer: Buffer.from(await pdfOf([`Aadhaar No ${uploadedAadhaar}`])),
      },
    ] as const;
    for (const paper of papers) {
      // The view's own Add a paper, so a second try finds it whatever the first one filed.
      await (await hydrated(section.getByRole('button', { name: 'Add a paper' }))).click();
      const dialog = page.getByRole('dialog');
      await expect(dialog.getByRole('heading', { name: 'Add a paper' })).toBeVisible();
      await dialog.getByLabel('What it is needed for').selectOption({ label: paper.requirement });
      // A requirement that takes one kind of document chooses it.
      await expect(dialog.getByLabel('What it is')).toHaveValue(paper.kind);
      await expectNoAxeViolations(page);
      await dialog.locator('input[type="file"]').setInputFiles({
        name: paper.name,
        mimeType: paper.mimeType,
        buffer: paper.buffer,
      });
      await expect(page.getByText('The paper is added.')).toBeVisible({ timeout: 90_000 });
      await expect(dialog).toBeHidden();
    }
    await expect(
      section.getByRole('button', { name: 'Open the Electricity bill' }).first(),
    ).toBeVisible();
    // The identity paper's number shows only as its last four digits.
    await expect(
      tableOrCards(page, 'Papers')
        .getByText(`Aadhaar number ending ${uploadedAadhaar.slice(-4)}`)
        .first(),
    ).toBeVisible();
    await expect(page.getByText(uploadedAadhaar.slice(0, 9))).toHaveCount(0);
    await expect(page.getByText(uploadedAadhaar.replaceAll(' ', '').slice(0, 8))).toHaveCount(0);

    // Its masked copy, a PDF, opens in a new tab, which the journeys' headless browser saves
    // rather than shows, so the tab's fetch of it is what is checked.
    const fetched = page
      .context()
      .waitForEvent('response', (r) => r.url().includes('/api/v1/files/local/'));
    const opened = page.waitForEvent('popup');
    await section.getByRole('button', { name: 'Open the Identity proof' }).first().click();
    const tab = await opened;
    const response = await fetched;
    expect(response.status()).toBe(200);
    expect(await response.headerValue('content-type')).toBe('application/pdf');
    await tab.close();
  });
});

test.describe('a customer’s documents, for the Field Engineer who looks after the customer', () => {
  test.use(signedInAs('fieldEngineer'));

  test('shows the bill and no identity paper, nor any of its digits', async ({ page }) => {
    await page.goto(customerPage(filed.accountId));
    const section = page.getByRole('region', { name: 'Papers' });
    await expect(section.getByRole('button', { name: 'Open the Electricity bill' })).toBeVisible();
    await expect(section.getByRole('button', { name: 'Open the Identity proof' })).toHaveCount(0);
    await expect(section.getByText('Identity or bank paper')).toHaveCount(0);
    await expect(page.getByText(filed.lastFour)).toHaveCount(0);
    await expectNoAxeViolations(page);
  });
});

test.describe('Settings › Papers to collect, for the Executive', () => {
  test.use(signedInAs('executive'));

  test('lists the papers under their steps, and saves one', async ({ page }) => {
    await page.goto('/settings/document-requirements');
    await expect(page.getByRole('heading', { name: 'Papers to collect', level: 1 })).toBeVisible();
    // The page's title streams in after its content; axe needs it (document-title).
    await expect(page).toHaveTitle(/^Papers to collect · /);
    const survey = tableOrCards(page, 'Papers of Site survey');
    await expect(rowOf(survey, 'Electricity bill').first()).toContainText('Must have');
    await expectNoAxeViolations(page);
    await snap(page, 'document-requirements');

    await (await hydrated(survey.getByRole('link', { name: 'Property papers' }))).click();
    await expect(page.getByRole('heading', { name: 'Property papers', level: 1 })).toBeVisible();
    const must = page.getByLabel('The step cannot finish without it');
    await hydrated(must);
    const was = await must.isChecked();
    await expectNoAxeViolations(page);
    // Nothing changed is said, not saved; a tick is counted, and put back it is none.
    await page.getByRole('button', { name: 'Save changes' }).click();
    await expect(page.getByText('Nothing has changed, so there is nothing to save.')).toBeVisible();
    await must.setChecked(!was);
    await expect(
      page.getByRole('status').filter({ hasText: '1 change not saved', visible: true }),
    ).toBeVisible();
    await must.setChecked(was);
    // Another kind of paper is accepted and taken off again, so every run finds the seeded ones.
    const kind = page.getByLabel('Agreement', { exact: true });
    for (const on of [true, false]) {
      await (await hydrated(kind)).setChecked(on);
      await page.getByRole('button', { name: 'Save changes' }).click();
      await expect(page.getByText('Property papers is saved.').first()).toBeVisible();
      await expect(rowOf(survey, 'Property papers')).toContainText(
        on ? 'Property papers or agreement' : 'Property papers',
      );
      if (on) await survey.getByRole('link', { name: 'Property papers' }).click();
    }
  });
});
