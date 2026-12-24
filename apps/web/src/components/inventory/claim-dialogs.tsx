'use client';

import type { HubDto } from '@shakti/contracts';
import { Field, Input, Select } from '@shakti/ui';
import { RadioField } from '@shakti/ui/radio-field';
import { useTranslations } from 'next-intl';
import { useState } from 'react';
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
import type { ClaimAskProps } from './claim-tasks';
import { useProductOptions } from './product-options';

/** The bins in use of godowns and factories, of one kind, each with its hub's name. */
function binsOf(hubs: readonly HubDto[], kind: 'storage' | 'quarantine') {
  return hubs
    .filter((hub) => hub.kind !== 'transit' && hub.archivedAt === null)
    .flatMap((hub) =>
      hub.bins
        .filter((bin) => bin.kind === kind && bin.archivedAt === null)
        .map((bin) => ({ id: bin.id, code: bin.code, hub: hub.name })),
    );
}

function BinSelect({
  id,
  name,
  label,
  helper,
  bins,
  error,
}: {
  id: string;
  name: string;
  label: string;
  helper?: string;
  bins: readonly { id: string; code: string; hub: string }[];
  error: React.ReactNode;
}) {
  const t = useTranslations('warranty.ask');
  return (
    <Field id={id} label={label} helper={helper} error={error}>
      <Select name={name}>
        {bins.map((bin) => (
          <option key={bin.id} value={bin.id}>
            {t('binOf', { bin: bin.code, hub: bin.hub })}
          </option>
        ))}
      </Select>
    </Field>
  );
}

/** Which of the customer's products has the fault; the claim goes on only while its warranty runs. */
export function FindDialog({ claim, returnFocusTo, onClose, onDone }: ClaimAskProps) {
  const t = useTranslations('warranty.ask');
  const find = useCommand(identifyWarrantySerial);
  const options = useProductOptions(claim.products);
  const [serialId, setSerialId] = useState<string>();
  const [tried, setTried] = useState(false);
  const none = options.every((option) => option.disabled === true);
  return (
    <FormDialog
      id="claim-find"
      title={t('findTitle')}
      intro={t(options.length === 0 ? 'findNone' : 'findNote', { customer: claim.customer })}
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
      {options.length === 0 ? null : (
        <RadioField
          legend={t('product')}
          name="serialId"
          value={serialId}
          onValueChange={setSerialId}
          options={options}
          error={tried && serialId === undefined ? t('productMissing') : undefined}
        />
      )}
      {none && options.length > 0 ? <p className="text-text-muted">{t('allOver')}</p> : null}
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
  const quarantine = binsOf(claim.hubs, 'quarantine');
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
        if (replacementSerialNo === '' || faulty === undefined || replace.pending) return;
        replace.run(
          {
            entityId: claim.entityId,
            claimId: claim.id,
            fromBinId: formText(data, 'fromBinId'),
            replacementSerialNo,
            // Never dropped when chosen: an empty bin is refused, not taken as "not back".
            ...(faulty === 'back' ? { faultyBinId: formText(data, 'faultyBinId') } : {}),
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
      <BinSelect
        id="claim-from-bin"
        name="fromBinId"
        label={t('fromBin')}
        bins={binsOf(claim.hubs, 'storage')}
        error={fieldError('fromBinId')}
      />
      <RadioField
        legend={t('faultyWhere')}
        name="faulty"
        value={faulty}
        onValueChange={setFaulty}
        options={[
          {
            value: 'back',
            label: t('faultyBack'),
            detail: quarantine.length === 0 ? t('noQuarantineBin') : t('faultyBackNote'),
            disabled: quarantine.length === 0,
          },
          { value: 'customer', label: t('faultyWithCustomer'), detail: t('faultyLaterNote') },
        ]}
        error={tried && faulty === undefined ? t('faultyMissing') : undefined}
      />
      {faulty === 'back' ? (
        <BinSelect
          id="claim-faulty-bin"
          name="faultyBinId"
          label={t('faultyBin')}
          bins={quarantine}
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
        setMissing({ vendor: vendorId === '', number: supplierRmaRef === '' });
        if (vendorId === '' || supplierRmaRef === '' || send.pending) return;
        send.run(
          {
            entityId: claim.entityId,
            claimId: claim.id,
            vendorId,
            supplierRmaRef,
            ...(claim.faultyBack ? {} : { faultyBinId: formText(data, 'faultyBinId') }),
          },
          () => {
            onDone(t('sent'));
          },
        );
      }}
    >
      <Field
        id="claim-vendor"
        label={t('vendor')}
        error={
          missing.vendor && vendorId === '' ? t('vendorMissing') : fieldError('vendorId')
        }
      >
        <Select
          name="vendorId"
          value={vendorId}
          onChange={(event) => {
            setVendorId(event.target.value);
          }}
        >
          <option value="">{t('chooseVendor')}</option>
          {claim.vendors.map((vendor) => (
            <option key={vendor.id} value={vendor.id}>
              {vendor.name}
            </option>
          ))}
        </Select>
      </Field>
      <Field
        id="claim-their-number"
        label={t('theirNumber')}
        helper={t('theirNumberNote')}
        error={missing.number ? t('theirNumberMissing') : fieldError('supplierRmaRef')}
      >
        <Input name="supplierRmaRef" autoComplete="off" maxLength={100} />
      </Field>
      {claim.faultyBack ? null : (
        <BinSelect
          id="claim-send-bin"
          name="faultyBinId"
          label={t('faultyBin')}
          helper={t('faultyBinNote')}
          bins={binsOf(claim.hubs, 'quarantine')}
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
