'use client';

import type {
  ItemLinkAsRead,
  ItemVendorAsRead,
  VendorContactDto,
  VendorContactsAsRead,
} from '@shakti/contracts';
import { Button, Field, Input } from '@shakti/ui';
import { ChangedFacts } from '@shakti/ui/changed-facts';
import { AddIcon } from '@shakti/ui/icons';
import { useTranslations } from 'next-intl';
import { useState, type SyntheticEvent } from 'react';
import { getItemVendorFacts, setItemVendor, setVendorContacts } from '../../actions/procurement';
import { formatPhone } from '../../screens/format';
import {
  followedPeople,
  keyedAlike,
  personAsRead,
  personDraft,
  type PersonDraft,
} from '../../screens/vendor-people';
import { FollowingCheck, FollowingInput } from '../catalogue/following';
import { FailureMessage } from '../screens/failure';
import { formText } from '../screens/form-data';
import { useAsRead } from '../screens/use-as-read';
import { useCommand, useQuery } from '../screens/use-command';
import { FormDialog, type OpenedForm } from './form-dialog';
import { ItemSearch, type FoundItem } from './item-search';

/** The most people a vendor keeps (`VENDOR_CONTACTS_MAX`). */
const MAX_PEOPLE = 20;

/**
 * A vendor's people as a set: each with a name and, when known, a role, a mobile number and an
 * email. Saving replaces the people the vendor had, so the form sends those it opened with: people a
 * colleague changed meanwhile are told first, and the form then has them and what was typed here.
 */
export function ContactsDialog({
  vendorId,
  vendorName,
  contacts,
  onDone,
  ...opened
}: OpenedForm & {
  vendorId: string;
  vendorName: string;
  contacts: readonly VendorContactDto[];
}) {
  const t = useTranslations('procurement.peopleForm');
  const { run, pending, failure } = useCommand(setVendorContacts);
  const [read] = useState(() => ({ contacts: contacts.map(personAsRead) }));
  const { seen, changed, otherFailure } = useAsRead<VendorContactsAsRead>(read, failure, {
    contacts: {
      label: t('people'),
      show: (list) =>
        list.length === 0
          ? t('none')
          : list.map((p, at) => (
              // By place: two people may be written alike.
              <span key={at} className="block">
                {[p.name, p.role, p.phone === null ? null : formatPhone(p.phone), p.email]
                  .filter(Boolean)
                  .join(', ')}
              </span>
            )),
    },
  });
  const [start, setStart] = useState(() => contacts.map((c) => personDraft(c, c.id)));
  const [people, setPeople] = useState<PersonDraft[]>(start);
  const [nameMissing, setNameMissing] = useState(false);

  function change(key: string, field: keyof Omit<PersonDraft, 'key'>, value: string) {
    setPeople((all) => all.map((p) => (p.key === key ? { ...p, [field]: value } : p)));
  }

  function submit(e: SyntheticEvent<HTMLFormElement>) {
    e.preventDefault();
    if (pending) return;
    const kept = people.filter(
      (p) =>
        p.name.trim() !== '' ||
        p.role.trim() !== '' ||
        p.phone.trim() !== '' ||
        p.email.trim() !== '',
    );
    if (kept.some((p) => p.name.trim() === '')) {
      setNameMissing(true);
      return;
    }
    setNameMissing(false);
    const value = (text: string) => (text.trim() === '' ? null : text.trim());
    run(
      {
        vendorId,
        contacts: kept.map((p) => ({
          name: p.name.trim(),
          role: value(p.role),
          phone: value(p.phone),
          email: value(p.email),
        })),
        seen,
      },
      () => {
        onDone(t('saved', { name: vendorName }));
      },
      {
        onFailed: ({ asRead }) => {
          if (asRead === undefined) return;
          const { contacts: list } = asRead.now as VendorContactsAsRead;
          const now = keyedAlike(
            list.map((person) => personDraft(person, crypto.randomUUID())),
            start,
          );
          setPeople((mine) => followedPeople(mine, start, now));
          setStart(now);
        },
      },
    );
  }

  return (
    <FormDialog
      {...opened}
      title={t('title', { name: vendorName })}
      intro={t('intro')}
      submitLabel={t('submit')}
      pending={pending}
      changed={people.length !== start.length || people.some((p, at) => p.key !== start[at]?.key)}
      onSubmit={submit}
    >
      {people.length === 0 ? <p className="text-text-muted">{t('none')}</p> : null}
      {people.map((p, index) => (
        <fieldset key={p.key} className="border-border flex flex-col gap-3 rounded-md border p-3">
          <legend className="px-1 font-medium">{t('person', { number: index + 1 })}</legend>
          <div className="grid gap-3 sm:grid-cols-2">
            <Field
              id={`person-name-${p.key}`}
              label={t('name')}
              error={nameMissing && p.name.trim() === '' ? t('nameMissing') : undefined}
            >
              <Input
                value={p.name}
                maxLength={120}
                autoComplete="off"
                onChange={(e) => {
                  change(p.key, 'name', e.currentTarget.value);
                }}
              />
            </Field>
            <Field id={`person-role-${p.key}`} label={t('role')}>
              <Input
                value={p.role}
                maxLength={80}
                autoComplete="off"
                onChange={(e) => {
                  change(p.key, 'role', e.currentTarget.value);
                }}
              />
            </Field>
            <Field id={`person-phone-${p.key}`} label={t('phone')}>
              <Input
                value={p.phone}
                type="tel"
                inputMode="tel"
                maxLength={20}
                autoComplete="off"
                onChange={(e) => {
                  change(p.key, 'phone', e.currentTarget.value);
                }}
              />
            </Field>
            <Field id={`person-email-${p.key}`} label={t('email')}>
              <Input
                value={p.email}
                type="email"
                maxLength={254}
                autoComplete="off"
                onChange={(e) => {
                  change(p.key, 'email', e.currentTarget.value);
                }}
              />
            </Field>
          </div>
          <Button
            variant="secondary"
            size="sm"
            className="self-start"
            aria-label={t('removeFor', { number: index + 1 })}
            onClick={() => {
              setPeople((all) => all.filter((x) => x.key !== p.key));
            }}
          >
            {t('remove')}
          </Button>
        </fieldset>
      ))}
      {people.length < MAX_PEOPLE ? (
        <Button
          variant="secondary"
          className="self-start"
          onClick={() => {
            setPeople((all) => [
              ...all,
              { key: crypto.randomUUID(), name: '', role: '', phone: '', email: '' },
            ]);
          }}
        >
          <AddIcon aria-hidden />
          {t('add')}
        </Button>
      ) : (
        <p className="text-text-muted">{t('most', { most: MAX_PEOPLE })}</p>
      )}
      {changed === undefined ? null : <ChangedFacts {...changed} />}
      <FailureMessage failure={otherFailure} />
    </FormDialog>
  );
}

/** What the page shows of an item that is not on the vendor's list. */
const NOT_LISTED: ItemLinkAsRead = { supplies: false, vendorItemCode: null, isPreferred: false };

/** The same with the vendor the item is bought from first, once that was read. */
type LinkFacts = ItemLinkAsRead & Partial<Pick<ItemVendorAsRead, 'preferredVendor'>>;

/**
 * Adds an item the vendor supplies: the item, the vendor's own code for it, and whether the
 * vendor is the item's preferred one. Marking it takes the mark from another vendor, so the form
 * says who has it once the item is chosen, and the mark is not taken unless that was read: one a
 * colleague gave another vendor meanwhile is told first.
 */
export function ItemLinkDialog({
  vendorId,
  vendorName,
  exclude,
  onDone,
  ...opened
}: OpenedForm & {
  vendorId: string;
  vendorName: string;
  exclude: readonly string[];
}) {
  const t = useTranslations('procurement.itemForm');
  const common = useTranslations('common');
  const yes = (is: boolean) => common(is ? 'yes' : 'no');
  const [item, setItem] = useState<FoundItem | undefined>();
  const { run, pending, failure } = useCommand(setItemVendor, item?.id);
  const [itemMissing, setItemMissing] = useState(false);
  const look = useQuery<ItemVendorAsRead>();
  /** Who the item is bought from first, once that was read. */
  const [first, setFirst] = useState<{
    itemId: string;
    vendor: ItemVendorAsRead['preferredVendor'];
  }>();
  const holder = first !== undefined && first.itemId === item?.id ? first.vendor : undefined;
  const {
    seen: read,
    changed,
    otherFailure,
  } = useAsRead<LinkFacts>(
    holder === undefined ? NOT_LISTED : { ...NOT_LISTED, preferredVendor: holder },
    failure,
    {
      supplies: { label: t('supplies'), show: yes },
      vendorItemCode: { label: t('code'), show: (code) => code },
      isPreferred: { label: t('preferred'), show: yes },
      preferredVendor: { label: t('first'), show: (vendor) => vendor?.name },
    },
  );

  // Told that a colleague gave this vendor the mark, the form knows who has it: nobody to take it
  // from, whoever had it when the item was chosen.
  const seen: LinkFacts = read.isPreferred
    ? { ...read, preferredVendor: { id: vendorId, name: vendorName } }
    : read;

  function readFirst(itemId: string) {
    look.load(
      () => getItemVendorFacts({ vendorId, itemId }),
      ({ preferredVendor }) => {
        setFirst({ itemId, vendor: preferredVendor });
      },
    );
  }

  function submit(e: SyntheticEvent<HTMLFormElement>) {
    e.preventDefault();
    if (pending || look.pending) return;
    if (item === undefined) {
      setItemMissing(true);
      return;
    }
    const data = new FormData(e.currentTarget);
    const code = formText(data, 'vendorItemCode').trim();
    const isPreferred = data.get('isPreferred') === 'on';
    if (isPreferred && seen.preferredVendor === undefined) {
      // It could not be read before: once it is, the person sees from whom the mark is taken.
      readFirst(item.id);
      return;
    }
    run(
      {
        vendorId,
        itemId: item.id,
        vendorItemCode: code === '' ? null : code,
        isPreferred,
        seen,
      },
      () => {
        onDone(t('saved', { item: item.name, name: vendorName }));
      },
    );
  }

  return (
    <FormDialog
      {...opened}
      title={t('title', { name: vendorName })}
      intro={t('intro')}
      submitLabel={t('submit')}
      pending={pending || look.pending}
      changed={item !== undefined}
      onSubmit={submit}
    >
      <ItemSearch
        id="vendor-item-search"
        item={item}
        exclude={exclude}
        error={itemMissing && item === undefined ? t('itemMissing') : undefined}
        onItemChange={(found) => {
          setItem(found);
          if (found !== undefined) readFirst(found.id);
        }}
      />
      <Field id="vendor-item-code" label={t('code')} helper={t('codeHelper')}>
        <FollowingInput
          name="vendorItemCode"
          maxLength={60}
          autoComplete="off"
          stands={seen.vendorItemCode ?? ''}
        />
      </Field>
      <FollowingCheck
        name="isPreferred"
        label={t('preferred')}
        stands={seen.isPreferred}
        detail={
          seen.isPreferred || seen.preferredVendor === undefined
            ? undefined
            : seen.preferredVendor === null
              ? t('firstNobody')
              : t('firstIs', { vendor: seen.preferredVendor.name })
        }
      />
      {changed === undefined ? null : <ChangedFacts {...changed} />}
      <FailureMessage failure={otherFailure ?? (holder === undefined ? look.failure : undefined)} />
    </FormDialog>
  );
}
