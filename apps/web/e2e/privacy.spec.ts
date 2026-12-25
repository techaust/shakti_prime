import type { Page } from '@playwright/test';
import {
  dataGrid,
  expect,
  expectNoAxeViolations,
  hydrated,
  projectName,
  rowOf,
  savedMessagesGone,
  signedInAs,
  signedOut,
  snap,
  test,
} from './support/fixtures';
import { expectAllInSight } from './support/in-sight';
import {
  PRIVACY_JOURNEY,
  PRIVACY_NUMBER_CHAT,
  privacyJourneyOf,
  privacySharedNotes,
} from './support/users';

// DP1's privacy rights (docs/runs/phase7/dp1-privacy-rights.md). The seed gives each project a
// customer of company 1 with one person, and two more whose persons are erased, made again after a
// run erased them (`e2e/setup/privacy.ts`). The Executive logs a case where the person asks to see
// their records, takes it in hand, prepares the copy (the worker builds it in the app's own
// process, as no queue is set up locally), downloads it and marks the case answered; logs an
// erasure, confirms it and reads what the law kept (DP1b: with the subsidy application of the
// customer's project), and is told first of a customer merged into another's; records an incident, when the Board was told,
// a step and the close; and saves RCREF's grievance officer, which the public notice shows, and
// reads the missing-officer notice of a company with none.
// On a customer two people share she chooses Keep or Erase for each record nothing shows whose, one
// by one, before the erasure, which the answer to the person then names (fu-erase-own); an order
// under way holds back what it stands on until it is closed, and the list then says that the case can be
// finished; and an erasure about a lead of such a
// customer asks for the person.
// The General Manager reads the register and a case and cannot change them, nor what an erasure
// asks about; a tele-caller opens neither. Anyone can read the
// privacy notice, linked from the landing and sign-in pages.

const REGISTER = `/admin/privacy?company=${String(PRIVACY_JOURNEY.entityId)}`;

/** Logs a case about the person found by name, and opens its page. */
async function logCase(page: Page, kind: string, person: string, asked: string): Promise<void> {
  await page.goto(REGISTER);
  await expect(page.getByRole('heading', { name: 'Privacy cases', level: 1 })).toBeVisible();
  await (await hydrated(page.getByRole('button', { name: 'Log a case' }))).click();
  const dialog = page.getByRole('dialog', { name: 'Log a privacy case' });
  await dialog.getByLabel('They ask to').selectOption({ label: kind });
  await dialog.getByLabel('The person is').selectOption({ label: "A customer's person" });
  await dialog.getByLabel('Find the person').fill(person);
  await dialog.getByRole('button', { name: 'Find', exact: true }).click();
  await dialog.getByRole('radio', { name: new RegExp(person) }).check();
  await dialog.getByLabel('What they asked').fill(asked);
  await expectNoAxeViolations(page);
  await dialog.getByRole('button', { name: 'Log case' }).click();
  await expect(page.getByRole('heading', { name: kind, level: 1 })).toBeVisible();
  await expect(page.getByText(asked)).toBeVisible();
}

test.describe('as the Executive, privacy cases', () => {
  test.use(signedInAs('executive'));

  test('answers a person who asks to see their records with a masked copy they can download', async ({
    page,
  }) => {
    const j = privacyJourneyOf(projectName());
    const asked = `Sent a letter asking for everything we hold, ${String(Date.now()).slice(-6)}`;
    await logCase(page, 'See their records', j.person, asked);
    await expect(page.getByText('Waits for someone to start work on it')).toBeVisible();
    await expect(page.getByText('Start work on this case to prepare a copy.')).toBeVisible();
    await page.getByRole('button', { name: 'Start work' }).click();
    await expect(page.getByText('In progress', { exact: true })).toBeVisible();
    await (await hydrated(page.getByRole('button', { name: 'Prepare a copy' }))).click();
    // The worker builds the copy in the app's own process, often before the page has refreshed;
    // until it has, the page says it is being prepared and offers to check again.
    const downloadCopy = page.getByRole('button', { name: 'Download the copy' });
    await expect(async () => {
      if (await downloadCopy.isVisible()) return;
      await expect(page.getByRole('status').filter({ hasText: 'Being prepared' })).toBeVisible();
      await page.getByRole('button', { name: 'Check again' }).click();
      await expect(downloadCopy).toBeVisible({ timeout: 2_000 });
    }).toPass({ timeout: 30_000 });
    await expect(page.getByText('The copy is ready to send')).toBeVisible();
    await expect(page.getByText(/^People: 1 record$/)).toBeVisible();
    await expectNoAxeViolations(page);
    // Masked: each date (when it came, the day it is due, until when the copy downloads) and the
    // question's run-specific tail.
    await snap(page, 'privacy-case-copy-ready', {
      mask: [
        page.getByText(/Received \d/),
        page.getByText(/^Due by \d/),
        page.getByText(/^\d{2}-\d{2}-\d{4}$/),
        page.getByText(asked),
        page.getByText(/Ready to download until/),
      ],
    });
    const download = page.waitForEvent('download');
    await page.getByRole('button', { name: 'Download the copy' }).click();
    expect((await download).suggestedFilename()).toMatch(/^Records \d{2}-\d{2}-\d{4}\.zip$/);

    await page.getByRole('button', { name: 'Mark answered' }).click();
    const answer = page.getByRole('dialog', { name: 'Mark this case answered' });
    await answer
      .getByLabel('What they were told')
      .fill('We sent the copy of your records by email.');
    await answer.getByRole('button', { name: 'Mark answered' }).click();
    await expect(page.getByText('Answered', { exact: true })).toBeVisible();
    await expect(page.getByRole('button', { name: 'Mark answered' })).toHaveCount(0);
  });

  test('erases a person once confirmed, and shows what the law kept and why', async ({ page }) => {
    const j = privacyJourneyOf(projectName());
    await logCase(page, 'Erase their records', j.erasePerson, 'Asked on the phone to be forgotten');
    await page.getByRole('button', { name: 'Start work' }).click();
    await expect(page.getByRole('button', { name: 'Start work' })).toHaveCount(0);
    await savedMessagesGone(page);
    // The customer's page, for the chat afterwards: the case leads to it from what goes unasked.
    await page.getByRole('link', { name: 'Show them' }).click();
    const customer = await page
      .getByRole('link', { name: j.eraseFarm, exact: true })
      .first()
      .getAttribute('href');
    await (await hydrated(page.getByRole('button', { name: 'Erase their records' }))).click();
    const erase = page.getByRole('dialog', { name: "Erase this person's records" });
    await expect(erase.getByText("This can't be undone.")).toBeVisible();
    await expect(
      erase.getByText(
        'In a WhatsApp chat, the messages go, theirs and ours, and the files they sent. The paper of an order or a quote we keep stays.',
      ),
    ).toBeVisible();
    // Which person of that name, what goes, and that the answer's address goes with it.
    await expect(erase.getByText(`(on the customer ${j.eraseFarm}, phone ending`)).toBeVisible();
    await expect(erase.getByText('These are theirs, so they are erased too:')).toBeVisible();
    await expect(erase.getByText('Write down where to send the answer first.')).toBeVisible();
    await expectNoAxeViolations(page);
    await snap(page, 'privacy-erase-dialog', { element: erase });
    await erase.getByRole('button', { name: 'Erase records' }).click();
    await expect(erase.getByText('Tick the box to confirm.')).toBeVisible();
    await erase.getByLabel("I understand the records can't be brought back.").check();
    await erase.getByRole('button', { name: 'Erase records' }).click();
    await expect(page.getByRole('heading', { name: 'What was kept, and why' })).toBeVisible();
    // The record of changes is always kept; DP1b: so is the subsidy application of the
    // customer's rooftop project, named with its reason.
    await expect(
      page.getByText(/^The record of who did what, without personal details: the law requires/),
    ).toBeVisible();
    await expect(
      page.getByText(
        'Subsidy applications, their steps and the papers sent to the electricity company: records the subsidy scheme asks us to keep',
      ),
    ).toBeVisible();
    await expect(page.getByText('Details erased', { exact: true })).toBeVisible();
    // The button that asked is gone, so a keyboard goes on from the section's heading.
    await expect(page.getByRole('heading', { name: 'Erasing their records' })).toBeFocused();
    // Both sides of the chat, what an assistant drafted in it, and where a name may still stand.
    await expect(page.getByText('2 WhatsApp messages', { exact: true })).toBeVisible();
    await expect(
      page.getByText('1 suggestion an assistant wrote about them', { exact: true }),
    ).toBeVisible();
    await expect(
      page.getByText('which is removed 90 days after it was last used.', { exact: false }),
    ).toBeVisible();
    await savedMessagesGone(page);
    await snap(page, 'privacy-erased', {
      mask: [page.getByText(/Received \d/), page.getByText(/\d{2}-\d{2}-\d{4}/)],
    });
    await expect(page.getByRole('button', { name: 'Refuse' })).toHaveCount(0);
    await expectNoAxeViolations(page);

    await page.getByRole('button', { name: 'Mark answered' }).click();
    const answer = page.getByRole('dialog', { name: 'Mark this case answered' });
    // The person is told where a name may still stand, in the words of the page.
    await expect(answer.getByLabel('What they were told')).toHaveValue(
      /We don't search free text for a name\.[\s\S]*is removed 90 days after it was last used\.$/,
    );
    await answer
      .getByLabel('What they were told')
      .fill('Your records are erased; we keep only the record of changes the law requires.');
    await answer.getByRole('button', { name: 'Mark answered' }).click();
    await expect(page.getByText('Answered', { exact: true })).toBeVisible();

    // The chat stays with its times, and says for each message that its words were erased.
    await page.goto(customer ?? '');
    await expect(page.getByText('The words of this message were erased.')).toHaveCount(2);
    await expect(page.getByText(j.erasePerson)).toHaveCount(0);
    await expectNoAxeViolations(page);
  });

  test('says that a customer merged into the person’s is erased too, before it is confirmed', async ({
    page,
  }) => {
    const j = privacyJourneyOf(projectName());
    await logCase(page, 'Erase their records', j.joinedPerson, 'Asked by letter to be forgotten');
    await page.getByRole('button', { name: 'Start work' }).click();
    await (await hydrated(page.getByRole('button', { name: 'Erase their records' }))).click();
    const erase = page.getByRole('dialog', { name: "Erase this person's records" });
    await expect(
      erase.getByText(
        "Another customer was merged into this person's customer. That customer's details are erased too.",
      ),
    ).toBeVisible();
    await expect(
      erase.getByText(
        "If a customer was merged by mistake, undo that merge on the customer's page first. It can't be undone after this.",
      ),
    ).toBeVisible();
    await expectNoAxeViolations(page);
    await erase.getByLabel("I understand the records can't be brought back.").check();
    await erase.getByRole('button', { name: 'Erase records' }).click();
    await expect(page.getByText('Details erased', { exact: true })).toBeVisible();
    await expect(page.getByText('2 customer records')).toBeVisible();

    await page.getByRole('button', { name: 'Mark answered' }).click();
    const answer = page.getByRole('dialog', { name: 'Mark this case answered' });
    await answer.getByLabel('What they were told').fill('Your records are erased.');
    await answer.getByRole('button', { name: 'Mark answered' }).click();
    await expect(page.getByText('Answered', { exact: true })).toBeVisible();
  });

  test('chooses Keep or Erase for each record nothing shows whose, then erases, and the answer names what was kept', async ({
    page,
  }) => {
    const j = privacyJourneyOf(projectName());
    const [gate, named] = privacySharedNotes(j.sharedPerson);
    await logCase(page, 'Erase their records', j.sharedPerson, 'Asked by letter to be forgotten');
    await page.getByRole('button', { name: 'Start work' }).click();
    await expect(
      page.getByRole('heading', { name: 'Choose what happens to these records' }),
    ).toBeVisible();
    await expect(page.getByText('4 of 4 records still need a choice.')).toBeVisible();
    // A file never filed is its uploader's alone to see: the page says whom to ask.
    await expect(
      page.getByText('Only Neha Saini, who uploaded this file, can see it.', { exact: false }),
    ).toBeVisible();
    await expect(page.getByText('Journey paper.pdf')).toHaveCount(0);
    await expect(page.getByText('Mentions this person')).toBeVisible();
    await expect(
      page.getByText('If you keep this, the other people on this customer can get it', {
        exact: false,
      }),
    ).toBeVisible();
    await expect(
      page.getByText(`Other people on the same customer: ${j.sharedOther}.`),
    ).toBeVisible();
    await expect(page.getByRole('button', { name: 'Mark answered' })).toHaveCount(0);
    await expectNoAxeViolations(page);
    // The notice of what was just done would lie over the page in the picture.
    await expect(page.locator('[data-sonner-toast]')).toHaveCount(0, { timeout: 30_000 });
    await snap(page, 'privacy-choices', {
      mask: [
        page.getByText(/Received \d/),
        page.getByText(/^Due by \d/),
        page.getByText(/^\d{2}-\d{2}-\d{4}$/),
      ],
    });

    // Erased too soon: nothing runs, and the focus goes to the first record.
    const eraseButton = page.getByRole('button', { name: 'Erase their records' });
    await (await hydrated(eraseButton)).click();
    await expect(page.getByText('Choose Erase or Keep for each record first.')).toBeVisible();
    await expect(page.getByRole('dialog')).toHaveCount(0);
    const lead = page.getByRole('group', { name: /Choose for: Enquiry/ });
    await expect(lead.getByRole('radio', { name: 'Keep' })).toBeFocused();
    // By the keyboard: the space bar chooses.
    await page.keyboard.press('Space');
    await expect(page.getByText('3 of 4 records still need a choice.')).toBeVisible();
    const first = page.getByRole('group', { name: new RegExp(gate) });
    await first.getByText('Erase', { exact: true }).click();
    await expect(page.getByText('2 of 4 records still need a choice.')).toBeVisible();
    // A choice can change until the erasure.
    await first.getByText('Keep', { exact: true }).click();
    const second = page.getByRole('group', { name: new RegExp(named.slice(0, 40)) });
    await second.getByText('Erase', { exact: true }).click();
    await expect(page.getByText('1 of 4 records still needs a choice.')).toBeVisible();
    const upload = page.getByRole('group', { name: /Choose for: File/ });
    await upload.getByText('Keep', { exact: true }).click();
    await expect(page.getByText('You have chosen for every record.')).toBeVisible();
    // Each was saved as it was made.
    await expect(async () => {
      await page.reload();
      await expect(first.getByRole('radio', { name: 'Keep' })).toBeChecked({ timeout: 2_000 });
      await expect(second.getByRole('radio', { name: 'Erase' })).toBeChecked({ timeout: 2_000 });
    }).toPass({ timeout: 30_000 });
    await expect(lead.getByRole('radio', { name: 'Keep' })).toBeChecked();

    await (await hydrated(eraseButton)).click();
    const erase = page.getByRole('dialog', { name: "Erase this person's records" });
    await expect(erase.getByText('You chose to erase: 1 note.')).toBeVisible();
    await expect(
      erase.getByText(
        'You chose to keep: 1 enquiry, 1 note, and 1 file. The answer to this person says so.',
      ),
    ).toBeVisible();
    await expectNoAxeViolations(page);
    await erase.getByLabel("I understand the records can't be brought back.").check();
    await erase.getByRole('button', { name: 'Erase records' }).click();
    await expect(page.getByText(/^Details erased/)).toBeVisible();
    await expect(
      page.getByText("Notes: we could not tell whether they are this person's", { exact: false }),
    ).toBeVisible();
    await expect(
      page.getByRole('heading', { name: 'Choose what happens to these records' }),
    ).toHaveCount(0);

    await page.getByRole('button', { name: 'Mark answered' }).click();
    const answer = page.getByRole('dialog', { name: 'Mark this case answered' });
    await expect(answer.getByLabel('What they were told')).toHaveValue(
      /We have erased your records\.[\s\S]*- Notes: we could not tell whether they are yours/,
    );
    await expectNoAxeViolations(page);
    await answer.getByRole('button', { name: 'Mark answered' }).click();
    await expect(page.getByText('Answered', { exact: true })).toBeVisible();
  });

  test('leaves a chat on a phone somebody else has too out of the copy until it is marked as theirs', async ({
    page,
  }) => {
    const j = privacyJourneyOf(projectName());
    await logCase(page, 'See their records', j.numberPerson, 'Asked by letter for a copy');
    await expect(page.getByText("Chats we can't tell are theirs")).toHaveCount(0);
    await page.getByRole('button', { name: 'Start work' }).click();
    await expect(
      page.getByRole('heading', { name: "Chats we can't tell are theirs" }),
    ).toBeVisible();
    await expect(page.getByText(PRIVACY_NUMBER_CHAT, { exact: true })).toBeVisible();
    const chat = page.getByRole('group', { name: /Whose chat this is/ });
    await expect(chat.getByRole('radio', { checked: true })).toHaveCount(0);
    await expectNoAxeViolations(page);
    await savedMessagesGone(page);
    await snap(page, 'privacy-copy-chat', {
      mask: [page.getByText(/Received \d/), page.getByText(/^\d{2}-\d{2}-\d{4}$/)],
    });
    const saved = page.waitForResponse((r) => r.request().method() === 'POST' && r.ok());
    await (await hydrated(chat.getByText('Theirs', { exact: true }))).click();
    await saved;
    await page.reload();
    await expect(chat.getByRole('radio', { name: 'Theirs', exact: true })).toBeChecked();
    // The copy then holds it, with their name and number.
    await (await hydrated(page.getByRole('button', { name: 'Prepare a copy' }))).click();
    await expect(async () => {
      await page.reload();
      await expect(page.getByText(/^WhatsApp messages: 1 record$/)).toBeVisible({ timeout: 2_000 });
    }).toPass({ timeout: 30_000 });
    await (await hydrated(page.getByRole('button', { name: 'Mark answered' }))).click();
    const answer = page.getByRole('dialog', { name: 'Mark this case answered' });
    await answer.getByLabel('What they were told').fill('We sent the copy by post.');
    await answer.getByRole('button', { name: 'Mark answered' }).click();
    await expect(page.getByText('Answered', { exact: true })).toBeVisible();
    await expect(chat).toHaveCount(0);
  });

  test('is asked about a chat on a phone somebody else has too, and tells the person it was kept', async ({
    page,
  }) => {
    const j = privacyJourneyOf(projectName());
    await logCase(page, 'Erase their records', j.numberPerson, 'Asked by letter to be forgotten');
    await page.getByRole('button', { name: 'Start work' }).click();
    await expect(page.getByText('Someone else has the same phone number,')).toBeVisible();
    await expect(page.getByText('Other people are on the same customer')).toHaveCount(0);
    await expect(page.getByText('1 of 1 records still needs a choice.')).toBeVisible();
    await expect(page.getByText(PRIVACY_NUMBER_CHAT, { exact: true })).toBeVisible();
    await expect(page.getByText('This chat is not on any customer.')).toBeVisible();
    await expectNoAxeViolations(page);
    await savedMessagesGone(page);
    await snap(page, 'privacy-chat-same-number', {
      mask: [page.getByText(/Received \d/), page.getByText(/^\d{2}-\d{2}-\d{4}$/)],
    });
    const chat = page.getByRole('group', { name: /Choose for: WhatsApp chat/ });
    await (await hydrated(chat.getByText('Keep', { exact: true }))).click();
    await expect(page.getByText('You have chosen for every record.')).toBeVisible();
    await (await hydrated(page.getByRole('button', { name: 'Erase their records' }))).click();
    const erase = page.getByRole('dialog', { name: "Erase this person's records" });
    await expect(erase.getByText('You chose to keep: 1 WhatsApp chat.')).toBeVisible();
    await erase.getByLabel("I understand the records can't be brought back.").check();
    await erase.getByRole('button', { name: 'Erase records' }).click();
    await expect(page.getByText('Details erased', { exact: true })).toBeVisible();
    await page.getByRole('button', { name: 'Mark answered' }).click();
    const answer = page.getByRole('dialog', { name: 'Mark this case answered' });
    await expect(answer.getByLabel('What they were told')).toHaveValue(
      /- WhatsApp chats: we could not tell whether they are yours or belong to someone else/,
    );
    await expectNoAxeViolations(page);
    await savedMessagesGone(page);
    await snap(page, 'privacy-answer-draft', { element: answer });
    await answer.getByRole('button', { name: 'Mark answered' }).click();
    await expect(page.getByText('Answered', { exact: true })).toBeVisible();
  });

  test('waits for an order under way, and erases what is left once it is cancelled', async ({
    page,
  }) => {
    const j = privacyJourneyOf(projectName());
    await logCase(page, 'Erase their records', j.orderPerson, 'Asked by letter to be forgotten');
    await page.getByRole('button', { name: 'Start work' }).click();
    // Before anything goes: the open order by its number, and each record that goes unasked.
    await expect(page.getByText('They have an open order')).toBeVisible();
    const orderNo = page.getByRole('link', { name: /^JRW\/SO\// });
    await expect(orderNo).toBeVisible();
    await page.getByRole('link', { name: 'Show them' }).click();
    await expect(page.getByRole('link', { name: 'Hide them' })).toBeVisible();
    await expect(page.getByText('Journey order village, Jaipur')).toBeVisible();
    await expectNoAxeViolations(page);
    await expect(page.locator('[data-sonner-toast]')).toHaveCount(0, { timeout: 30_000 });
    await snap(page, 'privacy-before-erasing', {
      mask: [
        page.getByText(/Received \d/),
        page.getByText(/^Due by \d/),
        page.getByText(/^\d{2}-\d{2}-\d{4}$/),
        orderNo,
      ],
    });
    await (await hydrated(page.getByRole('button', { name: 'Erase their records' }))).click();
    const erase = page.getByRole('dialog', { name: "Erase this person's records" });
    await erase.getByLabel("I understand the records can't be brought back.").check();
    await erase.getByRole('button', { name: 'Erase records' }).click();
    await expect(page.getByText('Some records wait for an open order')).toBeVisible();
    // The case stays open: it is neither answered nor refused while something waits.
    await expect(page.getByRole('button', { name: 'Mark answered' })).toHaveCount(0);
    await expect(page.getByRole('button', { name: 'Refuse' })).toHaveCount(0);
    await expect(page.getByText('Waits for an order', { exact: true })).toBeVisible();
    const waits = page.getByRole('list', { name: 'Records that wait for an order' });
    await expect(waits.getByRole('listitem')).toHaveCount(2);
    await expectNoAxeViolations(page);
    // The notice of what was just done would lie over the page in the picture.
    await expect(page.locator('[data-sonner-toast]')).toHaveCount(0, { timeout: 30_000 });
    await snap(page, 'privacy-waits-for-order', {
      mask: [
        page.getByText(/Received \d/),
        page.getByText(/^\d{2}-\d{2}-\d{4}$/),
        page.getByText(/^Erased on/),
        waits,
      ],
    });
    const address = page.url();

    // Too soon: the order is still open.
    const left = page.getByRole('button', { name: 'Erase what is left' });
    await (await hydrated(left)).click();
    const again = page.getByRole('dialog', { name: 'Erase what is left' });
    await again.getByLabel("I understand the records can't be brought back.").check();
    await again.getByRole('button', { name: 'Erase records' }).click();
    await expect(
      again.getByText('The order these records are needed for is still open.', { exact: false }),
    ).toBeVisible();
    await again.getByRole('button', { name: 'Cancel' }).click();
    await expect(left).toBeFocused();

    // The customer's page says that they are to be erased, and a note is written all the same.
    await waits.getByRole('link').first().click();
    await page.getByRole('link', { name: j.orderFarm }).click();
    await expect(page.getByText('Someone here asked us to erase their records')).toBeVisible();
    const history = page.getByRole('region', { name: 'History' });
    await (await hydrated(history.getByRole('button', { name: 'Add note' }))).click();
    const note = page.getByRole('dialog');
    await note.getByLabel('Note', { exact: true }).fill('Rang to ask when the order comes');
    await note.getByRole('button', { name: 'Add', exact: true }).click();
    await expect(history.getByText('Rang to ask when the order comes')).toBeVisible();
    await expectNoAxeViolations(page);

    await page.goto(address);
    await waits.getByRole('link').first().click();
    await (await hydrated(page.getByRole('button', { name: 'Cancel the order' }))).click();
    const cancel = page.getByRole('dialog', { name: 'Cancel this order' });
    await cancel.getByLabel('Why it is cancelled').fill('The customer asked to be forgotten');
    await cancel.getByRole('button', { name: 'Cancel the order' }).click();
    await expect(page.getByText('Cancelled', { exact: true }).first()).toBeVisible();

    // What was written meanwhile goes with the rest, and the last question says so.
    await page.goto(address);
    await expect(page.getByText('Written since then, and theirs as well: 1 note.')).toBeVisible();
    await expectNoAxeViolations(page);
    await (await hydrated(left)).click();
    await expect(
      again.getByText('Written since then, and theirs, so erased too: 1 note.'),
    ).toBeVisible();
    await again.getByLabel("I understand the records can't be brought back.").check();
    await again.getByRole('button', { name: 'Erase records' }).click();
    await expect(page.getByText('Some records wait for an open order')).toHaveCount(0);
    await expect(page.getByRole('heading', { name: 'Erasing their records' })).toBeFocused();
    await page.getByRole('button', { name: 'Mark answered' }).click();
    const answer = page.getByRole('dialog', { name: 'Mark this case answered' });
    await answer.getByRole('button', { name: 'Mark answered' }).click();
    await expect(page.getByText('Answered', { exact: true })).toBeVisible();
  });

  test('sees in the list which case can be finished, its order closed, and finishes it', async ({
    page,
  }) => {
    await page.goto(REGISTER);
    // One for each project, all alike: any of them is this one's to finish.
    const ready = rowOf(dataGrid(page, 'Privacy cases'), 'Can be finished now');
    await expect(ready.first()).toBeVisible();
    await expect(ready.first()).not.toContainText('Overdue');
    await expectNoAxeViolations(page);
    await ready.first().getByRole('link').first().click();
    await expect(page.getByText('You can finish this case now')).toBeVisible();
    await expect(page.getByText('Can be finished now', { exact: true })).toBeVisible();
    await expect(page.getByText('Some records wait for an open order')).toHaveCount(0);
    const left = page.getByRole('button', { name: 'Erase what is left' });
    await expect(left).toBeVisible();
    await expectNoAxeViolations(page);
    await snap(page, 'privacy-can-finish', {
      mask: [
        page.getByText(/Received \d/),
        page.getByText(/^\d{2}-\d{2}-\d{4}$/),
        page.getByText(/^Erased on/),
        page.getByRole('list', { name: 'Records that wait for an order' }),
      ],
    });
    await (await hydrated(left)).click();
    const again = page.getByRole('dialog', { name: 'Erase what is left' });
    await again.getByLabel("I understand the records can't be brought back.").check();
    await again.getByRole('button', { name: 'Erase records' }).click();
    await expect(page.getByText('You can finish this case now')).toHaveCount(0);
    await expect(page.getByText('Can be finished now', { exact: true })).toHaveCount(0);
    await expect(page.getByRole('button', { name: 'Mark answered' })).toBeVisible();
  });

  test('is asked for the person when an erasure is about a lead several people share', async ({
    page,
  }) => {
    await page.goto(REGISTER);
    await (await hydrated(page.getByRole('button', { name: 'Log a case' }))).click();
    const dialog = page.getByRole('dialog', { name: 'Log a privacy case' });
    await dialog.getByLabel('They ask to').selectOption({ label: 'Erase their records' });
    await dialog.getByLabel('The person is').selectOption({ label: 'A lead' });
    await dialog.getByLabel('Find the person').fill(PRIVACY_JOURNEY.readFarm);
    await dialog.getByRole('button', { name: 'Find', exact: true }).click();
    await dialog.getByRole('radio', { name: new RegExp(PRIVACY_JOURNEY.readFarm) }).check();
    await dialog.getByLabel('What they asked').fill('Asked by letter to be forgotten');
    await dialog.getByRole('button', { name: 'Log case' }).click();
    await expect(
      dialog.getByText('Log the erasure for the person who asked, not for the lead.', {
        exact: false,
      }),
    ).toBeVisible();
    await expectNoAxeViolations(page);
  });

  test('records an incident, when the Board was told, a step and its close', async ({ page }) => {
    const nature = `A price list with phone numbers went to a dealer, ${String(Date.now()).slice(-6)}`;
    await page.goto(`/admin/privacy/incidents?company=${String(PRIVACY_JOURNEY.entityId)}`);
    await expect(page.getByRole('heading', { name: 'Privacy incidents', level: 1 })).toBeVisible();
    await (await hydrated(page.getByRole('button', { name: 'Record incident' }))).click();
    const record = page.getByRole('dialog', { name: 'Record a privacy incident' });
    await record.getByLabel('Found at').fill('2026-11-02T10:30');
    await record.getByLabel('What happened').fill(nature);
    await record.getByLabel('Records affected').fill('12');
    await expectNoAxeViolations(page);
    await record.getByRole('button', { name: 'Record incident' }).click();
    await expect(page.getByRole('heading', { name: 'Privacy incident', level: 1 })).toBeVisible();
    await expect(page.getByText(nature)).toBeVisible();

    await page.getByRole('button', { name: 'Mark the Board as told' }).click();
    const told = page.getByRole('dialog', { name: 'When was the Board told?' });
    await told.getByLabel('Told at').fill('2026-11-03T09:00');
    await told.getByRole('button', { name: 'Save' }).click();
    await expect(page.getByRole('button', { name: 'Mark the Board as told' })).toHaveCount(0);

    await page.getByRole('button', { name: 'More for this incident' }).click();
    await page.getByRole('menuitem', { name: 'Add step' }).click();
    const step = page.getByRole('dialog', { name: 'Add a step' });
    await step.getByLabel('What was done').fill('Asked the dealer to delete the list');
    await step.getByRole('button', { name: 'Add step' }).click();
    await expect(page.getByText('Asked the dealer to delete the list')).toBeVisible();

    // The people affected are still to be told, so the close stands under More.
    await page.getByRole('button', { name: 'More for this incident' }).click();
    await page.getByRole('menuitem', { name: 'Close incident' }).click();
    const close = page.getByRole('dialog', { name: 'Close this incident' });
    await close.getByLabel('What was done').fill('The dealer confirmed the list is deleted');
    await close.getByRole('button', { name: 'Close incident' }).click();
    await expect(page.getByText('Closed', { exact: true })).toBeVisible();
    await expectNoAxeViolations(page);

    await page.getByRole('link', { name: 'All incidents' }).click();
    await expect(dataGrid(page, 'Privacy incidents')).toBeVisible();
    await expectNoAxeViolations(page);
  });

  test('saves RCREF’s grievance officer, whom the privacy notice shows, and tells of a company with none', async ({
    page,
  }) => {
    const { contactCompany, officer, noOfficerCompany } = PRIVACY_JOURNEY;
    // A company with no officer named: the register says so, and offers to add one.
    await page.goto(`/admin/privacy?company=${String(noOfficerCompany.entityId)}`);
    await expect(
      page.getByText(`${noOfficerCompany.name} has not named its grievance officer yet`),
    ).toBeVisible();
    await expect(page.getByRole('button', { name: 'Add grievance officer' })).toBeVisible();
    // Every company and every view of its cases, on the smallest phone too.
    for (const name of ['Company', 'Which cases']) {
      await expectAllInSight(page, page.getByRole('navigation', { name, exact: true }));
    }

    // RCREF's officer, saved again unchanged (the seed set it), so the landing page stays the same.
    await page.goto(`/admin/privacy?company=${String(contactCompany.entityId)}`);
    await (await hydrated(page.getByRole('button', { name: 'Change' }))).click();
    const dialog = page.getByRole('dialog', { name: 'Grievance officer' });
    await expect(dialog.getByLabel('Name')).toHaveValue(officer.name);
    await dialog.getByLabel('Name').fill(officer.name);
    await dialog.getByLabel('Email').fill(officer.email);
    await dialog.getByLabel('Phone').fill('98765 43210');
    await expectNoAxeViolations(page);
    await dialog.getByRole('button', { name: 'Save' }).click();
    await expect(
      page.getByText(new RegExp(`^${officer.name}, ${officer.email}, \\+91 98765 43210`)),
    ).toBeVisible();
    // The saved notice fades in over the page, which axe would measure mid-fade: the check waits
    // for it to show and then to close (re-check R2).
    await expect(page.getByText('Grievance officer saved.')).toBeVisible();
    await expect(page.locator('[data-sonner-toast]')).toHaveCount(0, { timeout: 30_000 });
    await expectNoAxeViolations(page);

    await page.goto('/privacy');
    await expect(page.getByRole('heading', { name: 'Grievance officers' })).toBeVisible();
    const shown = page
      .getByRole('listitem')
      .filter({ has: page.getByText(contactCompany.name, { exact: true }) });
    await expect(shown.getByText(officer.name)).toBeVisible();
    await expect(shown.getByRole('link', { name: officer.email })).toHaveAttribute(
      'href',
      `mailto:${officer.email}`,
    );
    await expect(shown.getByRole('link', { name: '+91 98765 43210' })).toHaveAttribute(
      'href',
      'tel:+919876543210',
    );
  });
});

test.describe('as the General Manager, privacy cases', () => {
  test.use(signedInAs('gm'));

  test('reads the register and a case, and changes neither', async ({ page }) => {
    await page.goto(REGISTER);
    await expect(page.getByRole('heading', { name: 'Privacy cases', level: 1 })).toBeVisible();
    const views = page.getByRole('navigation', { name: 'Which cases' });
    await views.getByRole('link', { name: /^All \d+$/ }).click();
    await expect(views.getByRole('link', { name: /^All \d+$/ })).toHaveAttribute(
      'aria-current',
      'page',
    );
    const grid = dataGrid(page, 'Privacy cases');
    await expect(grid).toBeVisible();
    await expect(page.getByRole('button', { name: 'Log a case' })).toHaveCount(0);
    await expect(page.getByRole('button', { name: /grievance officer|^Change$/ })).toHaveCount(0);
    await expectNoAxeViolations(page);
    // The seed's case of company 1 is always there to open.
    await grid.getByRole('link').first().click();
    await expect(page.getByRole('link', { name: 'All cases' })).toBeVisible();
    await expect(page.getByRole('button', { name: 'Start work' })).toHaveCount(0);
    await expect(page.getByRole('button', { name: 'Refuse' })).toHaveCount(0);
    await expect(page.getByRole('button', { name: 'Mark answered' })).toHaveCount(0);
    await expectNoAxeViolations(page);

    // An erasure in hand: what it asks about is the Executive's alone to see and to choose.
    const { readPerson, readNote } = PRIVACY_JOURNEY;
    // Among the open cases it comes first, as the oldest; the link in its row names the case.
    await page.goto(REGISTER);
    await rowOf(grid, readPerson).first().getByRole('link').first().click();
    await expect(page.getByRole('heading', { name: 'Erasing their records' })).toBeVisible();
    await expect(
      page.getByRole('heading', { name: 'Choose what happens to these records' }),
    ).toHaveCount(0);
    await expect(page.getByRole('radio')).toHaveCount(0);
    await expect(page.getByText(readNote)).toHaveCount(0);
    await expect(page.getByRole('button', { name: 'Erase their records' })).toHaveCount(0);
    await expectNoAxeViolations(page);
  });
});

test.describe('as a tele-caller, privacy cases', () => {
  test.use(signedInAs('teleCaller'));

  test('are not found', async ({ page }) => {
    await page.goto(REGISTER);
    await expect(page.getByRole('heading', { name: "We couldn't find this screen" })).toBeVisible();
    await expect(page.getByRole('button', { name: 'Log a case' })).toHaveCount(0);
  });
});

test.describe('the privacy notice', () => {
  test.use(signedOut);

  test('is public, linked from the landing and sign-in pages', async ({ page }) => {
    await page.goto('/');
    await page.getByRole('link', { name: 'Privacy notice' }).click();
    await expect(page.getByRole('heading', { name: 'Privacy notice', level: 1 })).toBeVisible();
    for (const heading of [
      'What we collect',
      'Who sees it',
      'How long we keep it',
      'Your rights',
    ]) {
      await expect(
        page.getByRole('heading', { name: heading, level: 2, exact: true }),
      ).toBeVisible();
    }
    await expectNoAxeViolations(page);
    // The seed's officer of RCREF is always the one shown, so nothing is masked.
    await snap(page, 'privacy-notice');

    await page.goto('/sign-in');
    await page.getByRole('link', { name: 'Privacy notice' }).click();
    await expect(page).toHaveURL(/\/privacy$/);
  });
});
