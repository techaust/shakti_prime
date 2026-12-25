'use client';

import type {
  VendorAsRead,
  VendorDto,
  VendorNamesakeDto,
  VendorsNamedDto,
} from '@shakti/contracts';
import { Field } from '@shakti/ui';
import { ChangedFacts } from '@shakti/ui/changed-facts';
import { RadioField } from '@shakti/ui/radio-field';
import { useTranslations } from 'next-intl';
import Link from 'next/link';
import { useState, type SyntheticEvent } from 'react';
import { createVendor, findVendorsNamed, updateVendor } from '../../actions/procurement';
import { VENDOR_KINDS } from '../../screens/contract-values';
import { vendorHref } from '../../screens/buying-links';
import { lookUpFirst, namesakeWords } from '../../screens/vendor-namesakes';
import { FollowingInput } from '../catalogue/following';
import { FailureMessage, useFieldFailure } from '../screens/failure';
import { formText } from '../screens/form-data';
import { useAsRead, type AsReadWords } from '../screens/use-as-read';
import { useCommand, useQuery } from '../screens/use-command';
import { FormDialog, type OpenedForm } from './form-dialog';

const FIELDS = [
  'name',
  'gstin',
  'pan',
  'stateCode',
  'address',
  'paymentTermsDays',
  'leadTimeDays',
  'notes',
] as const;

/** A whole number of days as typed, or undefined when the box is empty; NaN when it is not one. */
function daysOf(typed: string): number | undefined {
  const value = typed.trim();
  if (value === '') return undefined;
  return /^\d{1,3}$/.test(value) ? Number(value) : Number.NaN;
}

/** The fields of a vendor that its form saves; those of a new one, before anything is written. */
function vendorAsRead(vendor: VendorDto | undefined): VendorAsRead {
  return {
    name: vendor?.name ?? '',
    gstin: vendor?.gstin ?? null,
    stateCode: vendor?.stateCode ?? null,
    pan: vendor?.pan ?? null,
    address: vendor?.address ?? {},
    paymentTermsDays: vendor?.paymentTermsDays ?? null,
    leadTimeDays: vendor?.leadTimeDays ?? null,
    kind: vendor?.kind ?? 'supplier',
    notes: vendor?.notes ?? null,
  };
}

/** Whether the PAN is the one inside the GSTIN, its third to twelfth characters. */
const holdsPan = (gstin: string, pan: string) =>
  gstin.replaceAll(/\s/g, '').toUpperCase().slice(2, 12) === pan.toUpperCase();

/** How the form names each field of a vendor, and says its value. */
function useVendorFacts(): AsReadWords<VendorAsRead> {
  const t = useTranslations('procurement.vendorForm');
  const notSet = useTranslations('common')('notSet');
  const asIs = (value: string | number | null) => value;
  return {
    name: { label: t('name'), show: asIs },
    gstin: { label: t('gstin'), show: asIs },
    stateCode: { label: t('stateCode'), show: asIs },
    pan: { label: t('pan'), show: asIs },
    address: {
      label: t('addressHeading'),
      show: ({ line1, line2, city, pin }) =>
        [line1, line2, city, pin].filter(Boolean).join(', ') || notSet,
    },
    paymentTermsDays: { label: t('paymentTerms'), show: asIs },
    leadTimeDays: { label: t('leadTime'), show: asIs },
    kind: { label: t('kind'), show: (kind) => t(`kinds.${kind}`) },
    notes: { label: t('notes'), show: asIs },
  };
}

/**
 * Adds a vendor of the group, or edits one: its name, GSTIN (which gives the state and the PAN),
 * the PAN of a supplier without GST registration, its address, payment terms and delivery time. A
 * new vendor with no GSTIN is first looked up by name: vendors of that name already on the list are
 * shown, and the person adds it anyway or goes back. An edit sends the vendor as the form showed it:
 * what a colleague changed meanwhile is told first, and the boxes nobody wrote in follow it.
 */
export function VendorFormDialog({
  vendor,
  kind: startsAs = 'supplier',
  onDone,
  ...dialog
}: Omit<OpenedForm, 'onDone'> & {
  vendor?: VendorDto;
  /** What a new vendor starts as. */
  kind?: VendorDto['kind'];
  /** It is saved; `message` says so. */
  onDone: (message: string, vendor: VendorDto) => void;
}) {
  const t = useTranslations('procurement.vendorForm');
  const create = useCommand(createVendor);
  const update = useCommand(updateVendor);
  const { pending, failure } = vendor === undefined ? create : update;
  const look = useQuery<VendorsNamedDto>();
  // The vendors found under a name, until the name or the GSTIN changes. The name is kept with them,
  // so a name typed while the answer was on its way is looked up again before it is added.
  const [namesakes, setNamesakes] = useState<{ name: string; vendors: VendorNamesakeDto[] }>();
  const [opened] = useState(() => vendorAsRead(vendor));
  const { seen, changed, otherFailure } = useAsRead(opened, failure, useVendorFacts());
  const { fieldError, formFailure } = useFieldFailure(otherFailure, FIELDS);
  const [chosenKind, setKind] = useState<VendorDto['kind']>();
  const kind = chosenKind ?? (vendor === undefined ? startsAs : seen.kind);
  const [daysWrong, setDaysWrong] = useState<'paymentTermsDays' | 'leadTimeDays' | undefined>();

  const [panOther, setPanOther] = useState(false);

  function lookAgain() {
    setNamesakes(undefined);
  }

  function submit(e: SyntheticEvent<HTMLFormElement>) {
    e.preventDefault();
    if (pending || look.pending) return;
    const data = new FormData(e.currentTarget);
    const terms = daysOf(formText(data, 'paymentTermsDays'));
    const lead = daysOf(formText(data, 'leadTimeDays'));
    if (Number.isNaN(terms)) {
      setDaysWrong('paymentTermsDays');
      return;
    }
    if (Number.isNaN(lead)) {
      setDaysWrong('leadTimeDays');
      return;
    }
    setDaysWrong(undefined);
    const text = (name: string) => {
      const value = formText(data, name).trim();
      return value === '' ? undefined : value;
    };
    const gstin = text('gstin');
    const pan = text('pan');
    // A registered vendor's PAN is the one inside its GSTIN. Another one typed beside it is asked
    // about and never dropped unsaid, also where a colleague gave the GSTIN meanwhile.
    const other = gstin !== undefined && pan !== undefined && !holdsPan(gstin, pan);
    setPanOther(other);
    if (other) return;
    const address = {
      ...(text('line1') === undefined ? {} : { line1: text('line1') }),
      ...(text('line2') === undefined ? {} : { line2: text('line2') }),
      ...(text('city') === undefined ? {} : { city: text('city') }),
      ...(text('pin') === undefined ? {} : { pin: text('pin') }),
    };
    const input = {
      name: formText(data, 'name'),
      // Checked when it is changed: an older mistyped one, which stays with its PAN, stops no other
      // change. A registered vendor's PAN is read from its GSTIN. Changed is against what the form last
      // said of it: the old number typed back over a colleague's new one is a change.
      ...(gstin !== undefined && gstin === seen.gstin
        ? {}
        : { gstin: gstin ?? null, pan: gstin === undefined ? (pan ?? null) : null }),
      address,
      paymentTermsDays: terms ?? null,
      leadTimeDays: lead ?? null,
      notes: text('notes') ?? null,
      // J6: a supplier of goods, or a contractor whose charges are project costs.
      kind,
    };
    const done = (saved: VendorDto) => {
      onDone(t(vendor === undefined ? 'created' : 'saved', { name: saved.name }), saved);
    };
    if (vendor !== undefined) {
      update.run({ vendorId: vendor.id, ...input, seen }, done);
      return;
    }
    const name = input.name.trim();
    if (!lookUpFirst(name, gstin, namesakes?.name)) {
      create.run(input, done);
      return;
    }
    look.load(
      () => findVendorsNamed({ name }),
      ({ vendors }) => {
        if (vendors.length > 0) setNamesakes({ name, vendors });
        else create.run(input, done);
      },
    );
  }

  return (
    <FormDialog
      {...dialog}
      title={vendor === undefined ? t('createTitle') : t('editTitle', { name: vendor.name })}
      intro={t('intro')}
      submitLabel={namesakes === undefined ? t('submit') : t('addAnyway')}
      pending={pending || look.pending}
      onSubmit={submit}
    >
      <Field id="vendor-name" label={t('name')} error={fieldError('name')}>
        <FollowingInput
          name="name"
          required
          maxLength={160}
          autoComplete="organization"
          stands={seen.name}
          onChange={lookAgain}
        />
      </Field>
      <div className="grid gap-4 sm:grid-cols-2">
        <Field
          id="vendor-gstin"
          label={t('gstin')}
          helper={t('gstinHelper')}
          error={fieldError('gstin') ?? fieldError('stateCode')}
        >
          <FollowingInput
            name="gstin"
            maxLength={15}
            autoComplete="off"
            autoCapitalize="characters"
            stands={seen.gstin ?? ''}
            onChange={lookAgain}
          />
        </Field>
        <Field
          id="vendor-pan"
          label={t('pan')}
          helper={t('panHelper')}
          error={panOther ? t('panOther') : fieldError('pan')}
        >
          <FollowingInput
            name="pan"
            maxLength={10}
            autoComplete="off"
            autoCapitalize="characters"
            stands={seen.gstin === null ? (seen.pan ?? '') : ''}
          />
        </Field>
      </div>
      <fieldset className="flex flex-col gap-4">
        <legend className="text-h3 mb-2">{t('addressHeading')}</legend>
        <Field id="vendor-line1" label={t('line1')} error={fieldError('address')}>
          <FollowingInput
            name="line1"
            maxLength={120}
            autoComplete="address-line1"
            stands={seen.address.line1 ?? ''}
          />
        </Field>
        <Field id="vendor-line2" label={t('line2')}>
          <FollowingInput
            name="line2"
            maxLength={120}
            autoComplete="address-line2"
            stands={seen.address.line2 ?? ''}
          />
        </Field>
        <div className="grid gap-4 sm:grid-cols-2">
          <Field id="vendor-city" label={t('city')}>
            <FollowingInput
              name="city"
              maxLength={80}
              autoComplete="address-level2"
              stands={seen.address.city ?? ''}
            />
          </Field>
          <Field id="vendor-pin" label={t('pin')}>
            <FollowingInput
              name="pin"
              inputMode="numeric"
              maxLength={6}
              autoComplete="postal-code"
              stands={seen.address.pin ?? ''}
              className="tabular-nums"
            />
          </Field>
        </div>
      </fieldset>
      <div className="grid gap-4 sm:grid-cols-2">
        <Field
          id="vendor-terms"
          label={t('paymentTerms')}
          helper={t('daysHelper')}
          error={daysWrong === 'paymentTermsDays' ? t('daysWrong') : fieldError('paymentTermsDays')}
        >
          <FollowingInput
            name="paymentTermsDays"
            inputMode="numeric"
            maxLength={3}
            autoComplete="off"
            stands={seen.paymentTermsDays?.toString() ?? ''}
            className="tabular-nums"
          />
        </Field>
        <Field
          id="vendor-lead-time"
          label={t('leadTime')}
          helper={t('daysHelper')}
          error={daysWrong === 'leadTimeDays' ? t('daysWrong') : fieldError('leadTimeDays')}
        >
          <FollowingInput
            name="leadTimeDays"
            inputMode="numeric"
            maxLength={3}
            autoComplete="off"
            stands={seen.leadTimeDays?.toString() ?? ''}
            className="tabular-nums"
          />
        </Field>
      </div>
      <RadioField
        legend={t('kind')}
        name="kind"
        value={kind}
        onValueChange={setKind}
        options={VENDOR_KINDS.map((value) => ({
          value,
          label: t(`kinds.${value}`),
          ...(value === 'contractor' ? { detail: t('kindHelper') } : {}),
        }))}
      />
      <Field id="vendor-notes" label={t('notes')} error={fieldError('notes')}>
        <FollowingInput
          name="notes"
          maxLength={2000}
          autoComplete="off"
          stands={seen.notes ?? ''}
        />
      </Field>
      {changed === undefined ? null : <ChangedFacts {...changed} />}
      <FailureMessage failure={formFailure} />
      <FailureMessage failure={look.failure} />
      {namesakes === undefined ? null : (
        <div role="alert" className="flex flex-col gap-1">
          <p>{t('namesakes', { count: namesakes.vendors.length })}</p>
          <ul className="flex list-disc flex-col gap-1 pl-5">
            {namesakes.vendors.map((v) => (
              <li key={v.id}>
                <Link href={vendorHref(v.id)} className="text-accent-text underline">
                  {namesakeWords(v, (gstin) => t('namesakeGstin', { gstin }))}
                </Link>
              </li>
            ))}
          </ul>
        </div>
      )}
    </FormDialog>
  );
}
