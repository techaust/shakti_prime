// @vitest-environment jsdom
import type { Account360Dto } from '@shakti/contracts';
import { toast } from '@shakti/ui';
import { afterEach, describe, expect, it, vi } from 'vitest';
import en from '../../../messages/en.json';
import {
  button,
  choose,
  click,
  field,
  mount,
  select,
  settled,
  type,
  unmount,
} from '../../testing/mount';
import { CustomerDialog, type CustomerDialogKind } from './customer-dialogs';

// A customer whose GSTIN was mistyped long ago can still be renamed: the form sends the GSTIN only
// when it was changed (docs/runs/phase7/vs-settings.md, N4). Each form sends what it was opened with,
// and says what a colleague changed meanwhile (AGENTS.md §5).

const { addContact, updateAccount, updateContact, upsertSite } = vi.hoisted(() => ({
  addContact: vi.fn(),
  updateAccount: vi.fn(),
  updateContact: vi.fn(),
  upsertSite: vi.fn(),
}));
vi.mock('../../actions/crm', () => ({ updateAccount, updateContact, upsertSite }));
vi.mock('../../actions/customers', () => ({ addContact }));
vi.mock('next/navigation', () => ({ useRouter: () => ({ push: vi.fn(), refresh: vi.fn() }) }));
const setCustomerTier = vi.hoisted(() => vi.fn());
const TIERS = [
  { id: '01990000-0000-7000-8000-0000000000a1', code: 'retail', name: 'Retail' },
  { id: '01990000-0000-7000-8000-0000000000a2', code: 'dealer', name: 'Dealer' },
] as const;
vi.mock('../../actions/quotes', () => ({
  setCustomerTier,
  listTierOptions: () => Promise.resolve({ ok: true, data: TIERS }),
}));

const id = '01990000-0000-7000-8000-000000000002';
const phone = { id: `${id.slice(0, -1)}7`, e164: '+919876500001', isPrimary: true };
const meena = {
  id: `${id.slice(0, -1)}5`,
  role: 'owner',
  name: 'Meena Devi',
  email: null,
  preferredLanguage: 'hi',
  phones: [{ ...phone, isWhatsapp: false, isDnd: false }],
};
const well = {
  id: `${id.slice(0, -1)}6`,
  type: 'borewell',
  address: null,
  village: 'Danta',
  tehsil: null,
  district: null,
  pin: null,
  pinNeedsReview: false,
  stateCode: null,
  lat: 27.5,
  lng: 75.25,
};
const open = (dialog: CustomerDialogKind, gstin: string | null = null, tier = {}) =>
  mount(
    <CustomerDialog
      dialog={dialog}
      view={
        {
          entityId: 1,
          canChangeDealer: false,
          account: { id, name: 'Meena Farm', type: 'farm', gstin, billingStateCode: '08', ...tier },
          contacts: [meena],
          sites: [well],
        } as unknown as Account360Dto
      }
      proofLimit={undefined}
      returnFocusTo={() => []}
      onDone={() => undefined}
      onCancel={() => undefined}
    />,
  );
const show = (gstin: string | null) => open({ kind: 'account' }, gstin);
/** The command's answer when a colleague changed these meanwhile. */
const changed = (now: Record<string, unknown>) => ({
  ok: false,
  error: 'changed_since_read',
  asRead: {
    changed: Object.keys(now),
    now,
    by: { kind: 'person', name: 'Rekha Yadav' },
    at: '2030-03-05T10:00:00.000Z',
  },
});
const sent = (action: typeof updateAccount) =>
  // As it is sent: what is undefined is not there.
  JSON.parse(JSON.stringify(action.mock.calls.at(-1)?.[0])) as unknown;
const save = async () => {
  await click(button('Save'));
  await settled();
  return sent(updateAccount);
};

afterEach(async () => {
  await settled();
  await unmount();
  vi.resetAllMocks();
});

describe('a person added to a customer', () => {
  it('is said with a word on the number that asked for no WhatsApp messages', async () => {
    const said = vi.spyOn(toast, 'success').mockImplementation(() => '');
    addContact.mockResolvedValue({ ok: true, data: { whatsappStopped: true } });
    await open({ kind: 'newContact' });
    await type(field('new-contact-name'), 'Ravi Kumar');
    await type(field('new-contact-phone'), '98765 43210');
    await click(button(en.customers.dialogs.submitAdd));
    await settled();
    expect(said).toHaveBeenCalledExactlyOnceWith(
      `Ravi Kumar is added. ${en.customers.dialogs.numberStopped}`,
    );
  });
});

describe('a number added to a person who is there', () => {
  it.each([true, undefined])(
    'is said to have asked for no messages when it did (%s)',
    async (it) => {
      const said = vi.spyOn(toast, 'success').mockImplementation(() => '');
      updateContact.mockResolvedValue({ ok: true, data: { whatsappStopped: it } });
      await open({ kind: 'contact', contactId: meena.id });
      await type(field('contact-new-phone'), '98765 43210');
      await click(button(en.customers.dialogs.submitSave));
      await settled();
      expect(sent(updateContact)).toMatchObject({ addPhones: [{ phone: '98765 43210' }] });
      expect(said.mock.calls).toEqual(
        it === true
          ? [[`${en.customers.dialogs.saved} ${en.customers.dialogs.numberStopped}`]]
          : [],
      );
    },
  );
});

describe('a customer’s form', () => {
  it('leaves out a GSTIN nobody changed, so that a new name is saved beside an older mistyped one', async () => {
    updateAccount.mockResolvedValue({ ok: true, data: {} });
    await show('08ABCDE1243F1Z0');
    await type(field('account-name'), 'Meena Farm and Dairy');
    expect(await save()).toEqual({
      entityId: 1,
      accountId: id,
      name: 'Meena Farm and Dairy',
      type: 'farm',
      billingStateCode: '08',
      seen: { name: 'Meena Farm', type: 'farm', gstin: '08ABCDE1243F1Z0', billingStateCode: '08' },
    });
  });

  it('sends one that was changed, and says at its box what the save finds wrong with it', async () => {
    updateAccount.mockResolvedValue({ ok: false, error: 'gstin_invalid', field: 'gstin' });
    await show('08ABCDE1243F1Z0');
    await type(field('account-gstin'), '08ABCDE1324F1Z0');
    expect(await save()).toMatchObject({ gstin: '08ABCDE1324F1Z0' });
    await vi.waitFor(() => {
      expect(field('account-gstin').getAttribute('aria-invalid')).toBe('true');
    });
  });

  it('sends one that was emptied as none', async () => {
    updateAccount.mockResolvedValue({ ok: true, data: {} });
    await show('08ABCDE1243F1Z0');
    await type(field('account-gstin'), '');
    expect(await save()).toMatchObject({ gstin: null });
  });

  it('tells what a colleague changed, keeps what was typed and takes the rest as it is now', async () => {
    updateAccount.mockResolvedValueOnce(changed({ type: 'business', gstin: '08ABCDE1234F1Z0' }));
    await show(null);
    await type(field('account-name'), 'Meena Dairy');
    await save();
    const notice = document.body.textContent;
    expect(notice).toContain(en.common.changed.heading);
    expect(notice).toContain('Rekha Yadav');
    expect(field('account-name').value).toBe('Meena Dairy');
    expect(select('account-type').value).toBe('business');
    expect(field('account-gstin').value).toBe('08ABCDE1234F1Z0');
    updateAccount.mockResolvedValue({ ok: true, data: {} });
    expect(await save()).toEqual({
      entityId: 1,
      accountId: id,
      name: 'Meena Dairy',
      type: 'business',
      billingStateCode: '08',
      seen: {
        name: 'Meena Farm',
        type: 'business',
        gstin: '08ABCDE1234F1Z0',
        billingStateCode: '08',
      },
    });
  });
});

describe('the form of a customer’s person', () => {
  it('sends who was read, and shows the numbers as a colleague left them', async () => {
    const son = { id: `${id.slice(0, -1)}8`, e164: '+919876500002', isPrimary: false };
    updateContact.mockResolvedValueOnce(changed({ phones: [phone, son] }));
    await open({ kind: 'contact', contactId: meena.id });
    await choose(select('contact-language'), 'en');
    await click(button('Save'));
    await settled();
    expect(sent(updateContact)).toMatchObject({
      contactId: meena.id,
      preferredLanguage: 'en',
      primaryPhoneId: phone.id,
      seen: { name: 'Meena Devi', email: null, preferredLanguage: 'hi', phones: [phone] },
    });
    expect(document.body.textContent).toContain('+91 98765 00002');
    expect(document.querySelectorAll('input[name="remove"]')).toHaveLength(2);
    expect(select('contact-language').value).toBe('en');
    updateContact.mockResolvedValue({ ok: true, data: {} });
    await click(button('Save'));
    await settled();
    expect(sent(updateContact)).toMatchObject({ seen: { phones: [phone, son] } });
  });
});

describe('the form of a customer’s site', () => {
  const edit = () => open({ kind: 'site', siteId: well.id });

  it('sends the site that was read, and a new one says that nothing was', async () => {
    upsertSite.mockResolvedValue({ ok: true, data: {} });
    await edit();
    await type(field('site-village'), 'Danta Ramgarh');
    await click(button('Save'));
    await settled();
    expect(sent(upsertSite)).toMatchObject({
      siteId: well.id,
      village: 'Danta Ramgarh',
      location: { lat: 27.5, lng: 75.25 },
      seen: { type: 'borewell', village: 'Danta', location: { lat: 27.5, lng: 75.25 } },
    });
    await unmount();
    await open({ kind: 'site' });
    await click(button('Save'));
    await settled();
    expect(sent(upsertSite)).toMatchObject({ type: 'borewell', village: null, location: null });
    expect(sent(upsertSite)).not.toHaveProperty('seen');
  });

  it('asks for a place with a point, and for both of its numbers', async () => {
    await edit();
    await type(field('site-lat'), '27,6');
    await click(button('Save'));
    await settled();
    expect(upsertSite).not.toHaveBeenCalled();
    expect(document.body.textContent).toContain(
      en.common.number.withPoint.replace('{number}', '27.6'),
    );
    expect(document.activeElement).toBe(field('site-lat'));
    await type(field('site-lat'), '27.6');
    await type(field('site-lng'), '');
    await click(button('Save'));
    await settled();
    expect(upsertSite).not.toHaveBeenCalled();
    expect(field('site-lng').getAttribute('aria-invalid')).toBe('true');
    expect(document.activeElement).toBe(field('site-lng'));
  });
});

describe('the form of a customer’s price tier', () => {
  const [retail, dealer] = TIERS;
  const on = (tierId: string | null, tierName: string | null) =>
    open({ kind: 'tier' }, null, { tierId, tierName });

  it('says that a colleague changed the tier meanwhile, and saves over it only then', async () => {
    setCustomerTier.mockResolvedValueOnce(changed({ tierId: dealer.id }));
    await on(null, null);
    await settled();
    await choose(select('customer-tier'), retail.id);
    await click(button('Save the tier'));
    await settled();
    expect(sent(setCustomerTier)).toMatchObject({ tierId: retail.id, seen: { tierId: null } });
    expect(document.body.textContent).toContain(en.common.changed.heading);
    expect(select('customer-tier').value).toBe(retail.id);
    setCustomerTier.mockResolvedValue({ ok: true, data: {} });
    await click(button('Save the tier'));
    await settled();
    expect(sent(setCustomerTier)).toMatchObject({
      tierId: retail.id,
      seen: { tierId: dealer.id },
    });
  });

  it('shows the tier the customer is on, also when it is no longer in use', async () => {
    const older = '01990000-0000-7000-8000-0000000000a3';
    await on(older, 'Farmers 2025');
    await settled();
    const box = select('customer-tier');
    expect(box.value).toBe(older);
    expect(box.selectedOptions[0]?.textContent).toBe('Farmers 2025');
  });
});
