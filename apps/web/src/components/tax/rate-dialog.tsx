'use client';

import type { ItemDto } from '@shakti/contracts';
import { DateInput, Field, Input, toast, type ReturnFocusTo } from '@shakti/ui';
import { RadioField } from '@shakti/ui/radio-field';
import { useTranslations } from 'next-intl';
import { useState } from 'react';
import { setTaxRate } from '../../actions/tax';
import { percentFromTyped } from '../../screens/catalogue';
import { ItemPicker } from '../catalogue/item-picker';
import { FormDialog } from '../companies/form-dialog';
import { useFieldFailure } from '../screens/failure';
import { formText } from '../screens/form-data';
import { useCommand } from '../screens/use-command';
import { useStartQuestion } from './use-start-question';

const FIELDS = ['hsn', 'itemId', 'ratePct', 'effectiveFrom', 'lastDay', 'sourceRef'] as const;

type Problem = 'hsn' | 'item' | 'rate' | 'from' | 'to' | 'order';

/** Adds a GST rate for an HSN code or one item, from a date (`tax.rate.set`). */
export function RateDialog({
  today,
  returnFocusTo,
  onClose,
  onSaved,
}: {
  /** The day in India, as `YYYY-MM-DD`. */
  today: string;
  returnFocusTo: ReturnFocusTo;
  onClose: () => void;
  onSaved: () => void;
}) {
  const t = useTranslations('taxSettings.rateDialog');
  const { run, pending, failure } = useCommand(setTaxRate);
  const { ask, question } = useStartQuestion(today, 'rate-from', run);
  const { fieldError, formFailure } = useFieldFailure(failure, FIELDS);
  const [target, setTarget] = useState<'hsn' | 'item'>('hsn');
  const [item, setItem] = useState<ItemDto | undefined>();
  const [problems, setProblems] = useState<ReadonlySet<Problem>>(new Set());
  // What is typed in the end date, so a date typed wrong is told from one left empty.
  const [toText, setToText] = useState('');

  function submit(data: FormData) {
    const hsn = formText(data, 'hsn').trim();
    const ratePct = percentFromTyped(formText(data, 'ratePct'));
    const effectiveFrom = formText(data, 'effectiveFrom');
    const lastDay = formText(data, 'lastDay');
    const sourceRef = formText(data, 'sourceRef').trim();
    const found = new Set<Problem>();
    if (target === 'hsn' && !/^(\d{4}|\d{6}|\d{8})$/.test(hsn)) found.add('hsn');
    if (target === 'item' && item === undefined) found.add('item');
    if (ratePct === undefined) found.add('rate');
    if (effectiveFrom === '') found.add('from');
    if (toText.trim() !== '' && lastDay === '') found.add('to');
    if (effectiveFrom !== '' && lastDay !== '' && lastDay < effectiveFrom) found.add('order');
    setProblems(found);
    if (found.size > 0 || ratePct === undefined) return;
    ask(
      {
        ...(target === 'hsn' ? { hsn } : { itemId: item?.id }),
        ratePct,
        effectiveFrom,
        ...(lastDay === '' ? {} : { lastDay }),
        ...(sourceRef === '' ? {} : { sourceRef }),
      },
      () => {
        toast.success(t('done'));
        onSaved();
      },
    );
  }

  return (
    <FormDialog
      title={t('title')}
      intro={t('intro')}
      submitLabel={t('submit')}
      pending={pending}
      failure={formFailure}
      returnFocusTo={returnFocusTo}
      onSubmit={submit}
      onClose={onClose}
      asks={question}
      changed={item !== undefined}
    >
      <RadioField
        legend={t('target')}
        name="target"
        value={target}
        onValueChange={setTarget}
        options={[
          { value: 'hsn', label: t('byHsn') },
          { value: 'item', label: t('byItem') },
        ]}
      />
      {target === 'hsn' ? (
        <Field
          id="rate-hsn"
          label={t('hsn')}
          helper={t('hsnHelper')}
          error={problems.has('hsn') ? t('hsnWrong') : fieldError('hsn')}
        >
          <Input
            name="hsn"
            inputMode="numeric"
            maxLength={8}
            autoComplete="off"
            className="tabular-nums"
          />
        </Field>
      ) : (
        <div className="flex flex-col gap-2">
          {item === undefined ? null : (
            <p className="font-medium">{t('chosen', { name: `${item.name} (${item.sku})` })}</p>
          )}
          <ItemPicker
            id="rate-item"
            label={t('find')}
            helper={t('findHelper')}
            noneFound={t('noneFound')}
            chooseLabel={t('choose')}
            chooseFor={(i) => t('chooseItem', { name: i.name })}
            onChoose={(chosen) => {
              setItem(chosen);
            }}
          />
          {problems.has('item') ? (
            <p role="alert" className="text-danger">
              {t('itemMissing')}
            </p>
          ) : null}
        </div>
      )}
      <Field
        id="rate-pct"
        label={t('rate')}
        helper={t('rateHelper')}
        error={problems.has('rate') ? t('rateWrong') : fieldError('ratePct')}
      >
        <Input
          name="ratePct"
          inputMode="decimal"
          maxLength={6}
          autoComplete="off"
          className="tabular-nums"
        />
      </Field>
      <div className="grid gap-4 sm:grid-cols-2">
        <Field
          id="rate-from"
          label={t('from')}
          error={problems.has('from') ? t('dateWrong') : fieldError('effectiveFrom')}
        >
          <DateInput name="effectiveFrom" />
        </Field>
        <Field
          id="rate-to"
          label={t('to')}
          helper={t('toHelper')}
          error={
            problems.has('to')
              ? t('dateWrong')
              : problems.has('order')
                ? t('lastDayTooSoon')
                : fieldError('lastDay')
          }
        >
          <DateInput
            name="lastDay"
            onValueChange={(_iso, text) => {
              setToText(text);
            }}
          />
        </Field>
      </div>
      <Field
        id="rate-source"
        label={t('source')}
        helper={t('sourceHelper')}
        error={fieldError('sourceRef')}
      >
        <Input name="sourceRef" maxLength={120} autoComplete="off" />
      </Field>
    </FormDialog>
  );
}
