'use client';

import type {
  Account360Dto,
  AccountAsRead,
  AccountTierAsRead,
  ContactAsRead,
  CustomerContactDto,
  CustomerSiteDto,
  CustomerTaskDto,
  PriceTierOptionDto,
  SiteAsRead,
} from '@shakti/contracts';
import {
  Button,
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
  Field,
  Input,
  Select,
  Textarea,
  toast,
  Uploader,
  type ReturnFocusTo,
  type UploadControls,
  type UploadResult,
} from '@shakti/ui';
import { ChangedFacts } from '@shakti/ui/changed-facts';
import { withoutCommas } from '@shakti/ui/commas';
import { useTranslations } from 'next-intl';
import {
  useEffect,
  useRef,
  useState,
  type ChangeEvent,
  type ReactNode,
  type SyntheticEvent,
} from 'react';
import { addContact } from '../../actions/customers';
import {
  addNote,
  archiveTag,
  createTag,
  createTask,
  recordConsent,
  rescheduleTask,
  tagLead,
  updateAccount,
  updateContact,
  upsertSite,
  withdrawConsent,
} from '../../actions/crm';
import { listTierOptions, setCustomerTier } from '../../actions/quotes';
import {
  ACCOUNT_TYPES,
  CONSENT_CHANNELS,
  CONTACT_ROLES,
  CONSENT_PURPOSES,
  CONSENT_SOURCES,
  CUSTOMER_LANGUAGES,
  SITE_TYPES,
  TASK_KINDS,
} from '../../screens/contract-values';
import { defaultCallbackLocal, inCallingHours } from '../../screens/call-details';
import { archivableTags, dueFromLocal, localFromIso } from '../../screens/customers';
import { fileTypeKey, sizeParts } from '../../screens/files';
import { formatPhone } from '../../screens/format';
import { useSayError } from '../../i18n/use-error-words';
import type { UploadLimitView } from '../companies/branding-dialog';
import { sendFile } from '../files/send-file';
import { phoneProblem } from '../../screens/lead-check';
import { FailureMessage, useFieldFailure } from '../screens/failure';
import { formText } from '../screens/form-data';
import { LocalityOptions, PinHint, usePinLookup } from '../leads/pin-lookup';
import { askFirst } from '../leads/ask-first';
import { useFormGuard } from '../leads/use-form-guard';
import { useAsRead } from '../screens/use-as-read';
import { useCommand, useQuery } from '../screens/use-command';
import { useSentCommas } from '../screens/use-sent-commas';
import { useLeadName } from './lead-name';

/** Which dialog Account 360 shows, with what it is about. */
export type CustomerDialogKind =
  | { kind: 'account' }
  | { kind: 'newContact' }
  | { kind: 'contact'; contactId: string }
  | { kind: 'site'; siteId?: string }
  | { kind: 'consent' }
  | { kind: 'withdraw'; consentId: string }
  | { kind: 'tag' }
  | { kind: 'task' }
  | { kind: 'reschedule'; task: CustomerTaskDto }
  | { kind: 'note' }
  | { kind: 'tier' };

interface FormProps {
  view: Account360Dto;
  onDone: () => void;
  onCancel: () => void;
}

/** The limits of proof of consent; absent for a caller who may not record consent. */
type ProofLimit = UploadLimitView | undefined;

/** Text typed into a field, or null when it was left empty. */
function orNull(data: FormData, name: string): string | null {
  const value = formText(data, name);
  return value === '' ? null : value;
}

/**
 * The dialogs of a customer's page, loaded on first use. Each form carries its own idempotency key
 * (`useCommand`), so a double press changes the customer once. Closing one, or leaving the page by
 * Back, asks first while it holds something nobody saved.
 */
export function CustomerDialog({
  dialog,
  view,
  proofLimit,
  returnFocusTo,
  onDone,
  onCancel,
}: FormProps & {
  dialog: CustomerDialogKind;
  proofLimit: ProofLimit;
  /** The button that opened it, or the menu's when its entry has gone. */
  returnFocusTo: ReturnFocusTo;
}) {
  const common = useTranslations('common');
  const boxes = useRef<HTMLDivElement>(null);
  const guard = useFormGuard(boxes);
  const cancel = () => {
    askFirst(onCancel);
  };
  const props = {
    view,
    onDone: () => {
      guard.saved();
      onDone();
    },
    onCancel: cancel,
  };
  return (
    <>
      <Dialog
        open
        onOpenChange={(isOpen) => {
          if (!isOpen) cancel();
        }}
      >
        <DialogContent closeLabel={common('close')} returnFocusTo={returnFocusTo}>
          <div ref={boxes} {...guard.boxes}>
            {dialog.kind === 'account' ? (
              <AccountForm {...props} />
            ) : dialog.kind === 'newContact' ? (
              <NewContactForm {...props} />
            ) : dialog.kind === 'contact' ? (
              <ContactForm {...props} contactId={dialog.contactId} />
            ) : dialog.kind === 'site' ? (
              <SiteForm {...props} siteId={dialog.siteId} />
            ) : dialog.kind === 'consent' ? (
              <ConsentForm {...props} proofLimit={proofLimit} />
            ) : dialog.kind === 'withdraw' ? (
              <WithdrawForm {...props} consentId={dialog.consentId} />
            ) : dialog.kind === 'tag' ? (
              <TagForm {...props} />
            ) : dialog.kind === 'task' ? (
              <TaskForm {...props} />
            ) : dialog.kind === 'reschedule' ? (
              <RescheduleForm {...props} task={dialog.task} />
            ) : dialog.kind === 'tier' ? (
              <TierForm {...props} />
            ) : (
              <NoteForm {...props} />
            )}
          </div>
        </DialogContent>
      </Dialog>
      {guard.question}
    </>
  );
}

function Header({ title, intro }: { title: string; intro?: string | undefined }) {
  return (
    <DialogHeader>
      <DialogTitle>{title}</DialogTitle>
      {intro === undefined ? null : <DialogDescription>{intro}</DialogDescription>}
    </DialogHeader>
  );
}

function Footer({
  onCancel,
  pending,
  danger = false,
  children,
}: {
  onCancel: () => void;
  pending: boolean;
  danger?: boolean;
  children: ReactNode;
}) {
  const common = useTranslations('common');
  return (
    <DialogFooter>
      <Button variant="secondary" onClick={onCancel}>
        {common('cancel')}
      </Button>
      <Button type="submit" variant={danger ? 'danger' : 'primary'} pending={pending}>
        {children}
      </Button>
    </DialogFooter>
  );
}

const FORM = 'flex flex-col gap-4';

/**
 * The customer's price tier (workshop PRICE-1): every quote of the customer, in every company, is
 * priced from the price list of this tier. An Executive's (`crm.account.tier.set`).
 */
function TierForm({ view, onDone, onCancel }: FormProps) {
  const t = useTranslations('quotes.tier');
  const { run, pending, failure } = useCommand(setCustomerTier);
  const tiers = useQuery<PriceTierOptionDto[]>();
  const [options, setOptions] = useState<PriceTierOptionDto[] | undefined>();
  // As the form was opened: the page may be read again under it.
  const [{ tierId: openedTier, tierName }] = useState(view.account);
  // A tier that is no longer in use is not among those to choose, and the customer may still be on it.
  const nameOf = (id: string | null) =>
    options?.find((tier) => tier.id === id)?.name ?? (id === openedTier ? tierName : null);
  const { seen, changed, otherFailure } = useAsRead<AccountTierAsRead>(
    { tierId: openedTier },
    failure,
    { tierId: { label: t('label'), show: nameOf } },
  );
  /** The tier the person chose, none among them; nothing chosen yet follows what is recorded. */
  const [chosen, setChosen] = useState<string>();
  const tierId = chosen ?? seen.tierId ?? '';
  const keptName = nameOf(seen.tierId);
  const { fieldError, formFailure } = useFieldFailure(otherFailure, ['tierId']);
  const { load } = tiers;

  useEffect(() => {
    load(() => listTierOptions(), setOptions);
  }, [load]);

  function submit(e: SyntheticEvent<HTMLFormElement>) {
    e.preventDefault();
    if (pending || options === undefined) return;
    run(
      {
        entityId: view.entityId,
        accountId: view.account.id,
        tierId: tierId === '' ? null : tierId,
        seen,
      },
      () => {
        toast.success(t('saved'));
        onDone();
      },
    );
  }

  return (
    <form onSubmit={submit} className={FORM} noValidate>
      <Header title={t('dialogTitle')} intro={t('intro')} />
      <FailureMessage failure={tiers.failure} />
      {options === undefined ? (
        <p role="status" className="text-text-muted">
          {t('loading')}
        </p>
      ) : (
        <Field id="customer-tier" label={t('label')} error={fieldError('tierId')}>
          <Select
            name="tierId"
            value={tierId}
            onChange={(e) => {
              setChosen(e.currentTarget.value);
            }}
          >
            <option value="">{t('none')}</option>
            {seen.tierId === null || options.some((tier) => tier.id === seen.tierId) ? null : (
              <option value={seen.tierId}>{keptName}</option>
            )}
            {options.map((tier) => (
              <option key={tier.id} value={tier.id}>
                {tier.name}
              </option>
            ))}
          </Select>
        </Field>
      )}
      {changed === undefined ? null : <ChangedFacts {...changed} />}
      <FailureMessage failure={formFailure} />
      <Footer onCancel={onCancel} pending={pending}>
        {t('submit')}
      </Footer>
    </form>
  );
}

function AccountForm({ view, onDone, onCancel }: FormProps) {
  const t = useTranslations('customers.dialogs');
  const leadsT = useTranslations('leads');
  const { run, pending, failure } = useCommand(updateAccount);
  // As the form was opened: the page may be read again under it.
  const [opened] = useState<AccountAsRead>(() => {
    const { name, type, gstin, billingStateCode } = view.account;
    return { name, type, gstin, billingStateCode };
  });
  const kind = (type: AccountAsRead['type']) => leadsT(`accountType.${type}`);
  const { seen, changed, otherFailure } = useAsRead(opened, failure, {
    name: { label: t('name'), show: (name) => name },
    type: { label: t('type'), show: kind },
    gstin: { label: t('gstin'), show: (gstin) => gstin },
    billingStateCode: { label: t('billingState'), show: (code) => code },
  });
  /** The kind the person chose; none yet follows what is recorded. */
  const [chosen, setChosen] = useState<string>();
  const { fieldError, formFailure } = useFieldFailure(otherFailure, Object.keys(opened));
  // Making a customer a dealer, or a dealer something else, is the Executive's (DOM-1): a caller
  // without the right keeps a dealer a dealer and is not offered dealer for anyone else.
  const isDealer = seen.type === 'dealer';
  const typeLocked = !view.canChangeDealer && isDealer;
  const types =
    view.canChangeDealer || isDealer
      ? ACCOUNT_TYPES
      : ACCOUNT_TYPES.filter((type) => type !== 'dealer');

  function submit(e: SyntheticEvent<HTMLFormElement>) {
    e.preventDefault();
    if (pending) return;
    const data = new FormData(e.currentTarget);
    const gstin = orNull(data, 'gstin');
    run(
      {
        entityId: view.entityId,
        accountId: view.account.id,
        name: formText(data, 'name'),
        // A dealer's type is not offered to a caller who may not change it: it stays as it is.
        type: typeLocked ? undefined : formText(data, 'type'),
        // Checked when it is changed: an older mistyped one stops no other change.
        gstin: gstin === seen.gstin ? undefined : gstin,
        billingStateCode: orNull(data, 'billingStateCode'),
        seen,
      },
      onDone,
    );
  }

  return (
    <form onSubmit={submit} className={FORM} noValidate>
      <Header title={t('accountTitle')} intro={t('accountIntro')} />
      <Field id="account-name" label={t('name')} error={fieldError('name')}>
        <Input name="name" defaultValue={seen.name} required maxLength={120} />
      </Field>
      <Field
        id="account-type"
        label={t('type')}
        helper={
          view.canChangeDealer ? undefined : isDealer ? t('typeDealerLocked') : t('typeNoDealer')
        }
        error={fieldError('type')}
      >
        <Select
          name="type"
          value={typeLocked ? seen.type : (chosen ?? seen.type)}
          onChange={(e) => {
            setChosen(e.currentTarget.value);
          }}
          disabled={typeLocked}
        >
          {types.map((type) => (
            <option key={type} value={type}>
              {kind(type)}
            </option>
          ))}
        </Select>
      </Field>
      <Field
        id="account-gstin"
        label={t('gstin')}
        helper={t('gstinHelper')}
        error={fieldError('gstin')}
      >
        <Input
          name="gstin"
          defaultValue={seen.gstin ?? ''}
          maxLength={15}
          autoCapitalize="characters"
        />
      </Field>
      <Field
        id="account-billing-state"
        label={t('billingState')}
        helper={t('stateHelper')}
        error={fieldError('billingStateCode')}
      >
        <Input
          name="billingStateCode"
          defaultValue={seen.billingStateCode ?? ''}
          inputMode="numeric"
          maxLength={2}
        />
      </Field>
      {changed === undefined ? null : <ChangedFacts {...changed} />}
      <FailureMessage failure={formFailure} />
      <Footer onCancel={onCancel} pending={pending}>
        {t('submitSave')}
      </Footer>
    </form>
  );
}

const NEW_CONTACT_FIELDS = ['name', 'role', 'phone', 'preferredLanguage'];

/**
 * A second person of the customer (`crm.contact.add`), so that a son or a manager who answers the
 * phone is not entered as another customer. Owner is offered only while there is none.
 */
function NewContactForm({ view, onDone, onCancel }: FormProps) {
  const t = useTranslations('customers.dialogs');
  const roles = useTranslations('customers.contacts.role');
  const leadsT = useTranslations('leads');
  const { run, pending, failure } = useCommand(addContact);
  const { fieldError, formFailure } = useFieldFailure(failure, NEW_CONTACT_FIELDS);
  const problem = useTranslations('leadNew.problem');
  const [wrong, setWrong] = useState<{ name: boolean; phone: ReturnType<typeof phoneProblem> }>();
  const owned = view.contacts.some((contact) => contact.role === 'owner');
  const offered = CONTACT_ROLES.filter((role) => role !== 'owner' || !owned);

  function submit(e: SyntheticEvent<HTMLFormElement>) {
    e.preventDefault();
    if (pending) return;
    const data = new FormData(e.currentTarget);
    const name = formText(data, 'name');
    const phone = formText(data, 'phone');
    // Each wrong box says so, all at once, and the first of them has the keyboard.
    const found = { name: name.length < 2, phone: phoneProblem(phone) };
    setWrong(found);
    if (found.name || found.phone !== undefined) {
      e.currentTarget
        .querySelector<HTMLElement>(found.name ? '[name="name"]' : '[name="phone"]')
        ?.focus();
      return;
    }
    run(
      {
        entityId: view.entityId,
        accountId: view.account.id,
        name,
        role: formText(data, 'role'),
        phone,
        preferredLanguage: formText(data, 'preferredLanguage'),
      },
      (added) => {
        const done = t('newContactDone', { name });
        // The number typed stopped WhatsApp messages: said once, and never whose it was before.
        toast.success(added.whatsappStopped === true ? `${done} ${t('numberStopped')}` : done);
        onDone();
      },
    );
  }

  return (
    <form onSubmit={submit} className={FORM} noValidate>
      <Header
        title={t('newContactTitle')}
        intro={t('newContactIntro', { name: view.account.name })}
      />
      <Field
        id="new-contact-name"
        label={t('contactName')}
        error={wrong?.name === true ? t('needName') : fieldError('name')}
      >
        <Input name="name" required maxLength={120} autoComplete="off" />
      </Field>
      <Field id="new-contact-role" label={t('contactRole')} error={fieldError('role')}>
        <Select name="role" defaultValue={offered[0]}>
          {offered.map((role) => (
            <option key={role} value={role}>
              {roles(role)}
            </option>
          ))}
        </Select>
      </Field>
      <Field
        id="new-contact-phone"
        label={t('contactPhone')}
        error={
          wrong?.phone === undefined
            ? fieldError('phone')
            : problem(wrong.phone.key, { count: wrong.phone.count ?? 0 })
        }
      >
        <Input name="phone" type="tel" inputMode="tel" required maxLength={20} autoComplete="off" />
      </Field>
      <Field
        id="new-contact-language"
        label={t('language')}
        error={fieldError('preferredLanguage')}
      >
        <Select name="preferredLanguage" defaultValue="hinglish">
          {CUSTOMER_LANGUAGES.map((language) => (
            <option key={language} value={language}>
              {leadsT(`language.${language}`)}
            </option>
          ))}
        </Select>
      </Field>
      <FailureMessage failure={formFailure} />
      <Footer onCancel={onCancel} pending={pending}>
        {t('submitAdd')}
      </Footer>
    </form>
  );
}

function ContactForm({ contactId, ...props }: FormProps & { contactId: string }) {
  // As the form was opened: the page may be read again under it.
  const [contact] = useState(() => props.view.contacts.find((c) => c.id === contactId));
  return contact === undefined ? null : <ContactFields {...props} contact={contact} />;
}

function ContactFields({
  view,
  onDone,
  onCancel,
  contact,
}: FormProps & { contact: CustomerContactDto }) {
  const t = useTranslations('customers.dialogs');
  const leadsT = useTranslations('leads');
  const { run, pending, failure } = useCommand(updateContact);
  const contacts = useTranslations('customers.contacts');
  const spoken = (language: ContactAsRead['preferredLanguage']) => leadsT(`language.${language}`);
  const { seen, changed, otherFailure } = useAsRead<ContactAsRead>(
    {
      name: contact.name,
      email: contact.email,
      preferredLanguage: contact.preferredLanguage,
      phones: contact.phones.map(({ id, e164, isPrimary }) => ({ id, e164, isPrimary })),
    },
    failure,
    {
      name: { label: t('contactName'), show: (name) => name },
      email: { label: t('email'), show: (email) => email },
      preferredLanguage: { label: t('language'), show: spoken },
      phones: {
        label: t('numbers'),
        show: (phones) =>
          phones.map(({ id, e164, isPrimary }) => (
            <span key={id} className="block">
              {isPrimary ? `${contacts('main')}: ${formatPhone(e164)}` : formatPhone(e164)}
            </span>
          )),
      },
    },
  );
  /** The language the person chose; none yet follows what is recorded. */
  const [chosen, setChosen] = useState<string>();
  const fields = ['name', 'email', 'preferredLanguage', 'addPhones'];
  const { fieldError, formFailure } = useFieldFailure(otherFailure, fields);

  function submit(e: SyntheticEvent<HTMLFormElement>) {
    e.preventDefault();
    if (pending) return;
    const data = new FormData(e.currentTarget);
    const newPhone = formText(data, 'newPhone');
    const primary = formText(data, 'primary');
    const remove = data.getAll('remove').filter((v): v is string => typeof v === 'string');
    run(
      {
        entityId: view.entityId,
        accountId: view.account.id,
        contactId: contact.id,
        name: formText(data, 'name'),
        email: orNull(data, 'email'),
        preferredLanguage: formText(data, 'preferredLanguage'),
        ...(newPhone === ''
          ? {}
          : { addPhones: [{ phone: newPhone, isWhatsapp: data.get('newIsWhatsapp') === 'on' }] }),
        ...(primary === '' || remove.includes(primary) ? {} : { primaryPhoneId: primary }),
        ...(remove.length === 0 ? {} : { removePhoneIds: remove }),
        seen,
      },
      (saved) => {
        // The new number stopped WhatsApp messages: said once, and never whose it was before.
        if (saved.whatsappStopped === true) toast.success(`${t('saved')} ${t('numberStopped')}`);
        onDone();
      },
    );
  }

  return (
    <form onSubmit={submit} className={FORM} noValidate>
      <Header title={t('contactTitle', { name: contact.name })} intro={t('contactIntro')} />
      <Field id="contact-name" label={t('contactName')} error={fieldError('name')}>
        <Input name="name" defaultValue={seen.name} required maxLength={120} />
      </Field>
      <Field id="contact-email" label={t('email')} error={fieldError('email')}>
        <Input name="email" type="email" defaultValue={seen.email ?? ''} maxLength={200} />
      </Field>
      <Field id="contact-language" label={t('language')} error={fieldError('preferredLanguage')}>
        <Select
          name="preferredLanguage"
          value={chosen ?? seen.preferredLanguage}
          onChange={(e) => {
            setChosen(e.currentTarget.value);
          }}
        >
          {CUSTOMER_LANGUAGES.map((language) => (
            <option key={language} value={language}>
              {spoken(language)}
            </option>
          ))}
        </Select>
      </Field>
      <fieldset className="flex flex-col gap-2">
        <legend className="text-text-muted mb-1 font-medium">{t('numbers')}</legend>
        {seen.phones.map((p) => (
          <div key={p.id} className="flex flex-wrap items-center gap-x-4 gap-y-1">
            <span className="min-w-32 tabular-nums">{p.e164}</span>
            <label className="inline-flex min-h-8 items-center gap-2 max-md:min-h-control-phone">
              <input
                type="radio"
                name="primary"
                value={p.id}
                defaultChecked={p.isPrimary}
                className="accent-accent size-4"
              />
              {t('makeMain')}
            </label>
            <label className="inline-flex min-h-8 items-center gap-2 max-md:min-h-control-phone">
              <input type="checkbox" name="remove" value={p.id} className="accent-accent size-4" />
              {t('removeNumber')}
            </label>
          </div>
        ))}
      </fieldset>
      <Field
        id="contact-new-phone"
        label={t('newNumber')}
        helper={t('newNumberHelper')}
        error={fieldError('addPhones')}
      >
        <Input name="newPhone" type="tel" inputMode="tel" maxLength={20} autoComplete="off" />
      </Field>
      <label className="inline-flex min-h-8 items-center gap-2 max-md:min-h-control-phone">
        <input type="checkbox" name="newIsWhatsapp" className="accent-accent size-4" />
        {t('newIsWhatsapp')}
      </label>
      {changed === undefined ? null : <ChangedFacts {...changed} />}
      <FailureMessage failure={formFailure} />
      <Footer onCancel={onCancel} pending={pending}>
        {t('submitSave')}
      </Footer>
    </form>
  );
}

/** What the boxes of a new site start from; it is never sent as read. */
const NEW_SITE: SiteAsRead = {
  type: SITE_TYPES[0],
  address: null,
  village: null,
  tehsil: null,
  district: null,
  pin: null,
  stateCode: null,
  location: null,
};

function siteAsRead(site: CustomerSiteDto): SiteAsRead {
  const { type, address, village, tehsil, district, pin, stateCode, lat, lng } = site;
  const location = lat === null || lng === null ? null : { lat, lng };
  return { type, address, village, tehsil, district, pin, stateCode, location };
}

function SiteForm({ view, onDone, onCancel, siteId }: FormProps & { siteId?: string | undefined }) {
  const t = useTranslations('customers.dialogs');
  const leadsT = useTranslations('leads');
  const { run, pending, failure } = useCommand(upsertSite);
  // As the form was opened: the page may be read again under it.
  const [site] = useState(() => view.sites.find((s) => s.id === siteId));
  const kind = (type: SiteAsRead['type']) => leadsT(`siteType.${type}`);
  const words = (label: string) => ({ label, show: (value: string | null) => value });
  const { seen, changed, otherFailure } = useAsRead<SiteAsRead>(
    site === undefined ? NEW_SITE : siteAsRead(site),
    failure,
    {
      type: { label: t('siteType'), show: kind },
      address: words(t('address')),
      village: words(t('village')),
      tehsil: words(t('tehsil')),
      district: words(t('district')),
      pin: words(t('pin')),
      stateCode: words(t('stateCode')),
      location: {
        label: t('place'),
        show: (place) => place && `${String(place.lat)}, ${String(place.lng)}`,
      },
    },
  );
  /** The kind the person chose; none yet follows what is recorded. */
  const [chosen, setChosen] = useState<string>();
  const { fieldError, formFailure } = useFieldFailure(otherFailure, Object.keys(NEW_SITE));
  const { setPin, found } = usePinLookup(seen.pin ?? '');
  const commas = useSentCommas();
  /** The one of the two that was left empty beside the other. */
  const [missing, setMissing] = useState<'lat' | 'lng'>();

  function submit(e: SyntheticEvent<HTMLFormElement>) {
    e.preventDefault();
    if (pending) return;
    const data = new FormData(e.currentTarget);
    const lat = formText(data, 'lat');
    const lng = formText(data, 'lng');
    const none = lat === '' && lng === '';
    const empty = none ? undefined : lat === '' ? 'lat' : lng === '' ? 'lng' : undefined;
    setMissing(empty);
    if (commas.stops(e.currentTarget, ['lat', 'lng'])) return;
    if (empty !== undefined) {
      document.getElementById(`site-${empty}`)?.focus();
      return;
    }
    const location = none
      ? null
      : { lat: Number(withoutCommas(lat)), lng: Number(withoutCommas(lng)) };
    run(
      {
        entityId: view.entityId,
        accountId: view.account.id,
        ...(site === undefined ? {} : { siteId: site.id, seen }),
        type: formText(data, 'type'),
        address: orNull(data, 'address'),
        village: orNull(data, 'village'),
        tehsil: orNull(data, 'tehsil'),
        district: orNull(data, 'district'),
        pin: orNull(data, 'pin'),
        stateCode: orNull(data, 'stateCode'),
        location,
      },
      onDone,
    );
  }

  const placeError = (name: 'lat' | 'lng') =>
    commas.said(name) ?? (missing === name ? t('locationHelper') : undefined);
  const text = (name: string, value: string | null, extra: object = {}, helper?: ReactNode) => (
    <Field
      id={`site-${name}`}
      label={t(name as 'village')}
      helper={helper}
      error={fieldError(name)}
    >
      <Input name={name} defaultValue={value ?? ''} maxLength={120} {...extra} />
    </Field>
  );

  return (
    <form onSubmit={submit} className={FORM} noValidate>
      <Header title={site === undefined ? t('siteTitleNew') : t('siteTitleEdit')} />
      <Field id="site-type" label={t('siteType')} error={fieldError('type')}>
        <Select
          name="type"
          value={chosen ?? seen.type}
          onChange={(e) => {
            setChosen(e.currentTarget.value);
          }}
        >
          {SITE_TYPES.map((type) => (
            <option key={type} value={type}>
              {kind(type)}
            </option>
          ))}
        </Select>
      </Field>
      <Field id="site-address" label={t('address')} error={fieldError('address')}>
        <Textarea name="address" defaultValue={seen.address ?? ''} maxLength={300} rows={2} />
      </Field>
      <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
        {text('village', seen.village, { list: 'site-village-offices' })}
        {text('tehsil', seen.tehsil)}
        {text('district', seen.district)}
        {text(
          'pin',
          seen.pin,
          {
            inputMode: 'numeric',
            maxLength: 6,
            onChange: (e: ChangeEvent<HTMLInputElement>) => {
              setPin(e.currentTarget.value);
            },
          },
          found === undefined ? undefined : <PinHint found={found} />,
        )}
        <LocalityOptions id="site-village-offices" found={found} />
        {text('stateCode', seen.stateCode, { inputMode: 'numeric', maxLength: 2 })}
      </div>
      <fieldset className="flex flex-col gap-2">
        <legend className="sr-only">{t('locationHelper')}</legend>
        <div className="grid grid-cols-2 gap-4">
          <Field id="site-lat" label={t('lat')} error={placeError('lat') ?? fieldError('location')}>
            <Input
              name="lat"
              inputMode="decimal"
              defaultValue={seen.location === null ? '' : String(seen.location.lat)}
            />
          </Field>
          <Field id="site-lng" label={t('lng')} error={placeError('lng')}>
            <Input
              name="lng"
              inputMode="decimal"
              defaultValue={seen.location === null ? '' : String(seen.location.lng)}
            />
          </Field>
        </div>
        <p className="text-text-muted">{t('locationHelper')}</p>
      </fieldset>
      {changed === undefined ? null : <ChangedFacts {...changed} />}
      <FailureMessage failure={formFailure} />
      <Footer onCancel={onCancel} pending={pending}>
        {t('submitSave')}
      </Footer>
    </form>
  );
}

function ConsentForm({
  view,
  onDone,
  onCancel,
  proofLimit,
}: FormProps & { proofLimit: ProofLimit }) {
  const t = useTranslations('customers.dialogs');
  const c = useTranslations('customers.consent');
  const { run, pending, failure } = useCommand(recordConsent);
  const fields = ['contactId', 'channel', 'purpose', 'source', 'textVersion', 'givenAt'];
  const { fieldError, formFailure } = useFieldFailure(failure, fields);
  const [now] = useState(() => localFromIso(new Date().toISOString()));
  // The proof uploaded for this consent, named once its bytes landed. While it is being sent the
  // form waits, so a consent is never recorded without the proof the person chose.
  const [proof, setProof] = useState<string | undefined>();
  const [uploading, setUploading] = useState(false);

  function submit(e: SyntheticEvent<HTMLFormElement>) {
    e.preventDefault();
    if (pending || uploading) return;
    const data = new FormData(e.currentTarget);
    run(
      {
        entityId: view.entityId,
        accountId: view.account.id,
        contactId: formText(data, 'contactId'),
        channel: formText(data, 'channel'),
        purpose: formText(data, 'purpose'),
        source: formText(data, 'source'),
        textVersion: formText(data, 'textVersion'),
        givenAt: dueFromLocal(formText(data, 'givenAt')) ?? '',
        ...(proof === undefined ? {} : { evidenceFileId: proof }),
      },
      () => {
        toast.success(t('saved'));
        onDone();
      },
    );
  }

  return (
    <form onSubmit={submit} className={FORM} noValidate>
      <Header title={t('consentTitle')} intro={t('consentIntro')} />
      <Field id="consent-contact" label={t('consentContact')} error={fieldError('contactId')}>
        <Select name="contactId" defaultValue={view.contacts[0]?.id}>
          {view.contacts.map((contact) => (
            <option key={contact.id} value={contact.id}>
              {contact.name}
            </option>
          ))}
        </Select>
      </Field>
      <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
        <Field id="consent-channel" label={t('consentChannel')} error={fieldError('channel')}>
          <Select name="channel" defaultValue={CONSENT_CHANNELS[0]}>
            {CONSENT_CHANNELS.map((channel) => (
              <option key={channel} value={channel}>
                {c(`channel.${channel}`)}
              </option>
            ))}
          </Select>
        </Field>
        <Field id="consent-purpose" label={t('consentPurpose')} error={fieldError('purpose')}>
          <Select name="purpose" defaultValue={CONSENT_PURPOSES[0]}>
            {CONSENT_PURPOSES.map((purpose) => (
              <option key={purpose} value={purpose}>
                {c(`purpose.${purpose}`)}
              </option>
            ))}
          </Select>
        </Field>
      </div>
      <Field id="consent-source" label={t('consentSource')} error={fieldError('source')}>
        <Select name="source" defaultValue="walk_in_form">
          {CONSENT_SOURCES.map((source) => (
            <option key={source} value={source}>
              {c(`source.${source}`)}
            </option>
          ))}
        </Select>
      </Field>
      <Field
        id="consent-version"
        label={t('consentVersion')}
        helper={t('consentVersionHelper')}
        error={fieldError('textVersion')}
      >
        <Input name="textVersion" required maxLength={40} autoComplete="off" />
      </Field>
      <Field id="consent-given" label={t('consentGiven')} error={fieldError('givenAt')}>
        <Input name="givenAt" type="datetime-local" defaultValue={now} max={now} />
      </Field>
      {proofLimit === undefined ? null : (
        <ProofUpload
          entityId={view.entityId}
          limit={proofLimit}
          onStart={() => {
            setProof(undefined);
            setUploading(true);
          }}
          onEnd={(fileId) => {
            setProof(fileId);
            setUploading(false);
          }}
        />
      )}
      <FailureMessage failure={formFailure} />
      <Footer onCancel={onCancel} pending={pending || uploading}>
        {t('submitRecord')}
      </Footer>
    </form>
  );
}

/**
 * The optional proof of a consent (a signed form, a photo of it), uploaded through the file flow
 * as `consent_evidence` of the page's company. `onEnd` names the file once its bytes landed, or
 * nothing when the upload failed or was cancelled.
 */
function ProofUpload({
  entityId,
  limit,
  onStart,
  onEnd,
}: {
  entityId: number;
  limit: UploadLimitView;
  onStart: () => void;
  onEnd: (fileId: string | undefined) => void;
}) {
  const t = useTranslations('customers.dialogs');
  const files = useTranslations('files');
  const sayError = useSayError();
  const recorded = useRef<string | undefined>(undefined);

  const types = new Intl.ListFormat('en-IN', { type: 'disjunction' }).format(
    limit.contentTypes.flatMap((type) => {
      const key = fileTypeKey(type);
      return key === undefined ? [] : [files(`shortTypes.${key}`)];
    }),
  );
  const size = sizeParts(limit.maxBytes);
  const sizeText = files(`size.${size.unit}`, { value: size.value });

  async function upload(file: File, controls: UploadControls): Promise<UploadResult> {
    recorded.current = undefined;
    onStart();
    let result: UploadResult | undefined;
    try {
      result = await sendFile(
        file,
        { entityId, purpose: 'consent_evidence' },
        controls,
        {
          checking: files('uploader.checking'),
          checkingLong: t('consentProofChecking'),
          ready: t('consentProofReady'),
          failed: files('uploader.failed'),
          error: sayError,
        },
        (fileId) => {
          recorded.current = fileId;
        },
      );
      return result;
    } finally {
      const kept = !controls.signal.aborted && result !== undefined && result.status !== 'failed';
      onEnd(kept ? recorded.current : undefined);
    }
  }

  return (
    <Uploader
      id={`consent-proof-${String(entityId)}`}
      label={t('consentProof')}
      hint={`${t('consentProofHelper')} ${files('uploader.limits', { types, size: sizeText })}`}
      accept={limit.contentTypes}
      maxBytes={limit.maxBytes}
      text={{
        choose: files('uploader.choose'),
        drop: files('uploader.drop'),
        cancel: files('uploader.cancel'),
        retry: files('uploader.retry'),
        started: files('uploader.started'),
        halfway: files('uploader.halfway'),
        cancelled: files('uploader.cancelled'),
        failed: files('uploader.failed'),
        wrongType: files('uploader.wrongType', { types }),
        tooLarge: files('uploader.tooLarge', { size: sizeText }),
        empty: files('uploader.empty'),
      }}
      upload={upload}
    />
  );
}

function WithdrawForm({ view, onDone, onCancel, consentId }: FormProps & { consentId: string }) {
  const t = useTranslations('customers.dialogs');
  const c = useTranslations('customers.consent');
  const { run, pending, failure } = useCommand(withdrawConsent);

  function submit(e: SyntheticEvent<HTMLFormElement>) {
    e.preventDefault();
    if (pending) return;
    run({ entityId: view.entityId, accountId: view.account.id, consentId }, () => {
      toast.success(c('withdrawnToast'));
      onDone();
    });
  }

  return (
    <form onSubmit={submit} className={FORM} noValidate>
      <Header title={t('withdrawTitle')} intro={t('withdrawIntro')} />
      <FailureMessage failure={failure} />
      <Footer onCancel={onCancel} pending={pending} danger>
        {t('submitWithdraw')}
      </Footer>
    </form>
  );
}

/**
 * A tag for one of the customer's leads, open or closed. With several it asks which, each by its kind
 * of work, its village and the day it came; none is chosen beforehand.
 */
function TagForm({ view, onDone, onCancel }: FormProps) {
  const t = useTranslations('customers.dialogs');
  const put = useCommand(tagLead);
  const make = useCommand(createTag);
  const { fieldError, formFailure } = useFieldFailure(put.failure ?? make.failure, [
    'opportunityId',
    'tagId',
    'name',
  ]);
  const leadName = useLeadName(view.leads);
  const [only, ...others] = view.leads;
  const several = others.length > 0;
  const [opportunityId, setOpportunityId] = useState(several ? '' : (only?.id ?? ''));
  const [unchosen, setUnchosen] = useState(false);
  const carried = new Set(
    view.leads.find((l) => l.id === opportunityId)?.tags.map((tag) => tag.id) ?? [],
  );
  const choices = view.tags.filter((tag) => !carried.has(tag.id));
  const pending = put.pending || make.pending;

  function submit(e: SyntheticEvent<HTMLFormElement>) {
    e.preventDefault();
    if (pending) return;
    const data = new FormData(e.currentTarget);
    const name = formText(data, 'name');
    const tagId = formText(data, 'tagId');
    const target = { entityId: view.entityId, opportunityId };
    if (opportunityId === '') {
      setUnchosen(true);
      document.getElementById('tag-lead')?.focus();
      return;
    }
    if (name !== '') {
      make.run({ entityId: view.entityId, name }, (tag) => {
        put.run({ ...target, tagId: tag.id }, onDone);
      });
      return;
    }
    if (tagId !== '') put.run({ ...target, tagId }, onDone);
  }

  return (
    <form onSubmit={submit} className={FORM} noValidate>
      <Header title={t('tagTitle')} intro={t('tagIntro')} />
      {several ? (
        <Field
          id="tag-lead"
          label={t('tagLead')}
          error={unchosen ? t('chooseLead') : fieldError('opportunityId')}
        >
          <Select
            name="opportunityId"
            value={opportunityId}
            onChange={(event) => {
              setOpportunityId(event.currentTarget.value);
              setUnchosen(false);
            }}
          >
            <option value="">{t('choose')}</option>
            {view.leads.map((lead) => (
              <option key={lead.id} value={lead.id}>
                {leadName(lead, { whole: true })}
              </option>
            ))}
          </Select>
        </Field>
      ) : null}
      {choices.length === 0 ? (
        <p className="text-text-muted">{t('noTags')}</p>
      ) : (
        <Field id="tag-choice" label={t('tag')} error={fieldError('tagId')}>
          <Select name="tagId" defaultValue="">
            <option value="">{t('choose')}</option>
            {choices.map((tag) => (
              <option key={tag.id} value={tag.id}>
                {tag.name}
              </option>
            ))}
          </Select>
        </Field>
      )}
      {view.canManageTags ? (
        <Field
          id="tag-new"
          label={t('newTag')}
          helper={t('newTagHelper')}
          error={fieldError('name')}
        >
          <Input name="name" maxLength={40} autoComplete="off" />
        </Field>
      ) : null}
      <TagList view={view} onDone={onDone} />
      <FailureMessage failure={formFailure} />
      <Footer onCancel={onCancel} pending={pending}>
        {t('submitAdd')}
      </Footer>
    </form>
  );
}

/**
 * The tags on the list, each with a button that takes it off (`crm.tag.archive`); the leads that
 * carry a tag keep it. Only for someone who may make tags; a tag of the whole group is left out
 * until every company is being viewed.
 */
function TagList({ view, onDone }: { view: Account360Dto; onDone: () => void }) {
  const t = useTranslations('customers.dialogs');
  const archive = useCommand(archiveTag);
  const [busy, setBusy] = useState<string | undefined>();
  const tags = archivableTags(view);
  if (tags.length === 0) return null;
  return (
    <section aria-labelledby="tag-list-heading" className="flex flex-col gap-2">
      <h3 id="tag-list-heading" className="text-text-muted font-medium">
        {t('tagListTitle')}
      </h3>
      <ul className="flex flex-col gap-1">
        {tags.map((tag) => (
          <li key={tag.id} className="flex flex-wrap items-center justify-between gap-2">
            <span className="break-words">{tag.name}</span>
            <Button
              type="button"
              size="sm"
              variant="ghost"
              aria-label={t('archiveTagLabel', { name: tag.name })}
              pending={archive.pending && busy === tag.id}
              onClick={() => {
                setBusy(tag.id);
                archive.run({ tagId: tag.id }, onDone);
              }}
            >
              {t('archiveTag')}
            </Button>
          </li>
        ))}
      </ul>
      <FailureMessage failure={archive.failure} />
    </section>
  );
}

function TaskForm({ view, onDone, onCancel }: FormProps) {
  const t = useTranslations('customers.dialogs');
  const tasks = useTranslations('customers.tasks');
  const leadName = useLeadName(view.leads);
  const { run, pending, failure } = useCommand(createTask);
  const fields = ['opportunityId', 'kind', 'dueAt', 'title'];
  const { fieldError, formFailure } = useFieldFailure(failure, fields);
  // In an hour, or tomorrow morning where a call back in an hour would be outside the calling hours.
  const [soon] = useState(() => {
    const inAnHour = localFromIso(new Date(Date.now() + 3_600_000).toISOString());
    return inCallingHours(inAnHour) ? inAnHour : defaultCallbackLocal(new Date());
  });

  function submit(e: SyntheticEvent<HTMLFormElement>) {
    e.preventDefault();
    if (pending) return;
    const data = new FormData(e.currentTarget);
    const title = formText(data, 'title');
    run(
      {
        entityId: view.entityId,
        opportunityId: formText(data, 'opportunityId'),
        kind: formText(data, 'kind'),
        dueAt: dueFromLocal(formText(data, 'dueAt')) ?? '',
        ...(title === '' ? {} : { title }),
      },
      onDone,
    );
  }

  if (view.leads.length === 0) {
    return (
      <div className={FORM}>
        <Header title={t('taskTitle')} intro={t('taskNoLead')} />
      </div>
    );
  }
  return (
    <form onSubmit={submit} className={FORM} noValidate>
      <Header title={t('taskTitle')} intro={t('taskIntro')} />
      <Field id="task-lead" label={t('taskLead')} error={fieldError('opportunityId')}>
        <Select name="opportunityId" defaultValue={view.leads[0]?.id}>
          {view.leads.map((lead) => (
            <option key={lead.id} value={lead.id}>
              {leadName(lead)} · {lead.stageName}
            </option>
          ))}
        </Select>
      </Field>
      <Field id="task-kind" label={t('taskKind')} error={fieldError('kind')}>
        <Select name="kind" defaultValue={TASK_KINDS[0]}>
          {TASK_KINDS.map((kind) => (
            <option key={kind} value={kind}>
              {tasks(`kind.${kind}`)}
            </option>
          ))}
        </Select>
      </Field>
      <Field
        id="task-due"
        label={t('taskDue')}
        helper={t('taskDueHelper')}
        error={fieldError('dueAt')}
      >
        <Input name="dueAt" type="datetime-local" defaultValue={soon} required />
      </Field>
      <Field
        id="task-title"
        label={t('taskNote')}
        helper={t('taskNoteHelper')}
        error={fieldError('title')}
      >
        <Input name="title" maxLength={80} autoComplete="off" />
      </Field>
      <FailureMessage failure={formFailure} />
      <Footer onCancel={onCancel} pending={pending}>
        {t('submitAdd')}
      </Footer>
    </form>
  );
}

function RescheduleForm({ view, onDone, onCancel, task }: FormProps & { task: CustomerTaskDto }) {
  const t = useTranslations('customers.dialogs');
  const { run, pending, failure } = useCommand(rescheduleTask);
  const { fieldError, formFailure } = useFieldFailure(failure, ['dueAt']);

  function submit(e: SyntheticEvent<HTMLFormElement>) {
    e.preventDefault();
    if (pending) return;
    const data = new FormData(e.currentTarget);
    run(
      {
        entityId: view.entityId,
        taskId: task.id,
        dueAt: dueFromLocal(formText(data, 'dueAt')) ?? '',
      },
      onDone,
    );
  }

  return (
    <form onSubmit={submit} className={FORM} noValidate>
      <Header title={t('rescheduleTitle')} />
      <Field
        id="task-new-due"
        label={t('taskDue')}
        helper={t('taskDueHelper')}
        error={fieldError('dueAt')}
      >
        <Input
          name="dueAt"
          type="datetime-local"
          defaultValue={localFromIso(task.dueAt)}
          required
        />
      </Field>
      <FailureMessage failure={formFailure} />
      <Footer onCancel={onCancel} pending={pending}>
        {t('submitSave')}
      </Footer>
    </form>
  );
}

function NoteForm({ view, onDone, onCancel }: FormProps) {
  const t = useTranslations('customers.dialogs');
  const leadName = useLeadName(view.leads);
  const { run, pending, failure } = useCommand(addNote);
  const { fieldError, formFailure } = useFieldFailure(failure, ['body', 'opportunityId']);

  function submit(e: SyntheticEvent<HTMLFormElement>) {
    e.preventDefault();
    if (pending) return;
    const data = new FormData(e.currentTarget);
    const lead = formText(data, 'opportunityId');
    run(
      {
        entityId: view.entityId,
        accountId: view.account.id,
        ...(lead === '' ? {} : { opportunityId: lead }),
        body: formText(data, 'body'),
      },
      onDone,
    );
  }

  return (
    <form onSubmit={submit} className={FORM} noValidate>
      <Header title={t('noteTitle')} intro={t('noteIntro')} />
      {view.leads.length === 0 ? null : (
        <Field id="note-lead" label={t('noteLead')} error={fieldError('opportunityId')}>
          <Select name="opportunityId" defaultValue="">
            <option value="">{t('noteWholeCustomer')}</option>
            {view.leads.map((lead) => (
              <option key={lead.id} value={lead.id}>
                {leadName(lead)} · {lead.stageName}
              </option>
            ))}
          </Select>
        </Field>
      )}
      <Field id="note-body" label={t('noteBody')} error={fieldError('body')}>
        <Textarea name="body" required maxLength={2000} rows={5} />
      </Field>
      <FailureMessage failure={formFailure} />
      <Footer onCancel={onCancel} pending={pending}>
        {t('submitAdd')}
      </Footer>
    </form>
  );
}
