'use client';

import type { ClaimBinsDto, ClaimVendorsDto, CustomerProductsDto, HubNamesDto } from '@shakti/contracts';
import { Field, Input, Select } from '@shakti/ui';
import { RadioField } from '@shakti/ui/radio-field';
import { useTranslations } from 'next-intl';
import { useState, type ReactNode } from 'react';
import { readClaimBins, readClaimVendors, readCompanyHubs } from '../../actions/return-work';
import {
  identifyWarrantySerial,
  raiseWarrantyRma,
  replaceWarranty,
  settleWarrantyClaim,
} from '../../actions/warranty';
import { moneyFromTyped } from '../../screens/format';
import { FormDialog } from '../dispatch/dispatch-actions';
import { useFieldFailure } from '../screens/failure';
import { formText } from '../screens/form-data';
import { useCommand } from '../screens/use-command';
import { ChoicesState } from './choices-state';
import type { ClaimAskProps } from './claim-tasks';
import { ProductChoice } from './product-choice';
import { useChoices } from './use-choices';

/** A hub and one of its bins, each empty until the person says it. */
interface Place {
  hubId: string;
  binId: string;
}
const NOWHERE: Place = { hubId: '', binId: '' };

/** The hubs a product stands in: none on the road. */
const standing = (names: HubNamesDto): HubNamesDto['hubs'] =>
  names.hubs.filter((hub) => hub.kind !== 'transit');

/**
 * A bin, by its hub: the hubs by name, then the bins of the one that is chosen. Neither is chosen
 * for the person, since a bin in another town is easily missed.
 */
function PlaceFields({
  id,
  entityId,
  hubs,
  kind,
  label,
  helper,
  place,
  onChange,
  tried,
  error,
}: {
  id: string;
  entityId: number;
  hubs: HubNamesDto['hubs'];
  kind: 'storage' | 'quarantine';
  /** What the bin is for: "It leaves bin". */
  label: string;
  helper?: string;
  place: Place;
  onChange: (place: Place) => void;
  /** The form was sent: what is missing is said. */
  tried: boolean;
  /** What the server says of the bin. */
  error: ReactNode;
}) {
  const t = useTranslations('warranty.ask');
  const read = useChoices<ClaimBinsDto>(place.hubId, () =>
    readClaimBins({ entityId, hubId: place.hubId }),
  );
  const bins = read.data?.bins.filter((bin) => bin.kind === kind);
  return (
    <>
      <Field
        id={`${id}-hub`}
        label={t(`hubOf.${kind}`)}
        error={tried && place.hubId === '' ? t('hubMissing') : undefined}
      >
        <Select
          value={place.hubId}
          onChange={(event) => {
            onChange({ hubId: event.target.value, binId: '' });
          }}
        >
          <option value="">{t('chooseHub')}</option>
          {hubs.map((hub) => (
            <option key={hub.id} value={hub.id}>
              {hub.name}
            </option>
          ))}
        </Select>
      </Field>
      {place.hubId === '' ? null : bins === undefined ? (
        <ChoicesState
          choices={read}
          waiting={t('binsWaiting')}
          missing={tried ? t('binMissing') : undefined}
        />
      ) : (
        <Field
          id={id}
          label={label}
          helper={bins.length === 0 ? t(`noBin.${kind}`) : helper}
          error={tried && place.binId === '' ? t('binMissing') : error}
        >
          <Select
            value={place.binId}
            onChange={(event) => {
              onChange({ ...place, binId: event.target.value });
            }}
          >
            <option value="">{t('chooseBin')}</option>
            {bins.map((bin) => (
              <option key={bin.id} value={bin.id}>
                {bin.code}
              </option>
            ))}
          </Select>
        </Field>
      )}
    </>
  );
}

/** Which of the customer's products has the fault; the claim goes on only while its warranty runs. */
export function FindDialog({ claim, returnFocusTo, onClose, onDone }: ClaimAskProps) {
  const t = useTranslations('warranty.ask');
  const find = useCommand(identifyWarrantySerial);
  const [read, setRead] = useState<CustomerProductsDto>();
  const [serialId, setSerialId] = useState<string>();
  const [tried, setTried] = useState(false);
  // Those a claim goes on with stand first, so none among the first ones is none at all.
  const none = read?.products.every((product) => product.refusal !== null) === true;
  const nothing = read?.products.length === 0;
  return (
    <FormDialog
      id="claim-find"
      title={t('findTitle')}
      intro={t(nothing ? 'findNone' : 'findNote', { customer: claim.customer })}
      confirm={t('findSubmit')}
      pending={find.pending}
      failure={find.failure}
      disabled={none}
      returnFocusTo={returnFocusTo}
      onClose={onClose}
      onSubmit={() => {
        setTried(true);
        if (serialId === undefined || find.pending) return;
        find.run({ entityId: claim.entityId, claimId: claim.id, serialId }, () => {
          onDone(t('found'));
        });
      }}
    >
      <ProductChoice
        accountId={claim.accountId}
        entityId={claim.entityId}
        legend={t('product')}
        value={serialId}
        onChange={setSerialId}
        onRead={setRead}
        missing={
          tried && serialId === undefined
            ? { chosen: t('productMissing'), read: t('productsFirst') }
            : undefined
        }
      />
      {none && !nothing ? <p className="text-text-muted">{t('allOver')}</p> : null}
    </FormDialog>
  );
}

/**
 * A new one of the same product from stock, by its serial number, and where the faulty one is: back
 * in a quarantine bin, or still with the customer.
 */
export function ReplaceDialog({ claim, returnFocusTo, onClose, onDone }: ClaimAskProps) {
  const t = useTranslations('warranty.ask');
  const replace = useCommand(replaceWarranty);
  const { fieldError, formFailure } = useFieldFailure(replace.failure, [
    'replacementSerialNo',
    'fromBinId',
    'faultyBinId',
  ]);
  const { entityId } = claim;
  const hubs = useChoices<HubNamesDto>('hubs', () => readCompanyHubs({ entityId }));
  const [from, setFrom] = useState(NOWHERE);
  const [to, setTo] = useState<Place>();
  // The faulty one comes back to the hub the new one leaves, unless the person says another.
  const back = to ?? { hubId: from.hubId, binId: '' };
  const [faulty, setFaulty] = useState<'back' | 'customer'>();
  const [tried, setTried] = useState(false);
  const [noSerial, setNoSerial] = useState(false);
  return (
    <FormDialog
      id="claim-replace"
      title={t('replaceTitle', { customer: claim.customer })}
      intro={t('replaceNote', { item: claim.itemName ?? '' })}
      confirm={t('replaceSubmit')}
      pending={replace.pending}
      failure={formFailure}
      returnFocusTo={returnFocusTo}
      onClose={onClose}
      onSubmit={(data) => {
        const replacementSerialNo = formText(data, 'replacementSerialNo');
        setTried(true);
        setNoSerial(replacementSerialNo === '');
        if (
          replacementSerialNo === '' ||
          from.binId === '' ||
          faulty === undefined ||
          (faulty === 'back' && back.binId === '') ||
          replace.pending
        ) {
          return;
        }
        replace.run(
          {
            entityId,
            claimId: claim.id,
            fromBinId: from.binId,
            replacementSerialNo,
            ...(faulty === 'back' ? { faultyBinId: back.binId } : {}),
          },
          () => {
            onDone(t('replaced'));
          },
        );
      }}
    >
      <Field
        id="claim-new-serial"
        label={t('newSerial')}
        helper={t('newSerialNote')}
        error={noSerial ? t('serialMissing') : fieldError('replacementSerialNo')}
      >
        <Input name="replacementSerialNo" autoComplete="off" spellCheck={false} maxLength={100} />
      </Field>
      {hubs.data === undefined ? (
        <ChoicesState
          choices={hubs}
          waiting={t('hubsWaiting')}
          missing={tried ? t('hubMissing') : undefined}
        />
      ) : (
        <PlaceFields
          id="claim-from-bin"
          entityId={entityId}
          hubs={standing(hubs.data)}
          kind="storage"
          label={t('fromBin')}
          place={from}
          onChange={setFrom}
          tried={tried}
          error={fieldError('fromBinId')}
        />
      )}
      <RadioField
        legend={t('faultyWhere')}
        name="faulty"
        value={faulty}
        onValueChange={setFaulty}
        options={[
          { value: 'back', label: t('faultyBack'), detail: t('faultyBackNote') },
          { value: 'customer', label: t('faultyWithCustomer'), detail: t('faultyLaterNote') },
        ]}
        error={tried && faulty === undefined ? t('faultyMissing') : undefined}
      />
      {faulty === 'back' && hubs.data !== undefined ? (
        <PlaceFields
          id="claim-faulty-bin"
          entityId={entityId}
          hubs={standing(hubs.data)}
          kind="quarantine"
          label={t('faultyBin')}
          place={back}
          onChange={setTo}
          tried={tried}
          error={fieldError('faultyBinId')}
        />
      ) : null}
    </FormDialog>
  );
}

/** The faulty one goes to its vendor, with the number they gave for it. */
export function SendDialog({ claim, returnFocusTo, onClose, onDone }: ClaimAskProps) {
  const t = useTranslations('warranty.ask');
  const send = useCommand(raiseWarrantyRma);
  const { fieldError, formFailure } = useFieldFailure(send.failure, [
    'vendorId',
    'supplierRmaRef',
    'faultyBinId',
  ]);
  const { entityId } = claim;
  const vendors = useChoices<ClaimVendorsDto>('vendors', () => readClaimVendors({ entityId }));
  const hubs = useChoices<HubNamesDto>(claim.faultyBack ? '' : 'hubs', () =>
    readCompanyHubs({ entityId }),
  );
  const [place, setPlace] = useState(NOWHERE);
  const [tried, setTried] = useState(false);
  const [vendorId, setVendorId] = useState('');
  const [missing, setMissing] = useState({ vendor: false, number: false });
  return (
    <FormDialog
      id="claim-send"
      title={t('sendTitle')}
      intro={t('sendNote', { item: claim.itemName ?? '' })}
      confirm={t('sendSubmit')}
      pending={send.pending}
      failure={formFailure}
      returnFocusTo={returnFocusTo}
      onClose={onClose}
      onSubmit={(data) => {
        const supplierRmaRef = formText(data, 'supplierRmaRef');
        setTried(true);
        setMissing({ vendor: vendorId === '', number: supplierRmaRef === '' });
        if (
          vendorId === '' ||
          supplierRmaRef === '' ||
          (!claim.faultyBack && place.binId === '') ||
          send.pending
        ) {
          return;
        }
        send.run(
          {
            entityId,
            claimId: claim.id,
            vendorId,
            supplierRmaRef,
            ...(claim.faultyBack ? {} : { faultyBinId: place.binId }),
          },
          () => {
            onDone(t('sent'));
          },
        );
      }}
    >
      {vendors.data === undefined ? (
        <ChoicesState
          choices={vendors}
          waiting={t('vendorsWaiting')}
          missing={missing.vendor ? t('vendorMissing') : undefined}
        />
      ) : (
        <Field
          id="claim-vendor"
          label={t('vendor')}
          error={missing.vendor && vendorId === '' ? t('vendorMissing') : fieldError('vendorId')}
        >
          <Select
            value={vendorId}
            onChange={(event) => {
              setVendorId(event.target.value);
            }}
          >
            <option value="">{t('chooseVendor')}</option>
            {vendors.data.vendors.map((vendor) => (
              <option key={vendor.id} value={vendor.id}>
                {vendor.name}
              </option>
            ))}
          </Select>
        </Field>
      )}
      <Field
        id="claim-their-number"
        label={t('theirNumber')}
        helper={t('theirNumberNote')}
        error={missing.number ? t('theirNumberMissing') : fieldError('supplierRmaRef')}
      >
        <Input name="supplierRmaRef" autoComplete="off" maxLength={100} />
      </Field>
      {claim.faultyBack ? null : hubs.data === undefined ? (
        <ChoicesState
          choices={hubs}
          waiting={t('hubsWaiting')}
          missing={tried ? t('hubMissing') : undefined}
        />
      ) : (
        <PlaceFields
          id="claim-send-bin"
          entityId={entityId}
          hubs={standing(hubs.data)}
          kind="quarantine"
          label={t('faultyBin')}
          helper={t('faultyBinNote')}
          place={place}
          onChange={setPlace}
          tried={tried}
          error={fieldError('faultyBinId')}
        />
      )}
    </FormDialog>
  );
}

/**
 * The vendor's answer closes the claim: a credit note with its amount, or a new one in place of the
 * faulty one, by the serial number its goods receipt recorded. The amount is kept with the claim's
 * costs, which only people who see costs can read.
 */
export function AnswerDialog({ claim, returnFocusTo, onClose, onDone }: ClaimAskProps) {
  const t = useTranslations('warranty.ask');
  const settle = useCommand(settleWarrantyClaim);
  const { fieldError, formFailure } = useFieldFailure(settle.failure, [
    'creditAmount',
    'supplierSerialNo',
  ]);
  const [answer, setAnswer] = useState<'credit' | 'replacement'>();
  const [tried, setTried] = useState(false);
  const [wrong, setWrong] = useState(false);
  // What is wrong with the number of the new one is said beside its box.
  const ofSerial = settle.failure?.error.startsWith('warranty_supplier_serial_') === true;
  const errors = useTranslations('errors');
  return (
    <FormDialog
      id="claim-answer"
      title={t('answerTitle', { vendor: claim.vendor ?? '' })}
      intro={t('answerNote')}
      confirm={t('answerSubmit')}
      pending={settle.pending}
      failure={ofSerial ? undefined : formFailure}
      returnFocusTo={returnFocusTo}
      onClose={onClose}
      onSubmit={(data) => {
        setTried(true);
        if (answer === undefined || settle.pending) return;
        const base = { entityId: claim.entityId, claimId: claim.id };
        if (answer === 'credit') {
          const creditAmount = moneyFromTyped(formText(data, 'creditAmount'));
          const bad = creditAmount === undefined || Number(creditAmount) <= 0;
          setWrong(bad);
          if (bad) return;
          settle.run({ ...base, settlement: 'credit', creditAmount }, () => {
            onDone(t('settled'));
          });
          return;
        }
        const supplierSerialNo = formText(data, 'supplierSerialNo');
        setWrong(supplierSerialNo === '');
        if (supplierSerialNo === '') return;
        settle.run({ ...base, settlement: 'replacement', supplierSerialNo }, () => {
          onDone(t('settled'));
        });
      }}
    >
      <RadioField
        legend={t('answer')}
        name="answer"
        value={answer}
        onValueChange={(next) => {
          setAnswer(next);
          setWrong(false);
        }}
        options={[
          { value: 'credit', label: t('credit') },
          { value: 'replacement', label: t('newOne'), detail: t('newOneNote') },
        ]}
        error={tried && answer === undefined ? t('answerMissing') : undefined}
      />
      {answer === 'credit' ? (
        <Field
          id="claim-credit"
          label={t('amount')}
          helper={t('amountNote')}
          error={wrong ? t('amountWrong') : fieldError('creditAmount')}
        >
          <Input name="creditAmount" inputMode="decimal" autoComplete="off" maxLength={16} />
        </Field>
      ) : null}
      {answer === 'replacement' ? (
        <Field
          id="claim-came-serial"
          label={t('cameSerial')}
          helper={t('newSerialNote')}
          error={
            wrong ? (
              t('serialMissing')
            ) : ofSerial && settle.failure !== undefined ? (
              <span key={settle.failure.attempt} role="alert">
                {errors(settle.failure.error as 'warranty_supplier_serial_unknown')}
              </span>
            ) : (
              fieldError('supplierSerialNo')
            )
          }
        >
          <Input name="supplierSerialNo" autoComplete="off" spellCheck={false} maxLength={100} />
        </Field>
      ) : null}
    </FormDialog>
  );
}
