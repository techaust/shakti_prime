'use client';

import type {
  ItemVendorDto,
  PurchaseOrderRefDto,
  VendorDto,
  VendorQuoteDto,
  VendorSheetDto,
  VendorSheetWithQuotesDto,
} from '@shakti/contracts';
import { Button, DateInput, Field, Input, Select, Textarea, toast } from '@shakti/ui';
import { Question } from '@shakti/ui/question';
import { RadioField } from '@shakti/ui/radio-field';
import { useTranslations } from 'next-intl';
import dynamic from 'next/dynamic';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import {
  useEffect,
  useRef,
  useState,
  type ReactNode,
  type SyntheticEvent,
  type ComponentProps,
} from 'react';
import { getVendor } from '../../actions/procurement';
import { createPurchaseOrder, updatePurchaseOrder } from '../../actions/purchase-orders';
import {
  changedLines,
  lineBox,
  lineProblems,
  linesToSend,
  quoteFor,
  type DraftLine,
} from '../../screens/order-draft';
import { vendorHref } from '../../screens/procurement';
import { purchaseHref } from '../../screens/purchase-orders';
import { FailureMessage, useFieldFailure } from '../screens/failure';
import { useCommand, useQuery } from '../screens/use-command';
import { useLeaveGuard } from '../screens/use-leave-guard';
import { FormPage } from '../shell/form-page';

/** A company the person may write the order for, and whether they enter supplier rates in it. */
export interface OrderCompany {
  id: number;
  name: string;
  canRate: boolean;
}

/** The vendor's page as the form reads it: its items and, for a reader of rates, its quotes. */
export type VendorSheet = VendorSheetDto | VendorSheetWithQuotesDto;

/** The draft being changed. */
export interface SavedDraft {
  id: string;
  hubId: string;
  expectedAt: string | null;
  notes: string | null;
  lines: DraftLine[];
}

const FORM = 'purchase-order-form';
const quotesOf = (sheet: VendorSheet | undefined): readonly VendorQuoteDto[] =>
  sheet !== undefined && 'quotes' in sheet ? sheet.quotes : [];
const lineOf = (item: ItemVendorDto): DraftLine => ({
  itemId: item.itemId,
  name: item.itemName,
  sku: item.sku,
  unit: item.unit,
  qty: '',
});

// The lines and the two searches come when they are needed: the lines once there is one, the search
// for a vendor on a new order, the search for an item once its vendor is known.
const VendorPicker = dynamic(() => import('./order-pickers').then((m) => m.VendorPicker));
const ItemPicker = dynamic(() => import('./order-pickers').then((m) => m.ItemPicker));
const OrderLines = dynamic(() => import('./order-lines').then((m) => m.OrderLines));

/**
 * Drafts a purchase order, or changes a draft (docs/03-roadmap-appendix/phase3.md §7.2): the vendor
 * by search, the hub the goods go to, the day they are expected, and the items the vendor supplies
 * with their quantities in the unit they are bought in. A person who reads supplier rates finds the
 * vendor's quote in the rate's box and may type over it; anyone else sees no box and no word of it.
 * The amounts and the tax are worked out on the server when the draft is saved, never here.
 *
 * Nothing is chosen for the person: with several companies or several hubs, each starts empty. What
 * is wrong is said under its own box. Another vendor takes the items with it, so that asks first, as
 * does leaving what is not saved.
 */
export function OrderForm({
  title,
  description,
  back,
  entityId,
  companies,
  sheet: startSheet,
  itemId: wanted,
  hubs,
  canRate: canRateHere,
  draft,
}: {
  title: string;
  description?: string | undefined;
  back: NonNullable<ComponentProps<typeof FormPage>['back']>;
  /** The order's company; none while the person has still to choose it. */
  entityId?: number | undefined;
  /** The companies to choose from, when the top bar shows more than one; none on a draft. */
  companies?: readonly OrderCompany[] | undefined;
  /** The vendor the form starts with. */
  sheet?: VendorSheet | undefined;
  /** An item the person came to order, added once a vendor that supplies it is chosen. */
  itemId?: string | undefined;
  hubs: readonly { id: string; name: string }[];
  /** Whether the person enters supplier rates in `entityId`; `companies` says it for each. */
  canRate: boolean;
  draft?: SavedDraft | undefined;
}) {
  const t = useTranslations('procurement.orderForm');
  const common = useTranslations('common');
  const router = useRouter();
  const create = useCommand(createPurchaseOrder);
  const update = useCommand(updatePurchaseOrder);
  const command = draft === undefined ? create : update;
  const reading = useQuery<VendorSheet>();

  const wantedLine = (from: VendorSheet | undefined): DraftLine[] => {
    const item = from?.items.find((i) => i.itemId === wanted);
    return item === undefined ? [] : [lineOf(item)];
  };
  const [companyId, setCompanyId] = useState(entityId);
  const [vendor, setVendor] = useState<Pick<VendorDto, 'id' | 'name'> | undefined>(
    startSheet?.vendor,
  );
  const [sheet, setSheet] = useState(startSheet);
  // The one hub there is, or the draft's own while it is still in use; else the person chooses.
  const onlyHub = hubs.length === 1 && draft === undefined ? hubs[0]?.id : undefined;
  const startHub = hubs.find((h) => h.id === draft?.hubId)?.id ?? onlyHub ?? '';
  const [hubId, setHubId] = useState(startHub);
  const [expected, setExpected] = useState({ iso: draft?.expectedAt ?? undefined, text: '' });
  const [notes, setNotes] = useState(draft?.notes ?? '');
  const [startLines] = useState(() => draft?.lines ?? wantedLine(startSheet));
  const [lines, setLines] = useState(startLines);
  // What is wrong is said once Save was pressed, and goes from a box as soon as it is put right.
  const [checked, setChecked] = useState(false);
  const [saved, setSaved] = useState(false);
  const [askVendor, setAskVendor] = useState(false);
  const changeButton = useRef<HTMLButtonElement>(null);
  // What takes the keyboard's place once it is drawn, as a line that was added does.
  const next = useRef<string | undefined>(undefined);
  const takeFocus = () => {
    const place = next.current === undefined ? null : document.getElementById(next.current);
    // A part whose code is still on its way asks again once it stands (`onShown`).
    if (place === null) return;
    place.focus();
    next.current = undefined;
  };
  useEffect(takeFocus);

  const canRate = companies?.find((c) => c.id === companyId)?.canRate ?? canRateHere;
  const quoteOf = (itemId: string) => quoteFor(quotesOf(sheet), itemId, companyId);
  const items = sheet?.items ?? [];
  const addable = items.filter((i) => !lines.some((l) => l.itemId === i.itemId));
  const changes =
    Number(companyId !== entityId) +
    Number(vendor?.id !== startSheet?.vendor.id) +
    Number(hubId !== startHub) +
    Number(
      expected.iso !== (draft?.expectedAt ?? undefined) ||
        (expected.text !== '' && expected.iso === undefined),
    ) +
    Number(notes !== (draft?.notes ?? '')) +
    changedLines(startLines, lines);
  const guard = useLeaveGuard(changes > 0 && !saved);
  const { fieldError, formFailure } = useFieldFailure(command.failure, [
    'vendorId',
    'deliverToWarehouseId',
    'expectedAt',
    'notes',
  ]);

  /** What is missing or wrong, by the box it is wrong in, in the order of the page. */
  const problems: { box: string; says: ReactNode }[] = [
    ...(companies !== undefined && companyId === undefined
      ? [{ box: 'order-company', says: t('companyMissing') }]
      : []),
    ...(vendor === undefined ? [{ box: 'order-vendor', says: t('vendorMissing') }] : []),
    ...(hubId === '' ? [{ box: 'order-hub', says: t('hubMissing') }] : []),
    ...(expected.text !== '' && expected.iso === undefined
      ? [{ box: 'order-expected', says: t('expectedWrong') }]
      : []),
    ...lines.flatMap((line) => {
      const wrong = lineProblems(line, canRate);
      return [
        ...(wrong.qty === undefined
          ? []
          : [{ box: lineBox('qty', line.itemId), says: t(wrong.qty) }]),
        ...(wrong.rate === undefined
          ? []
          : [{ box: lineBox('rate', line.itemId), says: t(wrong.rate) }]),
      ];
    }),
    ...(vendor !== undefined && lines.length === 0
      ? [{ box: 'order-add-item', says: t('linesMissing') }]
      : []),
  ];
  const wrongIn = (box: string) =>
    checked ? problems.find((problem) => problem.box === box)?.says : undefined;

  const readVendor = (chosen: { id: string; name: string }) => {
    reading.load(
      () => getVendor({ vendorId: chosen.id }),
      (answer) => {
        setSheet(answer);
        setLines((now) => (now.length === 0 ? wantedLine(answer) : now));
      },
    );
  };
  const chooseVendor = (chosen: { id: string; name: string }) => {
    setVendor(chosen);
    next.current = 'order-change-vendor';
    readVendor(chosen);
  };
  /** Each vendor supplies its own items, so the lines go with the vendor. */
  const dropVendor = () => {
    setAskVendor(false);
    setVendor(undefined);
    setSheet(undefined);
    setLines([]);
    next.current = 'order-vendor';
  };
  const setLine = (itemId: string, change: Partial<DraftLine>) => {
    setLines((now) => now.map((l) => (l.itemId === itemId ? { ...l, ...change } : l)));
  };
  /** Takes a line off, the keyboard going to the next line's Remove, or to adding another item. */
  const removeLine = (itemId: string) => {
    const at = lines.findIndex((l) => l.itemId === itemId);
    const near = lines[at + 1] ?? lines[at - 1];
    next.current = near === undefined ? 'order-add-item' : `line-remove-${near.itemId}`;
    setLines(lines.filter((l) => l.itemId !== itemId));
  };

  const save = (event: SyntheticEvent) => {
    event.preventDefault();
    if (command.pending || saved) return;
    const [first] = problems;
    if (first !== undefined) {
      setChecked(true);
      const box = document.getElementById(first.box);
      (box?.matches('input, select, textarea') === false
        ? box.querySelector<HTMLElement>('input')
        : box
      )?.focus();
      return;
    }
    const order = {
      deliverToWarehouseId: hubId,
      expectedAt: expected.iso ?? null,
      notes: notes.trim() === '' ? null : notes.trim(),
      lines: linesToSend(lines, quoteOf, canRate),
    };
    const done = (ref: PurchaseOrderRefDto) => {
      setSaved(true);
      toast.success(t(draft === undefined ? 'created' : 'saved', { number: ref.poNo }));
      router.push(purchaseHref(ref.id));
    };
    if (draft === undefined) {
      create.run({ entityId: companyId, vendorId: vendor?.id, ...order }, done);
    } else {
      update.run({ purchaseOrderId: draft.id, ...order }, done);
    }
  };

  return (
    <FormPage
      title={title}
      description={description}
      back={back}
      changes={saved ? 0 : changes}
      save={
        <Button type="submit" form={FORM} pending={command.pending}>
          {t(draft === undefined ? 'createSubmit' : 'saveSubmit')}
        </Button>
      }
      cancel={
        <Button asChild variant="secondary">
          <Link href={back.href}>{common('notNow')}</Link>
        </Button>
      }
    >
      <form id={FORM} onSubmit={save} className="flex flex-col gap-5" noValidate>
        {companies === undefined ? null : (
          <div id="order-company">
            <RadioField
              legend={t('company')}
              name="entityId"
              look="chips"
              value={companyId === undefined ? undefined : String(companyId)}
              onValueChange={(value) => {
                setCompanyId(Number(value));
              }}
              options={companies.map((c) => ({ value: String(c.id), label: c.name }))}
              error={wrongIn('order-company')}
            />
          </div>
        )}
        {draft !== undefined ? null : vendor === undefined ? (
          <VendorPicker
            error={wrongIn('order-vendor')}
            onChoose={chooseVendor}
            onShown={takeFocus}
          />
        ) : (
          <Field
            id="order-vendor"
            label={t('vendor')}
            error={fieldError('vendorId')}
            actions={
              <Button
                ref={changeButton}
                id="order-change-vendor"
                variant="secondary"
                aria-label={t('vendorConfirm')}
                onClick={() => {
                  if (lines.length === 0) dropVendor();
                  else setAskVendor(true);
                }}
              >
                {t('change')}
              </Button>
            }
          >
            <Input readOnly value={vendor.name} />
          </Field>
        )}
        <div className="grid gap-5 sm:grid-cols-2">
          <Field
            id="order-hub"
            label={t('hub')}
            error={wrongIn('order-hub') ?? fieldError('deliverToWarehouseId')}
          >
            <Select
              name="hubId"
              value={hubId}
              onChange={(event) => {
                setHubId(event.target.value);
              }}
            >
              {onlyHub === undefined ? <option value="">{t('chooseHub')}</option> : null}
              {hubs.map((h) => (
                <option key={h.id} value={h.id}>
                  {h.name}
                </option>
              ))}
            </Select>
          </Field>
          <Field
            id="order-expected"
            label={t('expected')}
            helper={t('expectedHelper')}
            error={wrongIn('order-expected') ?? fieldError('expectedAt')}
          >
            <DateInput
              {...(draft?.expectedAt ? { defaultValue: draft.expectedAt } : {})}
              onValueChange={(iso, text) => {
                setExpected({ iso, text });
              }}
            />
          </Field>
        </div>

        <section aria-labelledby="order-lines" className="flex flex-col gap-3">
          <h2 id="order-lines" className="text-h3">
            {t('lines')}
          </h2>
          {lines.length === 0 ? null : (
            <OrderLines
              lines={lines}
              canRate={canRate}
              quoteOf={quoteOf}
              quotesRead={sheet !== undefined}
              wrongIn={wrongIn}
              onChange={setLine}
              onRemove={removeLine}
              onShown={takeFocus}
            />
          )}
          {reading.failure !== undefined && vendor !== undefined && sheet === undefined ? (
            <div className="flex flex-col items-start gap-3">
              <FailureMessage failure={reading.failure} />
              <Button
                variant="secondary"
                onClick={() => {
                  readVendor(vendor);
                }}
              >
                {t('tryAgain')}
              </Button>
            </div>
          ) : vendor === undefined ? (
            <p className="text-text-muted">{t('vendorFirst')}</p>
          ) : sheet === undefined ? (
            <p role="status" className="text-text-muted">
              {t('readingItems')}
            </p>
          ) : items.length === 0 && lines.length === 0 ? (
            <p className="text-text-muted">
              {t.rich('noItems', {
                link: (words) => (
                  <Link href={vendorHref(vendor.id)} className="text-accent-text underline">
                    {words}
                  </Link>
                ),
              })}
            </p>
          ) : addable.length === 0 ? (
            <p className="text-text-muted">{t('allAdded')}</p>
          ) : (
            <ItemPicker
              items={addable}
              error={wrongIn('order-add-item')}
              onChoose={(item) => {
                setLines((now) => [...now, lineOf(item)]);
                next.current = lineBox('qty', item.itemId);
              }}
              onShown={takeFocus}
            />
          )}
          {canRate && lines.length > 0 ? <p className="text-text-muted">{t('sumsLater')}</p> : null}
        </section>

        <Field
          id="order-notes"
          label={t('notes')}
          helper={t('notesHelper')}
          error={fieldError('notes')}
        >
          <Textarea
            maxLength={1000}
            rows={3}
            value={notes}
            onChange={(event) => {
              setNotes(event.target.value);
            }}
          />
        </Field>
        <FailureMessage failure={formFailure} />
      </form>
      {guard.question}
      <Question
        open={askVendor}
        onOpenChange={setAskVendor}
        title={t('vendorTitle')}
        detail={t('vendorIntro', { count: lines.length })}
        confirmLabel={t('vendorConfirm')}
        keepLabel={t('vendorKeep')}
        failed={common('openFailed')}
        returnFocusTo={() => [changeButton.current]}
        onConfirm={dropVendor}
      />
    </FormPage>
  );
}
