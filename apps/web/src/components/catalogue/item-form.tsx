'use client';

import type {
  ItemAsRead,
  ItemCategory,
  ItemDetailDto,
  ItemUnit,
  SpecField,
} from '@shakti/contracts';
import { Button, Field, Input, Select, toast } from '@shakti/ui';
import { ChangedFacts } from '@shakti/ui/changed-facts';
import { CheckField } from '@shakti/ui/checkbox';
import { Fold } from '@shakti/ui/fold';
import { useTranslations } from 'next-intl';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { useState, type ComponentProps, type SyntheticEvent } from 'react';
import { createItem, getItem, updateItem } from '../../actions/catalogue';
import { specNumber } from '../../screens/catalogue';
import {
  BARCODE_MAX_LENGTH,
  ITEM_SPEC_FIELDS,
  NON_STOCK_CATEGORIES,
  SERIAL_PATTERN_MAX,
  WARRANTY_MONTHS_MAX,
} from '../../screens/catalogue-values';
import { ITEM_CATEGORIES, ITEM_UNITS } from '../../screens/contract-values';
import { kindHref, recordHref, type ItemsBase } from '../../screens/prices';
import { sameRecord, useSetsWhatStands } from '../sales-lists/after-lost';
import { FailureMessage, useFieldFailure } from '../screens/failure';
import { formText } from '../screens/form-data';
import { mayBeSaved } from '../screens/settle';
import { useCommand } from '../screens/use-command';
import { useAsRead, type FactWords } from '../screens/use-as-read';
import { useLeaveGuard } from '../screens/use-leave-guard';
import { FormPage } from '../shell/form-page';
import { useFormChanges } from './use-form-changes';
import { Part } from './form-part';
import { useCatalogueText } from './use-spec-text';

const FIELDS = [
  'sku',
  'name',
  'category',
  'hsn',
  'unit',
  'almmRef',
  'warrantyMonths',
  'supplierWarrantyMonths',
  'barcode',
  'purchaseUnit',
  'purchaseUnitFactor',
  'serialPattern',
  'isStocked',
] as const;

/** Whole months from 0 to 360 typed into a warranty field; null when blank; undefined when wrong. */
function typedMonths(typed: string): number | null | undefined {
  const plain = typed.trim();
  if (plain === '') return null;
  if (!/^\d{1,3}$/.test(plain)) return undefined;
  const months = Number(plain);
  return months <= WARRANTY_MONTHS_MAX ? months : undefined;
}

/** A purchase unit's factor typed with up to three decimals, at least 1; undefined when wrong. */
function typedFactor(typed: string): string | undefined {
  const plain = typed.trim().replaceAll(',', '');
  return /^\d{1,9}(\.\d{1,3})?$/.test(plain) && Number(plain) >= 1 ? plain : undefined;
}

/** The fields of an item that its form saves, as the item holds them. */
function itemAsRead(item: ItemDetailDto | undefined): ItemAsRead {
  return {
    sku: item?.sku ?? '',
    name: item?.name ?? '',
    category: item?.category ?? 'pump',
    hsn: item?.hsn ?? '',
    unit: item?.unit ?? 'nos',
    isSerialTracked: item?.isSerialTracked ?? false,
    isDcr: item?.isDcr ?? false,
    almmRef: item?.almmRef ?? null,
    specs: { ...item?.specs },
    warrantyMonths: item?.warrantyMonths ?? null,
    supplierWarrantyMonths: item?.supplierWarrantyMonths ?? null,
    barcode: item?.barcode ?? null,
    purchaseUnit: item?.purchaseUnit ?? null,
    purchaseUnitFactor: item?.purchaseUnitFactor ?? null,
    serialPattern: item?.serialPattern ?? null,
    isStocked: item?.isStocked ?? true,
  };
}

/** How the form names each field of an item, and says its value. */
function useItemFacts(): { [K in keyof ItemAsRead]-?: FactWords<ItemAsRead[K]> } {
  const t = useTranslations('catalogue.itemForm');
  const common = useTranslations('common');
  const text = useCatalogueText();
  const yes = (is: boolean) => common(is ? 'yes' : 'no');
  const asIs = (value: string | null) => value;
  const months = (value: number | null) => value;
  return {
    sku: { label: t('sku'), show: asIs },
    name: { label: t('name'), show: asIs },
    category: { label: t('category'), show: text.category },
    hsn: { label: t('hsn'), show: asIs },
    unit: { label: t('unit'), show: text.unit },
    isSerialTracked: { label: t('serial'), show: yes },
    isDcr: { label: t('dcr'), show: yes },
    almmRef: { label: t('almm'), show: asIs },
    specs: {
      label: t('parts.numbers'),
      show: (specs) =>
        Object.entries(specs)
          .map(([key, value]) =>
            t('specLine', {
              name: text.specLabel(key),
              value: text.specValue(key, typeof value === 'number' ? value : String(value)),
            }),
          )
          .join('; '),
    },
    warrantyMonths: { label: t('warrantyMonths'), show: months },
    supplierWarrantyMonths: { label: t('supplierWarrantyMonths'), show: months },
    barcode: { label: t('barcode'), show: asIs },
    purchaseUnit: {
      label: t('purchaseUnit'),
      show: (unit) => (unit === null ? t('purchaseUnitSame') : text.unit(unit)),
    },
    purchaseUnitFactor: { label: t('purchaseUnitFactor'), show: asIs },
    serialPattern: { label: t('serialPattern'), show: asIs },
    isStocked: { label: t('isStocked'), show: yes },
  };
}

/** A choice that shows what stands until a person chooses. */
function FollowingSelect({ stands, ...props }: { stands: string } & ComponentProps<typeof Select>) {
  const [chosen, setChosen] = useState<string>();
  return (
    <Select
      {...props}
      value={chosen ?? stands}
      onChange={(e) => {
        setChosen(e.currentTarget.value);
      }}
    />
  );
}

/** The form's own id, by which Save in the header sends it. */
const FORM = 'item-form';

/**
 * The page that adds an item, or edits one: its code, name, category, HSN code and unit, the specifications of
 * its category, and its stock and warranty terms (C5): the warranties, the supplier's barcode, the
 * unit it is bought in, the shape of its serial numbers, and whether an Other item is kept in
 * stock. A solar module also records its DCR mark and ALMM listing.
 */
export function ItemForm({ item, base }: { item?: ItemDetailDto; base: ItemsBase }) {
  const t = useTranslations('catalogue.itemForm');
  const words = useTranslations('catalogue');
  const common = useTranslations('common');
  const router = useRouter();
  const text = useCatalogueText();
  const create = useCommand(createItem);
  const update = useSetsWhatStands(updateItem);
  const { pending, failure } = item === undefined ? create : update;
  // What stood as the form was opened, or as a refused save was told since. A box nobody typed in
  // follows it, so that saving again puts back nothing of what a colleague changed.
  const [opened] = useState(() => itemAsRead(item));
  const { seen, changed } = useAsRead<ItemAsRead>(opened, update.failure);
  const stands = item === undefined ? undefined : seen;
  const told = changed(useItemFacts());
  const { form, changes, onInput, toFirstWrong } = useFormChanges(JSON.stringify(stands));
  // After a lost answer the old details typed back are a change too.
  const guard = useLeaveGuard(changes > 0 || (failure !== undefined && mayBeSaved(failure)));
  const { fieldError, formFailure } = useFieldFailure(failure, FIELDS);
  const [chosenCategory, setCategory] = useState<ItemCategory>();
  const category = chosenCategory ?? stands?.category ?? 'pump';
  const [specProblems, setSpecProblems] = useState<Record<string, string>>({});
  const [stockProblems, setStockProblems] = useState<Record<string, string>>({});
  const [chosenUnit, setUnit] = useState<ItemUnit>();
  const unit = chosenUnit ?? stands?.unit ?? 'nos';
  const [chosenSerial, setSerialTracked] = useState<boolean>();
  const serialTracked = chosenSerial ?? stands?.isSerialTracked ?? false;
  const [chosenPurchaseUnit, setPurchaseUnit] = useState<ItemUnit | ''>();
  const purchaseUnit = chosenPurchaseUnit ?? stands?.purchaseUnit ?? '';
  const mayBeService = (NON_STOCK_CATEGORIES as readonly ItemCategory[]).includes(category);
  const needsFactor = purchaseUnit !== '' && purchaseUnit !== unit;

  const fields = ITEM_SPEC_FIELDS[category];

  function readSpecs(data: FormData): Record<string, number | string> | undefined {
    const specs: Record<string, number | string> = {};
    const problems: Record<string, string> = {};
    for (const f of fields) {
      const typed = formText(data, `spec-${f.key}`);
      // An optional specification left blank is simply not recorded.
      if (f.optional === true && typed.trim() === '') continue;
      const problem = specProblem(f, typed, specs);
      if (problem !== undefined) problems[f.key] = problem;
    }
    setSpecProblems(problems);
    return Object.keys(problems).length === 0 ? specs : undefined;
  }

  function specProblem(
    f: SpecField,
    typed: string,
    specs: Record<string, number | string>,
  ): string | undefined {
    if (f.kind === 'number') {
      const value = specNumber(typed, f);
      if (value === undefined) {
        return t('numberWrong', { min: f.min, max: f.max, decimals: f.decimals });
      }
      specs[f.key] = value;
      return undefined;
    }
    if (f.kind === 'choice') {
      if (!f.options.includes(typed)) return t('choiceWrong');
      specs[f.key] = typed;
      return undefined;
    }
    const trimmed = typed.trim();
    if (trimmed.length === 0 || trimmed.length > f.maxLength) {
      return t('textWrong', { max: f.maxLength });
    }
    specs[f.key] = trimmed;
    return undefined;
  }

  /** The stock and warranty terms as the commands take them, or undefined after showing why not. */
  function readStock(data: FormData) {
    const problems: Record<string, string> = {};
    const warrantyMonths = typedMonths(formText(data, 'warrantyMonths'));
    const supplierWarrantyMonths = typedMonths(formText(data, 'supplierWarrantyMonths'));
    if (warrantyMonths === undefined) {
      problems.warrantyMonths = t('monthsWrong', { max: WARRANTY_MONTHS_MAX });
    }
    if (supplierWarrantyMonths === undefined) {
      problems.supplierWarrantyMonths = t('monthsWrong', { max: WARRANTY_MONTHS_MAX });
    }
    const factorTyped = formText(data, 'purchaseUnitFactor');
    const factor = needsFactor ? typedFactor(factorTyped) : undefined;
    if (needsFactor && factor === undefined) problems.purchaseUnitFactor = t('factorWrong');
    const barcode = formText(data, 'barcode').trim();
    const serialPattern = formText(data, 'serialPattern').trim();
    setStockProblems(problems);
    if (Object.keys(problems).length > 0) return undefined;
    return {
      warrantyMonths: warrantyMonths ?? null,
      supplierWarrantyMonths: supplierWarrantyMonths ?? null,
      barcode: barcode === '' ? null : barcode,
      purchaseUnit: purchaseUnit === '' ? null : purchaseUnit,
      purchaseUnitFactor: needsFactor ? (factor ?? null) : null,
      serialPattern: serialTracked && serialPattern !== '' ? serialPattern : null,
      isStocked: mayBeService && !serialTracked ? data.get('isStocked') === 'on' : true,
    };
  }

  function submit(e: SyntheticEvent<HTMLFormElement>) {
    e.preventDefault();
    if (pending) return;
    const data = new FormData(e.currentTarget);
    const specs = readSpecs(data);
    const stock = readStock(data);
    if (specs === undefined || stock === undefined) {
      toFirstWrong();
      return;
    }
    const solar = category === 'solar_module';
    const almmRef = formText(data, 'almmRef').trim();
    const input = {
      sku: formText(data, 'sku'),
      name: formText(data, 'name'),
      category,
      hsn: formText(data, 'hsn').trim(),
      unit,
      isSerialTracked: serialTracked,
      isDcr: solar && data.get('isDcr') === 'on',
      ...(solar && almmRef !== '' ? { almmRef } : {}),
      specs,
      ...stock,
    };
    const done = (saved: ItemDetailDto) => {
      toast.success(
        item === undefined ? t('created', { name: saved.name }) : t('saved', { name: saved.name }),
      );
      router.push(recordHref(base, 'items', saved.id));
    };
    if (item === undefined) create.run(input, done);
    else {
      update.run(
        { itemId: item.id, ...input, seen },
        {
          onDone: done,
          readAgain: () => {
            router.refresh();
          },
          read: () => getItem({ itemId: item.id }),
          stands: sameRecord,
        },
      );
    }
  }

  const back =
    item === undefined
      ? { href: kindHref(base, 'items'), label: words('views.items') }
      : { href: recordHref(base, 'items', item.id), label: item.name };
  const specValue = (key: string) => {
    const value = stands?.category === category ? stands.specs[key] : undefined;
    return typeof value === 'string' || typeof value === 'number' ? String(value) : '';
  };

  return (
    <FormPage
      title={item === undefined ? t('createTitle') : t('editTitle', { name: item.name })}
      description={t('intro')}
      back={back}
      changes={changes}
      cancel={
        <Button asChild variant="secondary">
          <Link href={back.href}>{common('cancel')}</Link>
        </Button>
      }
      save={
        <Button type="submit" form={FORM} pending={pending}>
          {t('submit')}
        </Button>
      }
    >
      <form
        ref={form}
        id={FORM}
        onSubmit={submit}
        onInput={onInput}
        className="flex flex-col gap-8"
        noValidate
      >
        <Part title={t('parts.what')}>
          <Field
            id="item-name"
            label={t('name')}
            helper={t('nameHelper')}
            error={fieldError('name')}
          >
            <Input
              name="name"
              required
              maxLength={120}
              autoComplete="off"
              defaultValue={stands?.name ?? ''}
            />
          </Field>
          <div className="grid gap-4 sm:grid-cols-2">
            <Field id="item-sku" label={t('sku')} helper={t('skuHelper')} error={fieldError('sku')}>
              <Input
                name="sku"
                required
                maxLength={40}
                autoComplete="off"
                autoCapitalize="characters"
                defaultValue={stands?.sku ?? ''}
              />
            </Field>
            <Field id="item-category" label={t('category')} error={fieldError('category')}>
              <Select
                name="category"
                value={category}
                onChange={(e) => {
                  setCategory(e.currentTarget.value as ItemCategory);
                  setSpecProblems({});
                }}
              >
                {ITEM_CATEGORIES.map((c) => (
                  <option key={c} value={c}>
                    {text.category(c)}
                  </option>
                ))}
              </Select>
            </Field>
          </div>
        </Part>
        <Part title={t('parts.numbers')}>
          {fields.length === 0 ? <p className="text-text-muted">{t('noSpecs')}</p> : null}
          <div className="grid gap-4 empty:hidden sm:grid-cols-2">
            {fields.map((f) => (
              <Field
                key={`${category}-${f.key}`}
                id={`item-spec-${f.key}`}
                label={text.specLabel(f.key)}
                helper={
                  f.kind === 'number' ? t('numberHelper', { min: f.min, max: f.max }) : undefined
                }
                error={specProblems[f.key]}
              >
                {f.kind === 'choice' ? (
                  <FollowingSelect name={`spec-${f.key}`} stands={specValue(f.key)}>
                    <option value="">{t('choose')}</option>
                    {f.options.map((o) => (
                      <option key={o} value={o}>
                        {text.specValue(f.key, o)}
                      </option>
                    ))}
                  </FollowingSelect>
                ) : (
                  <Input
                    name={`spec-${f.key}`}
                    inputMode={f.kind === 'number' ? 'decimal' : 'text'}
                    maxLength={f.kind === 'text' ? f.maxLength : 12}
                    autoComplete="off"
                    defaultValue={specValue(f.key)}
                    className={f.kind === 'number' ? 'tabular-nums' : undefined}
                  />
                )}
              </Field>
            ))}
          </div>
          {category === 'solar_module' ? (
            <>
              <CheckField name="isDcr" label={t('dcr')} defaultChecked={stands?.isDcr ?? false} />
              <Field
                id="item-almm"
                label={t('almm')}
                helper={t('almmHelper')}
                error={fieldError('almmRef')}
              >
                <Input
                  name="almmRef"
                  maxLength={60}
                  autoComplete="off"
                  defaultValue={stands?.almmRef ?? ''}
                />
              </Field>
            </>
          ) : null}
        </Part>
        <Part title={t('parts.tax')}>
          <div className="grid gap-4 sm:grid-cols-2">
            <Field id="item-hsn" label={t('hsn')} helper={t('hsnHelper')} error={fieldError('hsn')}>
              <Input
                name="hsn"
                required
                inputMode="numeric"
                maxLength={8}
                autoComplete="off"
                defaultValue={stands?.hsn ?? ''}
                className="tabular-nums"
              />
            </Field>
            <Field id="item-unit" label={t('unit')} error={fieldError('unit')}>
              <Select
                name="unit"
                value={unit}
                onChange={(e) => {
                  setUnit(e.currentTarget.value as ItemUnit);
                }}
              >
                {ITEM_UNITS.map((u) => (
                  <option key={u} value={u}>
                    {text.unit(u)}
                  </option>
                ))}
              </Select>
            </Field>
            <Field
              id="item-purchase-unit"
              label={t('purchaseUnit')}
              error={fieldError('purchaseUnit')}
            >
              <Select
                name="purchaseUnit"
                value={purchaseUnit}
                onChange={(e) => {
                  setPurchaseUnit(e.currentTarget.value as ItemUnit | '');
                }}
              >
                <option value="">{t('purchaseUnitSame')}</option>
                {ITEM_UNITS.map((u) => (
                  <option key={u} value={u}>
                    {text.unit(u)}
                  </option>
                ))}
              </Select>
            </Field>
            {needsFactor ? (
              <Field
                id="item-purchase-factor"
                label={t('purchaseUnitFactor')}
                helper={t('purchaseUnitFactorHelper', { stocked: text.unit(unit) })}
                error={stockProblems.purchaseUnitFactor ?? fieldError('purchaseUnitFactor')}
              >
                <Input
                  name="purchaseUnitFactor"
                  inputMode="decimal"
                  maxLength={14}
                  autoComplete="off"
                  defaultValue={stands?.purchaseUnitFactor ?? ''}
                  className="tabular-nums"
                />
              </Field>
            ) : null}
          </div>
        </Part>
        <Part title={t('parts.stock')}>
          <CheckField
            name="isSerialTracked"
            label={t('serial')}
            checked={serialTracked}
            onChange={(e) => {
              setSerialTracked(e.currentTarget.checked);
            }}
          />
          {serialTracked ? (
            <div className="flex flex-col gap-1">
              <Field
                id="item-serial-pattern"
                label={t('serialPattern')}
                helper={t('serialPatternHelper')}
                error={fieldError('serialPattern')}
              >
                <Input
                  name="serialPattern"
                  maxLength={SERIAL_PATTERN_MAX}
                  autoComplete="off"
                  spellCheck={false}
                  defaultValue={stands?.serialPattern ?? ''}
                  className="font-mono"
                />
              </Field>
              <Fold title={t('serialRules.name')}>
                <ul className="text-text-muted text-body-dense flex list-disc flex-col gap-1 pl-5">
                  {(['plain', 'times', 'most', 'not'] as const).map((rule) => (
                    <li key={rule}>{t(`serialRules.${rule}`)}</li>
                  ))}
                </ul>
              </Fold>
            </div>
          ) : null}
          {mayBeService && !serialTracked ? (
            <CheckField
              name="isStocked"
              label={t('isStocked')}
              defaultChecked={stands?.isStocked ?? true}
            />
          ) : null}
          <div className="grid gap-4 sm:grid-cols-2">
            <Field
              id="item-warranty"
              label={t('warrantyMonths')}
              helper={t('warrantyHelper')}
              error={stockProblems.warrantyMonths ?? fieldError('warrantyMonths')}
            >
              <Input
                name="warrantyMonths"
                inputMode="numeric"
                maxLength={3}
                autoComplete="off"
                defaultValue={stands?.warrantyMonths ?? ''}
                className="tabular-nums"
              />
            </Field>
            <Field
              id="item-supplier-warranty"
              label={t('supplierWarrantyMonths')}
              helper={t('supplierWarrantyHelper')}
              error={stockProblems.supplierWarrantyMonths ?? fieldError('supplierWarrantyMonths')}
            >
              <Input
                name="supplierWarrantyMonths"
                inputMode="numeric"
                maxLength={3}
                autoComplete="off"
                defaultValue={stands?.supplierWarrantyMonths ?? ''}
                className="tabular-nums"
              />
            </Field>
          </div>
          <Field
            id="item-barcode"
            label={t('barcode')}
            helper={t('barcodeHelper')}
            error={fieldError('barcode')}
          >
            <Input
              name="barcode"
              maxLength={BARCODE_MAX_LENGTH}
              autoComplete="off"
              spellCheck={false}
              defaultValue={stands?.barcode ?? ''}
            />
          </Field>
        </Part>
        {told === undefined ? <FailureMessage failure={formFailure} /> : <ChangedFacts {...told} />}
      </form>
      {guard.question}
    </FormPage>
  );
}
