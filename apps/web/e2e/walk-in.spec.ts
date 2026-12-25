import {
  expect,
  expectNoAxeViolations,
  hydrated,
  signedInAs,
  snap,
  test,
} from './support/fixtures';
import { chooseWants, fillLead, freshMobile, openMore, saveButton } from './support/new-lead';
import { REFERRAL_PARTNER, WALK_IN_PIN } from './support/users';

// The New lead form at the counter (`/leads/walk-in`): the same boxes as anywhere else, with the
// customer's consent under them, and ready for the next customer once one is saved.

const saved = (name: string) => `Lead saved for ${name}. The form is ready for the next customer.`;

test.describe('the form at the counter as a Store Manager', () => {
  test.use(signedInAs('storeManager'));

  test('opens with the name box ready and Hinglish as the language for calls', async ({ page }) => {
    await page.goto('/leads/walk-in');
    await expect(
      page.getByRole('heading', { name: 'New lead at the counter', level: 1 }),
    ).toBeVisible();
    // One company, so the name box takes focus for the first customer.
    await expect(page.getByLabel('Customer name')).toBeFocused();
    await expectNoAxeViolations(page);
    await snap(page, 'leads-walk-in');
    await openMore(page);
    await expect(page.getByLabel('Language for calls')).toHaveValue('hinglish');
    await expectNoAxeViolations(page);
  });

  test('saves a lead from the keyboard and is ready for the next customer', async ({ page }) => {
    await page.goto('/leads/walk-in');
    const nameBox = page.getByLabel('Customer name');
    await expect(nameBox).toBeFocused();
    const name = `Sita Ram ${String(Date.now()).slice(-5)}`;
    await page.keyboard.type(name);
    await page.keyboard.press('Tab');
    await page.keyboard.type(freshMobile());
    // The choices are one stop, and the space bar takes the first of them.
    await page.keyboard.press('Tab');
    await page.keyboard.press('Space');
    await expect(
      page.getByRole('group', { name: 'What do they want?' }).getByRole('radio').first(),
    ).toBeChecked();

    // A PIN without its village is answered on the form, with the village box focused.
    await openMore(page);
    await page.getByLabel('PIN code').fill('302001');
    await page.getByLabel('PIN code').press('Enter');
    await expect(page.getByText('Write the village for this PIN code.')).toBeVisible();
    await expect(page.getByLabel('Village or town')).toBeFocused();

    await page.keyboard.type('Chomu');
    await page.keyboard.press('Enter');
    await expect(page.getByText(saved(name))).toBeVisible();
    await expect(nameBox).toHaveValue('');
    await expect(nameBox).toBeFocused();
    await expect(page.getByRole('radio', { checked: true })).toHaveCount(0);
  });

  test('looks the PIN up: its tehsil and district, and its post offices', async ({ page }) => {
    await page.goto('/leads/walk-in');
    await hydrated(page.getByLabel('Customer name'));
    await openMore(page);
    const pin = page.getByLabel('PIN code');
    await pin.fill(WALK_IN_PIN.pin);
    await expect(
      page.getByText(`Tehsil ${WALK_IN_PIN.tehsil}, district ${WALK_IN_PIN.district}.`),
    ).toBeVisible();
    // Its post offices are offered for the village, by the place each names.
    await expect(
      page.locator(`#lead-village-offices option[value="${WALK_IN_PIN.locality}"]`),
    ).toHaveCount(1);
    await expectNoAxeViolations(page);
    await pin.fill('999999');
    await expect(
      page.getByText(
        'This PIN is not in the PIN code list. The site is saved and marked for someone to check.',
      ),
    ).toBeVisible();
  });

  test('saves a dealer enquiry without asking for a village', async ({ page }) => {
    await page.goto('/leads/walk-in');
    const name = `Gupta Traders ${String(Date.now()).slice(-5)}`;
    await hydrated(page.getByLabel('Customer name'));
    await fillLead(page, { name, wants: 'Dealer and Wholesale' });
    await expect(page.getByLabel('Village or town')).toHaveCount(0);
    await saveButton(page).click();
    await expect(page.getByText(saved(name))).toBeVisible();
  });

  test('accepts a referral code typed in small letters, and refuses a code no partner has', async ({
    page,
  }) => {
    await page.goto('/leads/walk-in');
    const name = `Hari Om Jangid ${String(Date.now()).slice(-5)}`;
    await hydrated(page.getByLabel('Customer name'));
    await fillLead(page, { name, wants: 'Dealer and Wholesale' });
    await openMore(page);
    const code = page.getByLabel('Referral code');

    // A code no active partner has is answered under the box, and nothing is saved.
    await code.fill('NOSUCH99');
    await saveButton(page).click();
    await expect(
      page.getByText(
        'No active referral partner has this code. Check the code with the customer, or leave it empty.',
      ),
    ).toBeVisible();
    await expect(code).toHaveAttribute('aria-invalid', 'true');
    await expectNoAxeViolations(page);

    // The partner's code, typed in small letters, is accepted.
    await code.fill(REFERRAL_PARTNER.code.toLowerCase());
    await saveButton(page).click();
    await expect(page.getByText(saved(name))).toBeVisible();
    await expect(code).toHaveValue('');
  });

  test('marks every wrong box at once, and stands in the first', async ({ page }) => {
    await page.goto('/leads/walk-in');
    await hydrated(page.getByLabel('Customer name'));
    await page.getByLabel('Mobile number').fill('12345');
    await saveButton(page).click();
    await expect(page.getByText("Write the customer's name.")).toBeVisible();
    await expect(page.getByText('A mobile number has 10 digits. This one has 5.')).toBeVisible();
    await expect(page.getByText('Choose what they want.')).toBeVisible();
    await expect(page.getByLabel('Customer name')).toBeFocused();
    await expectNoAxeViolations(page);
    await chooseWants(page);
  });
});

test.describe('the form at the counter as Accounts', () => {
  test.use(signedInAs('accounts'));

  test('is not a screen the role may open', async ({ page }) => {
    await page.goto('/leads/walk-in');
    await expect(
      page
        .getByRole('heading', { name: 'We couldn’t find this screen' })
        .or(page.getByRole('heading', { name: "We couldn't find this screen" })),
    ).toBeVisible();
    await expect(page.getByRole('link', { name: 'At the counter' })).toHaveCount(0);
  });
});
